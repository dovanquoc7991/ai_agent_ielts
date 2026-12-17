import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { queryKeys, type DeckEntry } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'
import { QueryError } from '../../../pages/QueryError'
import { loadReviewCards, useHeartsOut, useMyWords, useVocabDeck, useVocabSettings, type ReviewMode } from '../../vocabulary/hooks'
import { ReviewOutbox } from '../../vocabulary/reviewOutbox'
import { useFeedbackSound } from './feedbackSound'
import { readSetting, writeSetting, type AnswerSetting } from './answerModes'
import { DeckPractice, type PracticeSource, type PracticeStep } from './DeckPractice'
import { findStep, nextStep, stepPracticePath, type StepRef } from '../deckSteps'
import { stagePath } from '../roadmap/levels'
import { StepPractice } from './StepPractice'
import { HeartsOutArt } from './HeartsOutArt'
import { FlashcardSession } from './FlashcardSession'
import { PracticeShell } from './PracticeShell'
import { AfterLoader } from '../loading/AfterLoader'
import { useReviewSync } from './useReviewSync'
import './flashcards.css'

const EXIT_PATH = '/dashboard/practice/vocabulary'

function storage() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/**
 * Full-screen flashcard practice: its own light shell (logo and a few icon actions on top) instead of the
 * dashboard. `?mode=learn` practises new words, otherwise the words that are due.
 */
export default function FlashcardPage() {
  const [params] = useSearchParams()
  const deckId = params.get('deck')
  /** `?source=mine` practises the learner's own saved words, `review` the ones that need review, `due` those due by
   *  time only (not answered wrong) and `missed` those last answered wrong. */
  const source = params.get('source')
  /** `&session=2` or `&quiz=1`: one step of a stage of the IELTS roadmap. */
  const step = stepParam(params)
  const mine = deckId === null && source !== null && source in MY_WORDS
  const sound = useFeedbackSound()
  const [answerSetting, setAnswerSetting] = useState<AnswerSetting>(() => readSetting(storage()))
  const changeSetting = (next: AnswerSetting) => {
    setAnswerSetting(next)
    writeSetting(storage(), next)
  }
  return (
    <PracticeShell sound={sound} exitPath={deckId && step ? stagePath(deckId) : EXIT_PATH} answer={deckId || mine ? { value: answerSetting, onChange: changeSetting } : undefined}>
      {deckId ? <DeckBody deckId={deckId} step={step} sound={sound} answerSetting={answerSetting} /> : mine ? <MyWordsBody source={source as keyof typeof MY_WORDS} sound={sound} answerSetting={answerSetting} /> : <ReviewBody sound={sound} params={params} />}
    </PracticeShell>
  )
}

function stepParam(params: URLSearchParams): StepRef | null {
  const kind = params.has('session') ? 'SESSION' : params.has('quiz') ? 'QUIZ' : null
  return kind && { kind, number: Number(params.get(kind.toLowerCase())) }
}

function DeckBody({ deckId, step: asked, sound, answerSetting }: { deckId: string; step: StepRef | null; sound: ReturnType<typeof useFeedbackSound>; answerSetting: AnswerSetting }) {
  const query = useVocabDeck(deckId)
  const steps = query.data?.steps
  // A stage is learned step by step: without an open step in the address, go to the one that comes next.
  if (query.data && steps?.length) {
    const step = findStep(steps, asked)
    if (!step?.unlocked) return <Navigate to={stepPracticePath(deckId, nextStep(steps) ?? steps[0])} replace />
    return (
      <StepPractice key={`${deckId}-${step.kind}-${step.number}`} deck={query.data} step={step}>
        {(practice, words) => <PracticeBody query={query} source={{ id: deckId, words }} emptyKey="deckPractice.empty" sound={sound} answerSetting={answerSetting} step={practice} />}
      </StepPractice>
    )
  }
  return <PracticeBody query={query} source={query.data} emptyKey="deckPractice.empty" sound={sound} answerSetting={answerSetting} />
}

/** Which of the learner's own words each `source` practises. */
const MY_WORDS = {
  mine: { sort: 'recent' },
  review: { due: true },
  due: { due: true, missed: false },
  missed: { missed: true },
} as const

/** The learner's own words (50 at most), practised like a deck. */
function MyWordsBody({ source, sound, answerSetting }: { source: keyof typeof MY_WORDS; sound: ReturnType<typeof useFeedbackSound>; answerSetting: AnswerSetting }) {
  const query = useMyWords({ ...MY_WORDS[source], per_page: 50 })
  const words: DeckEntry[] | undefined = query.data?.data.filter((w) => !w.suspended).map((w, i) => ({ position: i + 1, word: w.word, user_word: w }))
  return <PracticeBody query={query} source={words && { id: null, words }} emptyKey={source === 'mine' ? 'deckPractice.emptyMine' : 'deckPractice.emptyReview'} sound={sound} answerSetting={answerSetting} />
}

