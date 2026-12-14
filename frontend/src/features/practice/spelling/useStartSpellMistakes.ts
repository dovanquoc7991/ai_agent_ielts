import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { queryKeys, startSpellMistakes } from '../../../api'
import { useToast } from '../../../components/ui'
import { useT } from '../../../i18n/i18nContext'
import { useVocabSettings } from '../../vocabulary/hooks'
import { spellFailure } from '../../vocabulary/spellLogic'
import { useLoader, useLoaderHold } from '../loading/loaderContext'
import { spellingPlayPath } from './spellingGames'

/** Starts a spelling session over the learner's own mistakes, behind the loading screen. */
export function useStartSpellMistakes() {
  const { t } = useT()
  const toast = useToast()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const loader = useLoader()
  const { settings } = useVocabSettings()
  const start = useMutation({
    mutationFn: () => startSpellMistakes({ accent: settings.accent }),
    onSuccess: (session) => {
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.gamification })
      void navigate(spellingPlayPath(session.id))
    },
    onError: (error) => {
      loader.hide()
      const kind = spellFailure(error).kind
      toast.error(kind === 'hearts_exhausted' ? t('flashcards.heartsOut') : t('vocabulary.spelling.setup.failed'))
      if (kind === 'hearts_exhausted') void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
    },
  })
  // Held until the play page takes over.
  useLoaderHold(start.isPending || start.isSuccess)
  return {
    isPending: start.isPending,
    begin: () => {
      loader.play()
      start.mutate()
    },
  }
}
