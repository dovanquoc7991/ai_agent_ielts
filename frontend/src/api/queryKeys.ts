import type { PackageListParams } from './types'

export const queryKeys = {
  settings: { public: ['settings', 'public'] as const },
  packages: {
    all: ['packages'] as const,
    list: (params: PackageListParams = {}) => ['packages', 'list', params] as const,
    detail: (slug: string) => ['packages', 'detail', slug] as const,
  },
  me: {
    sessions: ['me', 'sessions'] as const,
  },
  account: {
    overview: ['account', 'overview'] as const,
    packages: (status: 'active' | 'expired') => ['account', 'packages', status] as const,
    orders: (page: number) => ['account', 'orders', page] as const,
    payments: (page: number) => ['account', 'payments', page] as const,
  },
}