interface QueryState {
  isPending: boolean
  isError: boolean
  isFetching: boolean
  error: unknown
  refetch: () => unknown
}

function PracticeBody(props: Parameters<typeof PracticeContent>[0]) {
  return (
    <AfterLoader pending={props.query.isPending}>
      <PracticeContent {...props} />
    </AfterLoader>
  )
}

/** Loading, error, no hearts and empty states shared by deck practice and own-words practice. */
function PracticeContent({ query, source, emptyKey, sound, answerSetting, step }: { query: QueryState; source: PracticeSource | undefined; emptyKey: MessageKey; sound: ReturnType<typeof useFeedbackSound>; answerSetting: AnswerSetting; step?: PracticeStep }) {
  const { t } = useT()
  // Decided once per visit so a round that spends the last heart keeps its own message instead of being unmounted.
  const heartsOutNow = useHeartsOut()
  const [blocked, setBlocked] = useState<boolean | null>(null)
  if (heartsOutNow !== undefined && blocked === null) setBlocked(heartsOutNow)
  // A quiz costs no hearts, so it stays open without them.
  if (blocked && !step?.quiz) return <EmptyState icon={<HeartsOutArt />} title={t('flashcards.heartsOutTitle')} description={t('flashcards.heartsOut')} action={<Button to={step?.exitPath ?? EXIT_PATH}>{t('flashcards.result.back')}</Button>} />
  if (query.isPending || !source) {
    if (query.isError) return <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
    return <Skeleton variant="card" height={320} />
  }
  if (source.words.length === 0)
    return <EmptyState art="decks" title={t('flashcards.empty.title')} description={t(emptyKey)} action={<Button to={EXIT_PATH}>{t('flashcards.result.back')}</Button>} />
  return <DeckPractice deck={source} sound={sound} answerSetting={answerSetting} step={step} />
}

/** Ratings still queued from an earlier visit are sent even when no card is left to show. */
function FlushPending() {
  useReviewSync()
  return null
}

function ReviewBody({ sound, params }: { sound: ReturnType<typeof useFeedbackSound>; params: URLSearchParams }) {
  const { t } = useT()
  const mode: ReviewMode = params.get('mode') === 'learn' ? 'learn' : 'review'
  const qc = useQueryClient()
  const { settings } = useVocabSettings()
  const [round, setRound] = useState(0)
  const query = useQuery({
    queryKey: [...queryKeys.vocabReview.queue(mode), 'flashcards', round],
    queryFn: ({ signal }) => loadReviewCards(mode, new ReviewOutbox(storage()).pendingWordIds(), signal),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: 'always',
  })
  // Decided once per batch so a session that runs out of hearts keeps its own message instead of being unmounted.
  const heartsOutNow = useHeartsOut()
  const [gate, setGate] = useState<{ round: number; out: boolean } | null>(null)
  if (heartsOutNow !== undefined && (gate === null || gate.round !== round)) setGate({ round, out: heartsOutNow })
  const blocked = gate?.round === round && gate.out

  const more = () => {
    void qc.removeQueries({ queryKey: queryKeys.vocabReview.queue(mode) })
    setRound((r) => r + 1)
  }

  let body
  if (query.isPending) {
    body = <Skeleton variant="card" height={320} />
  } else if (query.isError) {
    body = <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
  } else if (blocked) {
    body = <EmptyState icon={<HeartsOutArt />} title={t('flashcards.heartsOutTitle')} description={t('flashcards.heartsOut')} action={<Button to={EXIT_PATH}>{t('flashcards.result.back')}</Button>} />
  } else if (query.data.cards.length === 0) {
    body = (
      <>
        <FlushPending />
        <EmptyState art="flashcards" title={t('flashcards.empty.title')} description={t('flashcards.empty.text')} action={<Button to={EXIT_PATH}>{t('flashcards.result.back')}</Button>} />
      </>
    )
  } else {
    body = (
      <FlashcardSession
        key={`${mode}-${round}-${query.dataUpdatedAt}`}
        cards={query.data.cards}
        accent={query.data.meta.accent}
        settings={settings}
        sound={sound}
        onMore={more}
      />
    )
  }

  return (
    <AfterLoader key={round} pending={query.isPending}>
      {body}
    </AfterLoader>
  )
}
