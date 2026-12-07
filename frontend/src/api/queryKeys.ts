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
