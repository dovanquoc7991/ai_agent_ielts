import { useEffect, useRef, useState } from 'react'
import { AlarmClock, Hourglass, Timer } from 'lucide-react'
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
  // One family of timing icons that changes shape with urgency (stopwatch, hourglass, alarm clock), so the level is not colour alone.
  const Icon = level === 'critical' ? AlarmClock : level === 'warning' ? Hourglass : Timer
  const minutes = Math.floor(remaining / 60)
  const spoken = t('exam.timer.spoken', { minutes, seconds: remaining % 60 })

  return (
    <div className={`xp-timer xp-timer--${level}`}>
      <span role="timer" aria-live="off" className="xp-timer__zone">
        <button
          type="button"
          className="xp-timer__clock"
          aria-label={t('exam.timer.remaining', { time: formatClock(remaining) })}
          onClick={() => announce('polite', spoken)}
        >
          <Icon size={16} strokeWidth={2.25} aria-hidden="true" />
          <span className="xp-timer__time">{formatClock(remaining)}</span>
        </button>
      </span>
      {level === 'critical' && remaining > 0 && <span className="xp-timer__note">{t('exam.timer.lessThanMinute')}</span>}
    </div>
  )
}
