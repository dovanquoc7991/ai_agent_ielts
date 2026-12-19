import type { MyWordParams, VocabDeckParams } from './vocabulary'

export const queryKeys = {
  settings: { public: ['settings', 'public'] as const },
  me: {
    plan: ['me', 'plan'] as const,
    sessions: ['me', 'sessions'] as const,
    socialAccounts: ['me', 'social-accounts'] as const,
  },
  schedule: {
    all: ['schedule'] as const,
    range: (from: string, to: string) => ['schedule', from, to] as const,
  },
  studySessions: {
    all: ['study-sessions'] as const,
    range: (from: string, to: string) => ['study-sessions', from, to] as const,
  },
  gamification: { overview: ['gamification', 'overview'] as const, level: ['gamification', 'level'] as const },
  leaderboard: {
    all: ['leaderboard'] as const,
    board: (period: string) => ['leaderboard', 'board', period] as const,
    lastWeek: ['leaderboard', 'last-week'] as const,
  },
  vocab: {
    all: ['vocab'] as const,
    myWords: (params: MyWordParams) => ['vocab', 'my-words', params] as const,
    decks: (params: VocabDeckParams = {}) => ['vocab', 'decks', params] as const,
    deck: (id: string) => ['vocab', 'deck', id] as const,
    roadmap: ['vocab', 'roadmap'] as const,
    groups: ['vocab', 'groups'] as const,
    packs: (type: string) => ['vocab', 'packs', type] as const,
    journey: (type: string, pack: string) => ['vocab', 'journey', type, pack] as const,
    settings: ['vocab', 'settings'] as const,
    progress: ['vocab', 'progress'] as const,
    gamification: ['vocab', 'gamification'] as const,
    games: (page: number) => ['vocab', 'games', page] as const,
    game: (id: string) => ['vocab', 'game', id] as const,
    spells: (page: number) => ['vocab', 'spells', page] as const,
    spell: (id: string) => ['vocab', 'spell', id] as const,
    spellWeak: ['vocab', 'spell-weak'] as const,
    gameStats: ['vocab', 'game-stats'] as const,
    spellStats: ['vocab', 'spell-stats'] as const,
    spellMistakes: ['vocab', 'spell-mistakes'] as const,
    spellRecs: (attempt: string) => ['vocab', 'spell-recs', attempt] as const,
  },
  /** The review queue lives outside `vocab` so a learner write mid-session does not replace the cards on screen. */
  vocabReview: { queue: (mode: string) => ['vocab-review', 'queue', mode] as const },
  notifications: ['notifications'] as const,
  courses: ['courses'] as const,
  progress: {
    summary: (range: string) => ['progress', 'summary', range] as const,
  },
  account: {
    overview: ['account', 'overview'] as const,
  },
}
