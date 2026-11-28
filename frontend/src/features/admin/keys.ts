import type { QueryClient } from '@tanstack/react-query'
import { queryKeys } from '../../api'

/** Everything admin lives under ['admin', ...] so one invalidation refreshes any open admin view. */
export const adminKeys = {
  all: ['admin'] as const,
  overview: (range: string) => ['admin', 'overview', range] as const,
  list: (resource: string, params: unknown) => ['admin', resource, 'list', params] as const,
  detail: (resource: string, id: string | number) => ['admin', resource, 'detail', id] as const,
  settings: ['admin', 'settings'] as const,
}

/** After package/settings/FAQ mutations the storefront must show the new data on its next render. */
export function invalidatePublic(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.packages.all }),
    qc.invalidateQueries({ queryKey: queryKeys.settings.public }),
    qc.invalidateQueries({ queryKey: ['faqs'] }),
  ])
}
