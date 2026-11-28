import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getAccountOrder, isApiError, queryKeys, shouldRetry, type OrderDetail } from '../../api'
import { isPendingPair, statusContent } from './statusModel'

/** Back-off between polls, in ms; the last value repeats until the cap. */
export const POLL_DELAYS_MS = [3000, 5000, 8000, 13000, 20000, 30000]
/** No polling after this long on the page. */
export const POLL_CAP_MS = 120_000
const MAX_FAILURES = 3

export type PollState = 'idle' | 'polling' | 'paused' | 'capped' | 'failed' | 'stopped'

function saveDataOn(): boolean {
  try {
    const conn = (navigator as { connection?: { saveData?: boolean } }).connection
    if (conn?.saveData === true) return true
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-data: reduce)').matches
  } catch {
    return false
  }
}

const canPollNow = () =>
  document.visibilityState === 'visible' && navigator.onLine !== false && !saveDataOn()

/**
 * The single order query plus the polling rules of docs/design/commerce.md section 11:
 * poll ONLY while PENDING/PENDING, the tab is visible, the browser is online and data saver is
 * off; back off 3, 5, 8, 13, 20 then 30 s; stop on a status change, on 401/403/404, after 3
 * consecutive failures or after 2 minutes. A hidden tab pauses and resumes with one immediate
 * refetch.
 */
export function useOrderPolling(orderId: string) {
  const qc = useQueryClient()
  const key = useMemo(() => queryKeys.account.order(orderId), [orderId])
  const fetcher = useCallback(
    (signal?: AbortSignal) => getAccountOrder(orderId, signal).then((r) => r.data),
    [orderId],
  )

  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => fetcher(signal),
    enabled: orderId !== '',
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: (n, err) => shouldRetry(n, err),
  })
  const order: OrderDetail | undefined = query.data
  const pendingPair = isPendingPair(order)

  const [state, setState] = useState<PollState>('idle')
  const [checking, setChecking] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [checkFailed, setCheckFailed] = useState(false)
  const lastSig = useRef<string | null>(null)

  // Announce status changes and refresh the dashboards that depend on the order outcome.
  const sig = order ? `${order.status}/${order.payment_status}` : null
  useEffect(() => {
    if (!order || sig === null) return
    if (lastSig.current !== null && lastSig.current !== sig) {
      const text = statusContent(order).announce
      if (text) setAnnouncement(text)
      void qc.invalidateQueries({
        predicate: (q) => q.queryKey[0] === 'account' && q.queryKey[1] !== 'order',
      })
    }
    lastSig.current = sig
  }, [sig, order, qc])

  // The polling loop.
  useEffect(() => {
    if (!pendingPair || orderId === '') {
      setState((s) => (s === 'polling' || s === 'paused' ? 'stopped' : s))
      return
    }
    let stopped = false
    let attempt = 0
    let failures = 0
    let timer: number | undefined
    const startedAt = Date.now()

    const stop = (next: PollState) => {
      stopped = true
      window.clearTimeout(timer)
      setState(next)
    }
    const schedule = () => {
      window.clearTimeout(timer)
      const delay = POLL_DELAYS_MS[Math.min(attempt, POLL_DELAYS_MS.length - 1)]
      timer = window.setTimeout(() => void tick(), delay)
    }
    const tick = async () => {
      if (stopped) return
      if (!canPollNow()) {
        setState('paused') // resumes from the visibility / online listeners
        return
      }
      if (Date.now() - startedAt >= POLL_CAP_MS) {
        stop('capped')
        return
      }
      setState('polling')
      try {
        await qc.fetchQuery({ queryKey: key, queryFn: ({ signal }) => fetcher(signal), staleTime: 0, retry: false })
        failures = 0
      } catch (err) {
        if (isApiError(err) && (err.status === 401 || err.status === 403 || err.status === 404)) {
          stop('stopped')
          return
        }
        failures += 1
        if (failures >= MAX_FAILURES) {
          stop('failed')
          return
        }
      }
      if (stopped) return
      attempt += 1
      schedule()
    }
    const resume = () => {
      if (stopped || !canPollNow()) return
      window.clearTimeout(timer)
      void tick()
    }

    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    if (canPollNow()) {
      setState('polling')
      schedule()
    } else {
      setState('paused')
    }
    return () => {
      stopped = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
    }
  }, [pendingPair, orderId, qc, key, fetcher])

  const checkNow = useCallback(async () => {
    if (checking) return
    setChecking(true)
    setCheckFailed(false)
    const before = order ? `${order.status}/${order.payment_status}` : null
    try {
      const fresh = await qc.fetchQuery({ queryKey: key, queryFn: ({ signal }) => fetcher(signal), staleTime: 0, retry: false })
      if (`${fresh.status}/${fresh.payment_status}` === before) setAnnouncement('Status unchanged.')
    } catch {
      setCheckFailed(true)
    } finally {
      setChecking(false)
    }
  }, [checking, order, qc, key, fetcher])

  return {
    query,
    order,
    pendingPair,
    pollState: state,
    checking,
    checkNow,
    checkFailed,
    announcement,
    lastCheckedAt: query.dataUpdatedAt || null,
  }
}
