import { useToast } from '../../components/ui'
import { useT } from '../../i18n/i18nContext'
import { saveFailure } from './vocabLogic'

import { useMyPlan } from '../plan/usePlan'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  DEFAULT_VOCAB_SETTINGS,
  getReviewQueue,
  getVocabDeck,
  getGame,
  getSpelling,
  getSpellWeakSpots,
  listSpelling,
  getSpellRecommendations,
  getVocabProgress,
  getVocabGroups,
  getVocabJourney,
  getVocabPacks,
  getVocabRoadmap,
  listGames,
  getVocabSettings,
  listMyWords,
  listVocabDecks,
  deleteMyWord,
  saveMyWord,
  queryKeys,
  type MyWordParams,
  type ReviewCard,
  type ReviewQueue,
  type VocabDeckParams,
  type VocabSettings,
  type WordItem,
} from '../../api'

export function useMyWords(params: MyWordParams) {
  return useQuery({
    queryKey: queryKeys.vocab.myWords(params),
    queryFn: ({ signal }) => listMyWords(params, signal),
    placeholderData: keepPreviousData,
  })
}

export function useVocabDecks(params: VocabDeckParams = {}) {
  return useQuery({
    queryKey: queryKeys.vocab.decks(params),
    queryFn: ({ signal }) => listVocabDecks(params, signal),
  })
}

export function useVocabDeck(id: string) {
  return useQuery({ queryKey: queryKeys.vocab.deck(id), queryFn: ({ signal }) => getVocabDeck(id, signal) })
}

export function useVocabRoadmap() {
  return useQuery({ queryKey: queryKeys.vocab.roadmap, queryFn: ({ signal }) => getVocabRoadmap(signal) })
}

export function useVocabGroups() {
  return useQuery({ queryKey: queryKeys.vocab.groups, queryFn: ({ signal }) => getVocabGroups(signal) })
}

export function useVocabPacks(type: string) {
  // Always refetched on mount: the `:type` page redirects to `current_pack`, which a cached copy may not know yet.
  return useQuery({ queryKey: queryKeys.vocab.packs(type), queryFn: ({ signal }) => getVocabPacks(type, signal), refetchOnMount: 'always' })
}

export function useVocabJourney(type: string, pack: string) {
  return useQuery({ queryKey: queryKeys.vocab.journey(type, pack), queryFn: ({ signal }) => getVocabJourney(type, pack, signal) })
}

/** Settings with the documented defaults while loading or if the request fails (display only). */
export function useVocabSettings() {
  const query = useQuery({ queryKey: queryKeys.vocab.settings, queryFn: ({ signal }) => getVocabSettings(signal), staleTime: 60_000 })
  const settings: VocabSettings = query.data ?? DEFAULT_VOCAB_SETTINGS
  return { ...query, settings }
}

/** A learner write; refetches every vocabulary query afterwards (saved flags, counts, decks). */
export function useVocabMutation<V, R>(fn: (vars: V) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation<R, unknown, V>({
    mutationFn: fn,
    // Also after a failure: a conflict means the lists were stale.
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.vocab.all }),
  })
}

/** Save / Saved toggle of a bank word with the shared toasts (saved, restored, already saved, removed). */
export function useSaveToggle() {
  const { t } = useT()
  const toast = useToast()
  const save = useVocabMutation((word: WordItem) => saveMyWord({ word_id: word.id }))
  const remove = useVocabMutation((word: WordItem) => deleteMyWord(word.user_word_id ?? ''))

  const toggle = (word: WordItem) => {
    if (word.saved && word.user_word_id) {
      remove.mutate(word, {
        onSuccess: () => toast.success(t('vocabulary.card.removed', { word: word.headword })),
        onError: () => toast.error(t('vocabulary.card.removeFailed')),
      })
      return
    }
    save.mutate(word, {
      onSuccess: (r) =>
        r.restored
          ? toast.info(t('vocabulary.card.restored', { word: word.headword }))
          : toast.success(t('vocabulary.card.savedToast', { word: word.headword })),
      onError: (error) => {
        const failure = saveFailure(error)
        if (failure.kind === 'already_saved') toast.info(t('vocabulary.card.alreadySaved', { word: word.headword }))
        else toast.error(t('vocabulary.card.saveFailed'))
      },
    })
  }
  return { toggle, pendingId: save.isPending ? (save.variables?.id ?? null) : remove.isPending ? (remove.variables?.id ?? null) : null }
}

