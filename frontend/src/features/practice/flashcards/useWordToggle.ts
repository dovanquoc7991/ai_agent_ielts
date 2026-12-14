import { useState } from 'react'
import { deleteMyWord, saveMyWord, type WordItem } from '../../../api'
import { useToast } from '../../../components/ui'
import { useT } from '../../../i18n/i18nContext'
import { useVocabMutation } from '../../vocabulary/hooks'

/**
 * The heart of a word: adds it to the learner's words or takes it out again, with the shared toasts.
 * `key` identifies the word in the page; `initial` is its saved copy's id when it was already saved (null = not saved).
 */
export function useWordToggle() {
  const { t } = useT()
  const toast = useToast()
  /** Changes made here, by key: the saved copy's id, or null once removed. */
  const [changed, setChanged] = useState<Readonly<Record<string, string | null>>>({})
  const save = useVocabMutation((word: WordItem) => saveMyWord({ word_id: word.id }))
  const unsave = useVocabMutation((userWordId: string) => deleteMyWord(userWordId))

  const savedId = (key: string, initial: string | null) => (key in changed ? changed[key] : initial)

  const toggle = (key: string, term: string, word: WordItem, initial: string | null) => {
    const current = savedId(key, initial)
    if (current) {
      unsave.mutate(current, {
        onSuccess: () => {
          setChanged((m) => ({ ...m, [key]: null }))
          toast.success(t('vocabulary.card.removed', { word: term }))
        },
        onError: () => toast.error(t('vocabulary.card.removeFailed')),
      })
      return
    }
    save.mutate(word, {
      onSuccess: (r) => {
        setChanged((m) => ({ ...m, [key]: r.data.id }))
        toast.success(t('vocabulary.card.savedToast', { word: term }))
      },
      onError: () => toast.error(t('vocabulary.card.saveFailed')),
    })
  }

  return { savedId, toggle, pending: save.isPending || unsave.isPending }
}
