import { useEffect, useRef, useState } from 'react'
import type { HeartsBalance } from '../../api'
import { useT } from '../../i18n/i18nContext'
import { formatClock, formatCountdown, formatLeft } from './heartTime'
import { useMyPlan } from './usePlan'

const RETRY_MS = 5000
const RETRIES = 3

/**
 * Live countdown to the next regenerated heart and the midnight refill time. The clock is the device clock: the API
 * client does not expose response headers, so the server time offset is not available. The server decides when a heart
 * is granted: at zero the plan is read again, then up to 3 more times 5 s apart, "Updating..." shows from zero until the server answers.
 */
export function HeartCountdown({ balance }: { balance: HeartsBalance }) {
  if (typeof balance.remaining !== 'number' || typeof balance.daily_limit !== 'number') return null
  // At the limit the status line already says the hearts are full.
  if (balance.remaining >= balance.daily_limit) return null
  if (!balance.next_heart_at || Number.isNaN(Date.parse(balance.next_heart_at))) return null
  // A new target restarts the retries.
  return <Ticker key={balance.next_heart_at} balance={balance} nextAt={Date.parse(balance.next_heart_at)} />
}

function Ticker({ balance, nextAt }: { balance: HeartsBalance; nextAt: number }) {
  const { t, locale, formatNumber } = useT()
  const plan = useMyPlan(false)
  const refetch = useRef(plan.refetch)
  useEffect(() => {
    refetch.current = plan.refetch
  })
  const [now, setNow] = useState(() => Date.now())
  const left = nextAt - now
  const due = left <= 0

  // Ticks once per second; paused while the tab is hidden and recalculated on return.
  useEffect(() => {
    let timer: number | undefined
    const run = () => {
      window.clearInterval(timer)
      timer = undefined
      setNow(Date.now())
      if (!document.hidden) timer = window.setInterval(() => setNow(Date.now()), 1000)
    }
    run()
    document.addEventListener('visibilitychange', run)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', run)
    }
  }, [])

  // At zero: read the plan once, retry every 5 s up to 3 times while the server has not granted the heart.
  useEffect(() => {
    if (!due) return
    let tries = 0
    let timer: number | undefined
    const run = () => {
      void refetch.current()
      tries += 1
      if (tries <= RETRIES) timer = window.setTimeout(run, RETRY_MS)
    }
    run()
    return () => window.clearTimeout(timer)
  }, [due])

  const resetsAt = balance.resets_at && !Number.isNaN(Date.parse(balance.resets_at)) ? Date.parse(balance.resets_at) : null
  const minutes = Math.max(1, Math.ceil(Math.max(0, left) / 60000))
  const label = due ? t('nav.heartsUpdating') : t('nav.heartsNextInAbout', { minutes: formatNumber(minutes) })
  return (
    <div className="dash__hearts-countdown">
      <div role="timer" aria-live="off" aria-label={label} className="dash__hearts-next">
        <span aria-hidden="true">
          {due ? t('nav.heartsUpdating') : t('nav.heartsNextIn', { time: formatCountdown(left) })}
        </span>
      </div>
      {resetsAt !== null && (
        <p className="dash__hearts-refill">
          {t('nav.heartsRefillAt', {
            clock: formatClock(balance.resets_at!, balance.timezone, locale),
            left: formatLeft(resetsAt - now),
          })}
        </p>
      )}
    </div>
  )
}
