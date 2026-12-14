import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getGamificationOverview, getLevel, queryKeys, saveGamificationSettings, type LevelInfo } from '../../api'
import { useT } from '../../i18n/i18nContext'
import { useAuth } from '../auth/authContext'
import { asTierKey } from './medals'

/** Learners past onboarding have a level. Admins do too: they skip onboarding and the server counts their XP. */
export function useHasLevel(): boolean {
  const { user } = useAuth()
  return Boolean(user && (user.role === 'ADMIN' || user.onboarding_completed))
}

/** The avatar's level and aura. Refetched whenever a shell mounts again, e.g. on return from a game. */
export function useLevel() {
  const enabled = useHasLevel()
  return useQuery({
    queryKey: queryKeys.gamification.level,
    queryFn: ({ signal }) => getLevel(signal),
    enabled,
    staleTime: 30_000,
    refetchOnMount: 'always',
  })
}

export function useGamificationOverview() {
  const client = useQueryClient()
  return useQuery({
    queryKey: queryKeys.gamification.overview,
    queryFn: async ({ signal }) => {
      const data = await getGamificationOverview(signal)
      // The overview carries the level fields: keep the avatar in step without a second request.
      client.setQueryData<LevelInfo>(queryKeys.gamification.level, data)
      return data
    },
    refetchOnMount: 'always',
  })
}

/** Saves the aura choice or the worn title. */
export function useGamificationSettings() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: saveGamificationSettings,
    onSuccess: (level) => {
      client.setQueryData(queryKeys.gamification.level, level)
      void client.invalidateQueries({ queryKey: queryKeys.gamification.overview })
    },
  })
}

/** The titles the learner has earned and may wear. */
export function useTitleOptions() {
  const { t } = useT()
  const badges = useGamificationOverview().data?.badges ?? []
  return badges.flatMap((b) => {
    const key = b.earned ? asTierKey(b.key) : null
    return key ? [{ value: key as string, label: t(`quests.medalTitle.${key}`) }] : []
  })
}
