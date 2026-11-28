import { useQuery } from '@tanstack/react-query'
import { getPackage, getPackages } from './packages'
import { queryKeys } from './queryKeys'
import { getPublicSettings } from './settings'
import type { PackageListParams } from './types'

export function usePublicSettings() {
  return useQuery({
    queryKey: queryKeys.settings.public,
    queryFn: ({ signal }) => getPublicSettings(signal),
    staleTime: 5 * 60_000,
  })
}

export function usePackages(params: PackageListParams = {}) {
  return useQuery({
    queryKey: queryKeys.packages.list(params),
    queryFn: ({ signal }) => getPackages(params, signal),
  })
}

export function usePackage(slug: string) {
  return useQuery({
    queryKey: queryKeys.packages.detail(slug),
    queryFn: ({ signal }) => getPackage(slug, signal),
    enabled: slug !== '',
  })
}
