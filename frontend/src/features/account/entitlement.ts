import type { Entitlement } from '../../api'

const DAY = 24 * 60 * 60 * 1000

/** True when the entitlement ends within 7 days (and has not ended yet). */
export function isExpiringSoon(e: Pick<Entitlement, 'expires_at'>, now = Date.now()): boolean {
  if (!e.expires_at) return false
  const left = new Date(e.expires_at).getTime() - now
  return left > 0 && left <= 7 * DAY
}

/** Key for StatusChip kind="entitlement": ACTIVE within 7 days of expiry shows "Expiring soon". */
export function chipStatus(e: Pick<Entitlement, 'state' | 'expires_at'>, now = Date.now()): string {
  return e.state === 'ACTIVE' && isExpiringSoon(e, now) ? 'expiring' : e.state
}

/** True when 20% or fewer of a limited quantity remain. */
export function isRunningLow(e: Pick<Entitlement, 'unlimited_tests' | 'tests_total' | 'tests_remaining'>): boolean {
  return (
    !e.unlimited_tests &&
    e.tests_total !== null &&
    e.tests_total > 0 &&
    e.tests_remaining !== null &&
    e.tests_remaining > 0 &&
    e.tests_remaining / e.tests_total <= 0.2
  )
}
