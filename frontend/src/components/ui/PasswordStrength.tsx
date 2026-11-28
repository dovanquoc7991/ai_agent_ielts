import { useEffect, useState } from 'react'
import { Check, Circle } from 'lucide-react'
import { cx } from './cx'
import './account.css'

export type StrengthLevel = 'Too short' | 'Fair' | 'Good' | 'Strong'

export interface StrengthResult {
  level: StrengthLevel
  segments: 1 | 2 | 3 | 4
  tone: 'error' | 'warning' | 'info' | 'success'
}

function classCount(pw: string): number {
  return [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length
}

/** Client-side heuristic (advisory only: it never blocks submit; the server decides). */
export function passwordStrength(pw: string, email?: string): StrengthResult {
  const local = email?.split('@')[0]?.trim().toLowerCase()
  const sameAsEmail = Boolean(local) && pw.toLowerCase() === local
  const c = classCount(pw)
  let r: StrengthResult
  if (pw.length < 10) r = { level: 'Too short', segments: 1, tone: 'error' }
  else if (pw.length >= 16 || (pw.length >= 12 && c >= 3)) r = { level: 'Strong', segments: 4, tone: 'success' }
  else if (pw.length >= 12 && c >= 2) r = { level: 'Good', segments: 3, tone: 'info' }
  else r = { level: 'Fair', segments: 2, tone: 'warning' }
  if (sameAsEmail && r.segments > 2) r = { level: 'Fair', segments: 2, tone: 'warning' }
  return r
}

export interface PasswordStrengthProps {
  value: string
  email?: string
  minLength?: number
  /** Show the "At least N characters" checklist item. */
  checklist?: boolean
}

/** Rendered only after the first character. Level changes are announced politely, debounced. */
export function PasswordStrength({ value, email, minLength = 10, checklist = false }: PasswordStrengthProps) {
  const result = passwordStrength(value, email)
  const [announced, setAnnounced] = useState('')

  useEffect(() => {
    if (!value) return
    const t = window.setTimeout(() => setAnnounced(`Password strength: ${result.level}`), 600)
    return () => window.clearTimeout(t)
  }, [value, result.level])

  if (!value) return null
  const met = value.length >= minLength
  return (
    <div className="strength">
      <div className="strength__row">
        <div className="strength__bar" aria-hidden="true">
          {[1, 2, 3, 4].map((i) => (
            <span key={i} className={cx('strength__seg', i <= result.segments && `is-${result.tone}`)} />
          ))}
        </div>
        <p className={cx('strength__label', `is-${result.tone}`)}>Password strength: {result.level}</p>
      </div>
      {checklist && (
        <p className={cx('strength__rule', met && 'is-met')}>
          {met ? <Check size={14} aria-hidden="true" /> : <Circle size={14} aria-hidden="true" />}
          At least {minLength} characters
          <span className="visually-hidden">{met ? ', met' : ', not met'}</span>
        </p>
      )}
      <span className="visually-hidden" role="status" aria-live="polite">
        {announced}
      </span>
    </div>
  )
}
