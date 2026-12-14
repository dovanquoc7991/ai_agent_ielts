import type { LeaderboardEntry } from '../../api'
import { useT } from '../../i18n/i18nContext'

export type Ranked = LeaderboardEntry & { rank_change?: number | null }

export function useEntryName() {
  const { t } = useT()
  return (entry: LeaderboardEntry) => entry.nickname ?? t('leaderboard.learner', { code: entry.code })
}

/** The text colour of an entry: the caller's own stands apart, the others follow their arrow. */
export function toneOf(entry: Ranked) {
  if (entry.is_me) return 'me'
  const change = entry.rank_change ?? 0
  return change > 0 ? 'up' : change < 0 ? 'down' : undefined
}
