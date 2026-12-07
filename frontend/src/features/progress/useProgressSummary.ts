import { useQuery } from '@tanstack/react-query'
import { getProgressSummary, queryKeys, type ProgressRange } from '../../api'

/** Progress summary for a range (shared by the progress page, its rail and the library activity card). */
export function useProgressSummary(range: ProgressRange) {
  return useQuery({
    queryKey: queryKeys.progress.summary(range),
    queryFn: ({ signal }) => getProgressSummary(range, signal),
    staleTime: 60_000,
  })
}
