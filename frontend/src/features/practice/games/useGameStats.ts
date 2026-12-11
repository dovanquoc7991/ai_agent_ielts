import { useQuery } from '@tanstack/react-query'
import { getGameStats, queryKeys } from '../../../api'

/** Plays and scores of every game, for the list and the overview pages. */
export function useGameStats() {
  return useQuery({ queryKey: queryKeys.vocab.gameStats, queryFn: ({ signal }) => getGameStats(signal), refetchOnMount: 'always' })
}
