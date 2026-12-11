import { useQuery } from '@tanstack/react-query'
import { getSpellMistakes, queryKeys } from '../../../api'

/** The spelling items the learner still has to get right. */
export function useSpellMistakes() {
  return useQuery({ queryKey: queryKeys.vocab.spellMistakes, queryFn: ({ signal }) => getSpellMistakes(signal), refetchOnMount: 'always' })
}
