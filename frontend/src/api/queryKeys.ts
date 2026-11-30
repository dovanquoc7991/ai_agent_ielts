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
    sessions: ['me', 'sessions'] as const,
    socialAccounts: ['me', 'social-accounts'] as const,
  },
  account: {
    overview: ['account', 'overview'] as const,
    packages: (status: 'active' | 'expired') => ['account', 'packages', status] as const,
    orders: (page: number, status = '') => ['account', 'orders', page, status] as const,
    order: (id: string) => ['account', 'order', id] as const,
    payments: (page: number) => ['account', 'payments', page] as const,
  },
}
