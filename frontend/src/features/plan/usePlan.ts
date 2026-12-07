import { useQuery } from '@tanstack/react-query'
import { getMyPlan, queryKeys } from '../../api'
import { useAuth } from '../auth/authContext'

/** The signed-in learner's plan and monthly quotas; idle for guests and admins viewing the admin area. */
export function useMyPlan(enabled = true) {
  const { user } = useAuth()
  return useQuery({
    queryKey: queryKeys.me.plan,
    queryFn: ({ signal }) => getMyPlan(signal),
    enabled: enabled && user !== null,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  })
}
