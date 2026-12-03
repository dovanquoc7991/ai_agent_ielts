import { useEffect, useRef, useState } from 'react'
import { AlertCircle, AlertTriangle, Clock, EyeOff } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { crossedMilestone, formatClock, remainingSeconds, timerLevel, type Milestone } from './logic/timer'

export type Announce = (kind: 'polite' | 'assertive', text: string) => void

const MILESTONE_KEY: Record<Milestone, MessageKey> = {
  1800: 'exam.timer.announce.m30',
  600: 'exam.timer.announce.m10',
  300: 'exam.timer.announce.m5',
  60: 'exam.timer.announce.m1',
  0: 'exam.timer.announce.up',
}

interface Props {
  deadline: string
  /** Server clock minus client clock, in ms (re-derived from every server_now). */
  offsetMs: number
  onTimeUp: () => void
  announce: Announce
}

/**
 * Countdown against the SERVER deadline. The display is not a live region: only milestones are announced (polite,
 * assertive from the last minute) and the clock button reads the current time on demand.
 */
export function ExamTimer({ deadline, offsetMs, onTimeUp, announce }: Props) {
  const { t } = useT()
  const [remaining, setRemaining] = useState<number | null>(() => remainingSeconds(deadline, offsetMs, Date.now()))
  const [hidden, setHidden] = useState(false)
  const previous = useRef(remaining)
  const fired = useRef(false)
  const onTimeUpRef = useRef(onTimeUp)
  const announceRef = useRef(announce)
  useEffect(() => {
    onTimeUpRef.current = onTimeUp
    announceRef.current = announce
  })

  useEffect(() => {
    const tick = () => setRemaining(remainingSeconds(deadline, offsetMs, Date.now()))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [deadline, offsetMs])

  useEffect(() => {
    if (remaining === null) return
    const milestone = crossedMilestone(previous.current, remaining)
    previous.current = remaining
    if (milestone !== null) {
      announceRef.current(milestone <= 60 ? 'assertive' : 'polite', t(MILESTONE_KEY[milestone]))
      // The timer comes back by itself at the 5 and 1 minute marks.
      if (milestone === 300 || milestone === 60) setHidden(false)
    }
    if (remaining === 0 && !fired.current) {
      fired.current = true
      onTimeUpRef.current()
    } else if (remaining > 0) {
      fired.current = false
    }
  }, [remaining, t])

  if (remaining === null) return null
  const level = timerLevel(remaining)
  const Icon = level === 'critical' ? AlertCircle : level === 'warning' ? AlertTriangle : Clock
  const minutes = Math.floor(remaining / 60)
  const spoken = t('exam.timer.spoken', { minutes, seconds: remaining % 60 })

  return (
    <div className={`xp-timer xp-timer--${level}`}>
      {hidden ? (
        <Button variant="ghost" size="sm" iconOnly aria-label={t('exam.timer.show')} onClick={() => setHidden(false)}>
          <Clock size={20} aria-hidden="true" />
        </Button>
      ) : (
        <>
          <span role="timer" aria-live="off" className="xp-timer__zone">
            <button
              type="button"
              className="xp-timer__clock"
              aria-label={t('exam.timer.remaining', { time: formatClock(remaining) })}
              onClick={() => announce('polite', spoken)}
            >
              <Icon size={20} aria-hidden="true" />
              <span className="xp-timer__time">{formatClock(remaining)}</span>
            </button>
          </span>
          {level === 'critical' && remaining > 0 && <span className="xp-timer__note">{t('exam.timer.lessThanMinute')}</span>}
          <Button variant="ghost" size="sm" iconOnly aria-label={t('exam.timer.hide')} onClick={() => setHidden(true)}>
            <EyeOff size={18} aria-hidden="true" />
          </Button>
        </>
      )}
    </div>
  )
}
