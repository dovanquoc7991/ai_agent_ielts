import type { AppNotification, NotificationKind, NotificationTrigger, RewardKind } from '../../api'
import type { MessageKey, Translate } from '../../i18n/types'
import { safeLink } from '../../router/safeLink'
import { asTierKey, FAMILIES, TIER_NAMES, type Family } from '../quests/medals'
import { asMilestoneKey, asQuestKey } from '../quests/questKeys'

export const SCHEDULE_PATH = '/dashboard/schedule'

export type ReminderNotification = AppNotification & { kind: NotificationKind; trigger: NotificationTrigger }
export type RewardNotification = AppNotification & { kind: RewardKind; trigger: 'EARNED' }

export const isReward = (n: AppNotification): n is RewardNotification => n.trigger === 'EARNED'
export const isReminder = (n: AppNotification): n is ReminderNotification => !isReward(n)

/** The one line of a reward row, named the same way as its pop-up. */
export function rewardText(n: RewardNotification, t: Translate): string {
  if (n.kind === 'level') return t('quests.notify.level', { level: n.item_title })
  if (n.kind === 'quest') {
    const key = asQuestKey(n.item_title)
    return t('notifications.reward.quest', { name: key ? t(`quests.quest.${key}`) : t('quests.otherQuest') })
  }
  const tiered = asTierKey(n.item_title)
  const family = (Object.keys(FAMILIES) as Family[]).find((f) => (FAMILIES[f] as readonly string[]).includes(n.item_title))
  if (tiered && family) {
    const tier = TIER_NAMES[(FAMILIES[family] as readonly string[]).indexOf(n.item_title)]
    return t('notifications.reward.badge', { name: t('quests.medalName', { family: t(`quests.family.${family}`), tier: t(`quests.medalTier.${tier}`) }) })
  }
  const milestone = asMilestoneKey(n.item_title)
  return t('notifications.reward.badge', { name: milestone ? t(`quests.badge.${milestone}`) : t('quests.otherBadge') })
}

/**
 * Heading and body of a notification by kind and trigger (bell list and desktop notification). An all-day item has
 * only its start message ("{title} is today").
 */
export function notificationCopy(n: Pick<ReminderNotification, 'kind' | 'trigger' | 'all_day'>): { heading: MessageKey; body: MessageKey } {
  const { kind, trigger } = n
  // Study sessions are never all-day, so they have no all-day message.
  if (n.all_day && trigger === 'START' && kind !== 'study') return { heading: `notifications.text.${kind}.START.title`, body: `notifications.text.${kind}.allDay` }
  return { heading: `notifications.text.${kind}.${trigger}.title`, body: `notifications.text.${kind}.${trigger}.body` }
}

/** Where a notification leads: its in-app link (validated) or the schedule. */
export const targetOf = (n: Pick<AppNotification, 'link'>): string => safeLink(n.link) ?? SCHEDULE_PATH

/** Only notifications fired in the last 30 minutes (server time) raise a desktop alert, so signing in never floods. */
export const DESKTOP_WINDOW_MS = 30 * 60_000
const NOTIFIED_LIMIT = 200
export const NOTIFIED_PREFIX = 'notifications.notified.v1.'

/** Keys already raised as desktop notifications for this user (this browser, newest last, bounded). */
export function readNotified(userId: number | string): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(`${NOTIFIED_PREFIX}${userId}`) ?? '[]')
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

export function rememberNotified(userId: number | string, keys: string[]): void {
  if (keys.length === 0) return
  const next = [...readNotified(userId).filter((k) => !keys.includes(k)), ...keys].slice(-NOTIFIED_LIMIT)
  try {
    window.localStorage.setItem(`${NOTIFIED_PREFIX}${userId}`, JSON.stringify(next))
  } catch {
    // Storage unavailable: an alert may repeat after a reload, nothing else breaks.
  }
}

/** Unread notifications fired within the window (relative to the server clock) and never raised before. Keys are opaque. */
/** Reminders only: a reward already popped up in the page when it was earned. */
export function desktopCandidates(items: AppNotification[], serverNow: string, notified: readonly string[]): ReminderNotification[] {
  const now = new Date(serverNow).getTime()
  return items.filter(isReminder).filter((n) => !n.read && !notified.includes(n.key) && now - new Date(n.fired_at).getTime() <= DESKTOP_WINDOW_MS)
}
