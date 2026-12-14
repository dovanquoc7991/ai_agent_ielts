/*
 * Which schedule reminders raise a desktop notification, chosen on the Settings page and kept in this browser.
 * The bell list always shows them all. The muted ones are stored, so a new reminder type starts switched on.
 */
import type { NotificationTrigger } from '../../api'

export const REMINDER_TRIGGERS: readonly NotificationTrigger[] = ['BEFORE_30', 'BEFORE_15', 'START', 'END']
export const MUTED_REMINDERS_KEY = 'notifications.muted.v1'

export function readMutedReminders(): NotificationTrigger[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(MUTED_REMINDERS_KEY) ?? '[]')
    return Array.isArray(value) ? REMINDER_TRIGGERS.filter((trigger) => value.includes(trigger)) : []
  } catch {
    return []
  }
}

/** False when the store is blocked or full: the choice is then not remembered. */
export function writeMutedReminders(muted: readonly NotificationTrigger[]): boolean {
  try {
    window.localStorage.setItem(MUTED_REMINDERS_KEY, JSON.stringify(muted))
    return true
  } catch {
    return false
  }
}
