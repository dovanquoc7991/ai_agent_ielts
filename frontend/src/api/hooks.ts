import { useQuery } from '@tanstack/react-query'
import { getPackage, getPackages } from './packages'
import { queryKeys } from './queryKeys'
import type { SocialProvider } from './auth'
import { getPublicSettings, socialProviders } from './settings'
import type { PackageListParams } from './types'

export function usePublicSettings() {
  return useQuery({
    queryKey: queryKeys.settings.public,
    queryFn: ({ signal }) => getPublicSettings(signal),
    staleTime: 2 * 60_000,
  })
}

/** Sign-in providers the server reports as configured (public settings `social_providers`). */
export function useSocialProviders(): SocialProvider[] {
  return socialProviders(usePublicSettings().data)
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
