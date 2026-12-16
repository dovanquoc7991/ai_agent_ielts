import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { isApiError, queryKeys, startHeartRestore } from '../../api'
import { useToast } from '../../components/ui'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { useLoader, useLoaderHold } from '../practice/loading/loaderContext'
import { gamesPlayPath } from '../practice/games/gameCatalog'

/** The friendly message for a refused restore start, by the documented `reason`. */
export function restoreFailureKey(error: unknown): MessageKey {
  if (isApiError(error)) {
    if (error.reason === 'not_needed') return 'heartRestore.notNeeded'
    if (error.reason === 'no_mistakes') return 'heartRestore.noMistakes'
    if (error.reason === 'restore_cap_reached') return 'heartRestore.capReached'
    if (error.reason === 'not_applicable') return 'heartRestore.notApplicable'
  }
  return 'heartRestore.failed'
}

/** Starts a restore game behind the system loading screen, then opens the game page. Starting never needs hearts. */
export function useHeartRestore() {
  const { t } = useT()
  const toast = useToast()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const loader = useLoader()
  const start = useMutation({
    mutationFn: startHeartRestore,
    onSuccess: (session) => void navigate(gamesPlayPath(session.id)),
    onError: (error) => {
      loader.hide()
      const key = restoreFailureKey(error)
      if (key === 'heartRestore.failed') toast.error(t(key))
      else toast.info(t(key))
      // The balance on screen was out of date: read it again.
      if (key !== 'heartRestore.failed') void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
    },
  })
  // Held until the game page takes over.
  useLoaderHold(start.isPending || start.isSuccess)
  return {
    pending: start.isPending || start.isSuccess,
    begin: () => {
      if (start.isPending || start.isSuccess) return
      loader.play()
      start.mutate()
    },
  }
}
