import type { PackageListParams } from './types'

export const queryKeys = {
  settings: { public: ['settings', 'public'] as const },
  packages: {
    all: ['packages'] as const,
    list: (params: PackageListParams = {}) => ['packages', 'list', params] as const,
    detail: (slug: string) => ['packages', 'detail', slug] as const,
  },
}