export function useVocabProgress() {
  return useQuery({ queryKey: queryKeys.vocab.progress, queryFn: ({ signal }) => getVocabProgress(signal), staleTime: 30_000, refetchOnMount: 'always' })
}

export type ReviewMode = 'review' | 'learn'
/** Review batch = the daily review cap (30) with a "continue" option; Learn scans larger pages for new cards. */
const QUEUE_LIMIT: Record<ReviewMode, number> = { review: 30, learn: 50 }
const MAX_QUEUE_PAGES = 10

/**
 * The cards of one session: "review" = due cards, "learn" = new cards. The server lists due reviews before new
 * cards, so Learn may need the next pages. Cards whose answer is still in the outbox are left out.
 */
export async function loadReviewCards(
  mode: ReviewMode,
  rated: ReadonlySet<string>,
  signal?: AbortSignal,
): Promise<{ cards: ReviewCard[]; meta: ReviewQueue['meta'] }> {
  const wanted = (c: ReviewCard) => (mode === 'learn' ? c.is_new : !c.is_new) && !rated.has(c.user_word_id)
  let offset = 0
  for (let page = 0; ; page++) {
    const res = await getReviewQueue({ limit: QUEUE_LIMIT[mode], offset }, signal)
    const cards = res.data.filter(wanted)
    if (cards.length > 0 || !res.meta.has_more || res.meta.next_offset === null || page >= MAX_QUEUE_PAGES) return { cards, meta: res.meta }
    offset = res.meta.next_offset
  }
}

/** True when the plan reports 0 hearts left today (undefined while unknown); the server stays authoritative. */
export function useHeartsOut(): boolean | undefined {
  const plan = useMyPlan()
  return plan.data ? plan.data.hearts.remaining === 0 : undefined
}

export function useGameHistory(page: number) {
  return useQuery({
    queryKey: queryKeys.vocab.games(page),
    queryFn: ({ signal }) => listGames({ page, per_page: 5 }, signal),
    placeholderData: keepPreviousData,
    refetchOnMount: 'always',
  })
}

/** The session behind /games/:id; read once per visit (the player keeps its own state afterwards). */
export function useGameSession(id: string) {
  return useQuery({
    queryKey: queryKeys.vocab.game(id),
    queryFn: ({ signal }) => getGame(id, signal),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: 'always',
  })
}

export function useSpellHistory(page: number) {
  return useQuery({
    queryKey: queryKeys.vocab.spells(page),
    queryFn: ({ signal }) => listSpelling({ page, per_page: 5 }, signal),
    placeholderData: keepPreviousData,
    refetchOnMount: 'always',
  })
}

export function useSpellWeakSpots() {
  return useQuery({ queryKey: queryKeys.vocab.spellWeak, queryFn: ({ signal }) => getSpellWeakSpots(signal), refetchOnMount: 'always' })
}

/** The session behind /spelling/:id; read once per visit (the player keeps its own state afterwards). */
export function useSpellSession(id: string) {
  return useQuery({
    queryKey: queryKeys.vocab.spell(id),
    queryFn: ({ signal }) => getSpelling(id, signal),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: 'always',
  })
}

/** Lab advice for a finished Listening attempt (SPL-41); an error just means no card. */
export function useSpellRecommendations(attemptId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.vocab.spellRecs(attemptId),
    queryFn: ({ signal }) => getSpellRecommendations(attemptId, signal),
    enabled: enabled && attemptId !== '',
    retry: false,
  })
}
