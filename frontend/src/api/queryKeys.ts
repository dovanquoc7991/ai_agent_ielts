import type { MyWordParams, VocabDeckParams, VocabWordParams } from './vocabulary'
import type { PackageListParams } from './types'

export const queryKeys = {
  settings: { public: ['settings', 'public'] as const },
  packages: {
    all: ['packages'] as const,
    list: (params: PackageListParams = {}) => ['packages', 'list', params] as const,
    detail: (slug: string) => ['packages', 'detail', slug] as const,
  },
  cart: { server: ['cart', 'server'] as const },
  paymentMethods: ['payment-methods'] as const,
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
  vocab: {
    all: ['vocab'] as const,
    topics: ['vocab', 'topics'] as const,
    words: (params: VocabWordParams) => ['vocab', 'words', params] as const,
    word: (id: string) => ['vocab', 'word', id] as const,
    myWords: (params: MyWordParams) => ['vocab', 'my-words', params] as const,
    decks: (params: VocabDeckParams = {}) => ['vocab', 'decks', params] as const,
    deck: (id: string) => ['vocab', 'deck', id] as const,
    settings: ['vocab', 'settings'] as const,
    progress: ['vocab', 'progress'] as const,
    gamification: ['vocab', 'gamification'] as const,
    games: (page: number) => ['vocab', 'games', page] as const,
    game: (id: string) => ['vocab', 'game', id] as const,
    spells: (page: number) => ['vocab', 'spells', page] as const,
    spell: (id: string) => ['vocab', 'spell', id] as const,
    spellWeak: ['vocab', 'spell-weak'] as const,
    spellRecs: (attempt: string) => ['vocab', 'spell-recs', attempt] as const,
    achievements: ['vocab', 'achievements'] as const,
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
    packages: (status: 'active' | 'expired') => ['account', 'packages', status] as const,
    orders: (page: number, status = '') => ['account', 'orders', page, status] as const,
    order: (id: string) => ['account', 'order', id] as const,
    payments: (page: number) => ['account', 'payments', page] as const,
  },
}
