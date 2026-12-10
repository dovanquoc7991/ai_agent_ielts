import { useQuery } from '@tanstack/react-query'
import { getOverview, queryKeys } from '../../api'

export function useOverview() {
  return useQuery({
    queryKey: queryKeys.account.overview,
    queryFn: ({ signal }) => getOverview(signal).then((r) => r.data),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  })
}
