/** Quest and badge keys the app has names and pictures for; the server sends keys only. */
import { FAMILIES, type Family, type Tier, type TierBadgeKey } from './medals'

export const QUEST_KEYS = [
  'study_15', 'review_10', 'review_30', 'save_words_5', 'play_game', 'game_score', 'spelling_session', 'spelling_perfect', 'exam_day',
  'week_days_5', 'week_review_100', 'week_games_5', 'week_game_types', 'week_spelling_5', 'week_exams_2', 'week_exam_skills', 'week_quests_20',
] as const

/** Badges without tiers. The tiered ones live in `medals.ts`. */
export const MILESTONE_KEYS = ['first_review', 'goal_7_days', 'first_game', 'first_lab', 'perfect_spelling', 'weekly_champion'] as const
export const BADGE_KEYS = [...MILESTONE_KEYS, ...Object.values(FAMILIES).flat()]

export type QuestKey = (typeof QUEST_KEYS)[number]
export type MilestoneKey = (typeof MILESTONE_KEYS)[number]
export type BadgeKey = MilestoneKey | TierBadgeKey

export const asQuestKey = (key: string): QuestKey | null => QUEST_KEYS.find((k) => k === key) ?? null
export const asBadgeKey = (key: string): BadgeKey | null => BADGE_KEYS.find((k) => k === key) ?? null
export const asMilestoneKey = (key: string): MilestoneKey | null => MILESTONE_KEYS.find((k) => k === key) ?? null

/** The kind of activity decides the picture, the colour and where the card leads. */
export type Activity = 'review' | 'word' | 'game' | 'spelling' | 'exam' | 'study' | 'streak' | 'level'

export const ACTIVITY_HUE: Record<Activity, 'sky' | 'rose' | 'violet' | 'amber' | 'teal'> = {
  review: 'violet', word: 'rose', game: 'teal', spelling: 'sky', exam: 'amber', study: 'sky', streak: 'rose', level: 'violet',
}

export const ACTIVITY_PATH: Partial<Record<Activity, string>> = {
  review: '/dashboard/practice/vocabulary',
  word: '/dashboard/practice/vocabulary',
  game: '/dashboard/practice/games',
  spelling: '/dashboard/practice/spelling',
  exam: '/dashboard/library',
}

const EVENTS: Record<string, Activity> = { review: 'review', word: 'word', game: 'game', spelling: 'spelling', exam: 'exam', study: 'study', level: 'level' }

export const questActivity = (event: string): Activity => EVENTS[event] ?? 'level'

/** The emblem on each milestone's medal. */
const MILESTONE_EMBLEM: Record<MilestoneKey, Family> = {
  first_review: 'review', goal_7_days: 'streak', first_game: 'game', first_lab: 'spelling', perfect_spelling: 'spelling', weekly_champion: 'level',
}

export const milestoneEmblem = (key: string): Family => {
  const known = asMilestoneKey(key)
  return known ? MILESTONE_EMBLEM[known] : 'level'
}

/** Milestones are drawn as plain medals; first place of a week (ADR-021) gets the gold one. */
export const milestoneTier = (key: string): Tier => (key === 'weekly_champion' ? 3 : 1)
