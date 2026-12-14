import type { GamificationOverview, LevelInfo, Quest } from '../api'

export const makeLevel = (over: Partial<LevelInfo> = {}): LevelInfo => ({
  xp_total: 4700, level: 10, xp_to_next: 800, level_start: 4500, aura_levels: [5, 10, 20, 30, 40], aura_tier: 2, show_aura: true, title_key: null, ...over,
})

const quest = (key: string, event: string, progress: number, target: number, xp: number): Quest => ({
  key, event, progress, target, xp, completed: progress >= target, completed_at: progress >= target ? '2026-12-14T02:00:00+00:00' : null,
})

export const makeOverview = (over: Partial<GamificationOverview> = {}): GamificationOverview => ({
  ...makeLevel(),
  streak: { current: 3, longest: 9, freezes_available: 0 },
  today: { date: '2026-12-14', activity_xp: 42, quest_xp: 10 },
  quests: {
    daily: [
      quest('play_game', 'game', 1, 1, 10),
      quest('study_15', 'study', 5, 15, 15),
      quest('review_10', 'review', 4, 10, 10),
      quest('save_words_5', 'word', 0, 5, 10),
      quest('exam_day', 'exam', 0, 1, 30),
    ],
    weekly: [quest('week_review_100', 'review', 40, 100, 50)],
    day_ends_at: '2026-12-15T00:00:00+07:00',
    week_ends_at: '2026-12-21T00:00:00+07:00',
  },
  badges: [
    { key: 'first_exam', family: 'exam', tier: 1, progress: 0, target: 1, earned: false, awarded_at: null },
    { key: 'exams_10', family: 'exam', tier: 2, progress: 0, target: 10, earned: false, awarded_at: null },
    { key: 'games_10', family: 'game', tier: 1, progress: 10, target: 10, earned: true, awarded_at: '2026-12-10T02:00:00+00:00' },
    { key: 'games_50', family: 'game', tier: 2, progress: 12, target: 50, earned: false, awarded_at: null },
    { key: 'first_game', family: null, tier: null, progress: 1, target: 1, earned: true, awarded_at: '2026-12-09T02:00:00+00:00' },
  ],
  ...over,
})
