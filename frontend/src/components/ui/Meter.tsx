import { Infinity as InfinityIcon } from 'lucide-react'
import { cx } from './cx'
import './account.css'

export interface MeterProps {
  remaining: number | null
  total: number | null
  unlimited?: boolean
  size?: 'sm' | 'md'
  label?: string
}

/** Remaining tests. The text always carries the value; the bar is decorative (aria-hidden). */
export function Meter({ remaining, total, unlimited = false, size = 'md', label = 'Remaining tests' }: MeterProps) {
  if (unlimited) {
    return (
      <div className="meter">
        <p className="meter__text">
          <InfinityIcon size={16} aria-hidden="true" /> Unlimited tests
        </p>
      </div>
    )
  }
  if (remaining === null) return null

  const none = remaining <= 0
  const ratio = total && total > 0 ? Math.min(1, Math.max(0, remaining / total)) : 0
  const low = !none && total !== null && total > 0 && ratio <= 0.2
  const base = none
    ? 'No tests left'
    : total !== null
      ? `${remaining} of ${total} ${total === 1 ? 'test' : 'tests'} left`
      : `${remaining} ${remaining === 1 ? 'test' : 'tests'} left`
  const text = low ? `${base} (running low)` : base

  if (total === null) {
    return (
      <div className="meter">
        <p className="meter__text">{text}</p>
      </div>
    )
  }
  return (
    <div
      className="meter"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={remaining}
      aria-valuetext={text}
    >
      <p className="meter__text">{text}</p>
      <div className={cx('meter__track', `meter__track--${size}`)} aria-hidden="true">
        <div className={cx('meter__fill', low && 'is-low')} style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  )
}
