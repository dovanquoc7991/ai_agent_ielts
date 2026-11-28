import { cx } from './cx'
import './account.css'

/** Up to two uppercase initials from the first and last word of a name. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ''
  const first = parts[0][0] ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : ''
  return (first + last).toUpperCase()
}

/** Decorative: the accessible name lives on the parent control. */
export function Avatar({ name, size = 32, className }: { name: string; size?: 24 | 32 | 40 | 48; className?: string }) {
  return (
    <span
      className={cx('avatar', className)}
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {initials(name)}
    </span>
  )
}
