import { useEffect, useState } from 'react'
import { Check, Circle } from 'lucide-react'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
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

const LEVEL_KEYS: Record<StrengthLevel, MessageKey> = {
  'Too short': 'password.level.tooShort',
  Fair: 'password.level.fair',
  Good: 'password.level.good',
  Strong: 'password.level.strong',
}

/** Rendered only after the first character. Level changes are announced politely, debounced. */
export function PasswordStrength({ value, email, minLength = 10, checklist = false }: PasswordStrengthProps) {
  const result = passwordStrength(value, email)
  const { t } = useT()
  const [announced, setAnnounced] = useState('')
  const strengthText = t('password.strength', { level: t(LEVEL_KEYS[result.level]) })

  useEffect(() => {
    if (!value) return
    const timer = window.setTimeout(() => setAnnounced(strengthText), 600)
    return () => window.clearTimeout(timer)
  }, [value, strengthText])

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
        <p className={cx('strength__label', `is-${result.tone}`)}>{strengthText}</p>
      </div>
      {checklist && (
        <p className={cx('strength__rule', met && 'is-met')}>
          {met ? <Check size={14} aria-hidden="true" /> : <Circle size={14} aria-hidden="true" />}
          {t('password.atLeast', { min: minLength })}
          <span className="visually-hidden">{met ? t('password.met') : t('password.notMet')}</span>
        </p>
      )}
      <span className="visually-hidden" role="status" aria-live="polite">
        {announced}
      </span>
    </div>
  )
}
