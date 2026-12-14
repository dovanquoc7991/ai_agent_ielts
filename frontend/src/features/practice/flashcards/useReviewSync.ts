import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { postReviews, queryKeys, type ReviewEvent, type ReviewEventResult } from '../../../api'
import { flushOutbox, ReviewOutbox } from '../../vocabulary/reviewOutbox'

function browserStore() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/**
 * Sends the session's answers through the review outbox (same ids and replay rules as the dashboard player): answers are
 * queued locally first, flushed in order, replayed after a reload or when the connection returns.
 */
export function useReviewSync() {
  const qc = useQueryClient()
  const outbox = useMemo(() => new ReviewOutbox(browserStore()), [])
  const [results, setResults] = useState<ReviewEventResult[]>([])
  const [waiting, setWaiting] = useState(() => outbox.all().length)
  const [failed, setFailed] = useState(false)
  const [heartsExhausted, setHeartsExhausted] = useState(false)
  const exhausted = useRef(false)
  const flushing = useRef(false)
  const again = useRef(false)

  const flush = useCallback(async () => {
    if (flushing.current) {
      again.current = true
      return
    }
    flushing.current = true
    try {
      do {
        again.current = false
        const outcome = await flushOutbox(outbox, async (events) => (await postReviews(events)).data)
        if (outcome.accepted.length > 0) {
          setResults((r) => [...r, ...outcome.accepted])
          void qc.invalidateQueries({ queryKey: queryKeys.vocab.all })
          void qc.invalidateQueries({ queryKey: queryKeys.account.overview })
          void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
        }
        if (outcome.heartsExhausted) {
          exhausted.current = true
          setHeartsExhausted(true)
          void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
        }
        setWaiting(outcome.remaining)
        setFailed(outcome.failed)
      } while (again.current && !exhausted.current)
    } finally {
      flushing.current = false
    }
  }, [outbox, qc])

  useEffect(() => {
    if (outbox.all().length > 0) void flush()
    const online = () => void flush()
    window.addEventListener('online', online)
    return () => window.removeEventListener('online', online)
  }, [outbox, flush])

  const send = useCallback(
    (event: ReviewEvent) => {
      outbox.add(event)
      setWaiting(outbox.all().length)
      void flush()
    },
    [outbox, flush],
  )

  return { send, results, waiting, failed, heartsExhausted, retry: flush }
}
