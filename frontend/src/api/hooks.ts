import { useQuery } from '@tanstack/react-query'
import { queryKeys } from './queryKeys'
import type { SocialProvider } from './auth'
import { getPublicSettings, socialProviders } from './settings'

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
