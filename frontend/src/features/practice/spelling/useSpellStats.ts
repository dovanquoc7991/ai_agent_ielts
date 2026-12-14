import { useQuery } from '@tanstack/react-query'
import { getSpellStats, queryKeys } from '../../../api'

/** Level and scores of every spelling game, for the list and the overview pages. */
export function useSpellStats() {
  return useQuery({ queryKey: queryKeys.vocab.spellStats, queryFn: ({ signal }) => getSpellStats(signal), refetchOnMount: 'always' })
}
