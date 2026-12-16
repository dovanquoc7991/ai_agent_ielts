import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { answerGameRound, finishGame, isApiError, queryKeys, startGame, startHeartRestore, type GameAnswerResponse, type GameSession, type RoundResult } from '../../../api'
import heartIcon from '../../../assets/dashboard/heart.svg'
import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import { QueryError } from '../../../pages/QueryError'
import { HeartRestoreButton } from '../../plan/HeartRestoreButton'
import { useHeartNotice } from '../../plan/heartNotice'
import { useMyPlan } from '../../plan/usePlan'
import { useGameSession, useVocabSettings } from '../../vocabulary/hooks'
import {
  answerAccepted, answerFailed, answeredCount, beginFinish, canAnswer, currentResult, currentRound, finishFailed, finishSucceeded,
  isLastRound, markExpired, markHeartsExhausted, nextRound, retryRequest, startGameSession, submitAnswer, matchComplete, startMatch, type AnswerRequest, type GameState, type MatchSelection,
} from '../../vocabulary/gameMachine'
import { gameFailure } from '../../vocabulary/vocabLogic'
import { useSpeakOnNewCard } from '../flashcards/useSpeakOnNewCard'
import { useSpeech } from '../../vocabulary/useSpeech'
import { feedbackKey, pickPool, plantStage } from '../flashcards/feedbackMessage'
import { PlantBadge, type PlantStage } from '../flashcards/PlantBadge'
import { PracticeShell } from '../flashcards/PracticeShell'
import { AfterLoader } from '../loading/AfterLoader'
import { useLoader, useLoaderHold } from '../loading/loaderContext'
import { useFeedbackSound } from '../flashcards/feedbackSound'
import { usePracticeProgress } from '../flashcards/practiceActive'
import '../flashcards/flashcards.css'
import { GameChoice } from './GameChoice'
import { GameMatch } from './GameMatch'
import { GameType } from './GameType'
import { GameResult } from './GameResult'
import { HeartRestoreResult } from './HeartRestoreResult'
import { gamePath, GAMES_HUB, gamesPlayPath } from './gameCatalog'
import '../spelling/spelling.css'
import './games.css'

/** `/practice/games/:id`: the full-screen game (its own shell, like the flashcard practice), then its results. */
export default function GamePlayPage() {
  const { id = '' } = useParams()
  const query = useGameSession(id)
  const sound = useFeedbackSound()
  const session = query.data
  return (
    <PracticeShell sound={sound} exitPath={session ? gamePath(session.game) : GAMES_HUB} titleKey="gamesPractice.title">
      <AfterLoader key={id} pending={query.isPending}>
        {query.isPending ? (
          <Skeleton variant="card" height={320} />
        ) : query.isError || !session ? (
          <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        ) : (
          <GameRunner key={session.id} session={session} sound={sound} />
        )}
      </AfterLoader>
    </PracticeShell>
  )
}

interface Feedback {
  message: string
  stage: PlantStage
}

function GameRunner({ session, sound }: { session: GameSession; sound: ReturnType<typeof useFeedbackSound> }) {
  const { t } = useT()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const heartRestore = session.purpose === 'HEART_RESTORE'
  const notice = useHeartNotice()
  const balance = useMyPlan(false).data?.hearts
  // The pure machine is the source of truth; the ref keeps handlers free of stale closures and double effects.
  const [state, setState] = useState<GameState>(() => startGameSession(session, Date.now()))
  const ref = useRef<GameState>(state)
  /** The option marked in a choice round; it is sent by Check. */
  const [picked, setPicked] = useState<number | null>(null)
  /** The text typed in a type-the-word round and the pairs of a match board (also sent by Check). */
  const [typed, setTyped] = useState('')
  const [board, setBoard] = useState<MatchSelection | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const streak = useRef(0)
  const answers = useRef(0)
  /** Rounds given up with Skip: the server gets `skipped` instead of a response. */
  const skippedRef = useRef(new Set<number>())
  const [finishError, setFinishError] = useState(false)
  const [again, setAgain] = useState<'idle' | 'sending' | 'failed'>('idle')
  const sending = useRef(false)
  const loader = useLoader()
  useLoaderHold(again === 'sending')
  const nextBtn = useRef<HTMLButtonElement>(null)

  const update = (fn: (s: GameState) => GameState) => {
    ref.current = fn(ref.current)
    setState(ref.current)
  }

  /** The wording and the plant of the answer bar, from the run of right answers (the same rules as the deck practice). */
  const recordOutcome = (result: RoundResult) => {
    sound.play(result.correct ? 'correct' : 'wrong')
    streak.current = result.correct ? streak.current + 1 : 0
    answers.current += 1
    const skipped = skippedRef.current.has(result.position)
    const pool = skipped ? 'skipped' : pickPool({ result: result.correct ? 'correct' : 'wrong', retry: 0, streak: streak.current, maxAttempts: 1 })
    setFeedback({ message: t(feedbackKey(pool, answers.current - 1)), stage: plantStage(result.correct, streak.current) })
  }

  const doFinish = async () => {
    const { state: next, call } = beginFinish(ref.current)
    if (!call) return
    update(() => next)
    setFinishError(false)
    try {
      const summary = await finishGame(session.id)
      update((s) => finishSucceeded(s, summary))
      sound.play('done')
      if (summary.restore) {
        void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
        const { hearts } = summary.restore
        if (summary.restore.hearts_awarded > 0 && session.status !== 'FINISHED' && typeof hearts.remaining === 'number' && typeof hearts.daily_limit === 'number') {
          notice('restored', hearts.remaining, hearts.daily_limit)
        }
      }
      for (const key of [queryKeys.vocab.gamification, queryKeys.vocab.progress, queryKeys.vocab.gameStats, ['vocab', 'games'], ['vocab', 'my-words']]) {
        void qc.invalidateQueries({ queryKey: key })
      }
    } catch (error) {
      if (gameFailure(error).kind === 'expired') update(markExpired)
      else {
        update(finishFailed)
        setFinishError(true)
      }
    }
  }

  const send = async (request: AnswerRequest) => {
    if (sending.current) return
    sending.current = true
    try {
      const body = skippedRef.current.has(request.position) ? { position: request.position, skipped: true, response_ms: request.response_ms } : request
      const result = await answerGameRound(session.id, body)
      update((s) => answerAccepted(s, result))
      recordOutcome(result)
      void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
    } catch (error) {
      const failure = gameFailure(error)
      if (failure.kind === 'expired') update(markExpired)
      else if (failure.kind === 'hearts_exhausted') {
        update(markHeartsExhausted)
        void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
      } else if (isApiError(error) && error.status === 409 && error.reason === 'session_finished') void doFinish()
      else update(answerFailed)
    } finally {
      sending.current = false
    }
  }

  const onAnswer = (response: GameAnswerResponse) => {
    sound.prime()
    const round = currentRound(ref.current)
    if (round) skippedRef.current.delete(round.position)
    const { state: next, request } = submitAnswer(ref.current, response, Date.now())
    if (!request) return
    update(() => next)
    void send(request)
  }
  /** Check: sends what the learner marked, typed or paired in the round on screen. */
  const onCheck = () => {
    const r = currentRound(ref.current)
    if (!r) return
    if (r.kind === 'CHOICE' && picked !== null) onAnswer(picked)
    else if (r.kind === 'TYPE' && typed.trim()) onAnswer(typed.trim())
    else if (r.kind === 'MATCH') {
      const b = board ?? startMatch(r.left.length)
      if (matchComplete(b)) onAnswer(b.pairs)
    }
  }
  const onSkip = () => {
    sound.prime()
    const round = currentRound(ref.current)
    if (!round) return
    const { state: next, request } = submitAnswer(ref.current, 0, Date.now())
    if (!request) return
    skippedRef.current.add(round.position)
    update(() => next)
    void send(request)
  }
  const onRetry = () => {
    const { state: next, request } = retryRequest(ref.current)
    if (!request) return
    update(() => next)
    void send(request)
  }
  const onNext = () => {
    sound.prime()
    setPicked(null)
    setTyped('')
    setBoard(null)
    if (isLastRound(ref.current)) void doFinish()
    else update((s) => nextRound(s, Date.now()))
  }

  const playAgain = async () => {
    setAgain('sending')
    loader.play()
    try {
      const next = heartRestore
        ? await startHeartRestore()
        : await startGame({
            game: session.game,
            source_kind: session.source_kind,
            ...(session.source_ref ? { source_ref: session.source_ref } : {}),
            difficulty: session.difficulty,
            round_count: session.round_count,
          })
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.gamification })
      void navigate(gamesPlayPath(next.id))
    } catch {
      loader.hide()
      setAgain('failed')
    }
  }

  // A session that is already finished opens straight on its results (the call is idempotent and pays nothing twice).
  useEffect(() => {
    if (session.status === 'FINISHED') void doFinish()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const round = currentRound(state)
  // A word-to-meaning round reads its word aloud when it appears (when the learner's pronunciation sound is on).
  const { settings } = useVocabSettings()
  const speech = useSpeech(settings.accent, settings.speech_rate)
  useSpeakOnNewCard(`${round?.position}`, round?.kind === 'CHOICE' && round.direction === 'WORD_TO_MEANING' ? round.prompt : null, settings.sound, speech)
  const result = currentResult(state)
  const total = Math.max(1, state.rounds.length)
  const done = answeredCount(state)
  const need = session.need_correct ?? 0
  const heartProgress = useMemo(() => (heartRestore ? { need, answered: done > 0 } : undefined), [heartRestore, need, done])
  usePracticeProgress(done, total, Math.min(done + 1, total), !state.summary && !state.expired, heartProgress)
  // Continue gets focus once the round is graded.
  useEffect(() => {
    if (result) nextBtn.current?.focus()
  }, [result])

  if (state.expired) {
    return (
      <EmptyState hideIcon title={t('gamesPractice.expiredTitle')} description={t('gamesPractice.expiredText')} action={<Button to={gamePath(session.game)}>{t('gamesPractice.backToGame')}</Button>} />
    )
  }
  if (state.summary?.restore) return <HeartRestoreResult summary={state.summary} restore={state.summary.restore} again={again} onAgain={() => void playAgain()} />
  if (state.summary) return <GameResult summary={state.summary} again={again} onAgain={() => void playAgain()} />
  if (!round) return finishError ? <Alert tone="error"><p>{t('gamesPractice.loadFailed')}</p></Alert> : null

  const open = canAnswer(state)
  const pairs = board ?? startMatch(round.kind === 'MATCH' ? round.left.length : 0)
  const canCheck = round.kind === 'CHOICE' ? picked !== null : round.kind === 'TYPE' ? typed.trim() !== '' : matchComplete(pairs)
  const pending = !!state.pending && !state.pending.failed
  const answer = result && 'text' in result.correct_answer ? result.correct_answer.text : null
  const last = isLastRound(state)
  return (
    <section className="fc-play fc-play--bar" aria-label={t('gamesPractice.title')}>
      <div className="fc-q gp-q">
        {heartRestore && (
          <p className="hr-intro">
            <span className="hr-tag"><img src={heartIcon} alt="" draggable={false} />{t('heartRestore.tag')}</span>
            <span className="hr-need">{t('heartRestore.need', { count: need })}</span>
          </p>
        )}
        {round.kind === 'CHOICE' ? (
          <GameChoice key={round.position} round={round} result={result} picked={picked} canPick={open && !pending} onPick={setPicked} onSpeak={speech.speak} />
        ) : round.kind === 'TYPE' ? (
          <GameType key={round.position} round={round} result={result} difficulty={session.difficulty} value={typed} canType={open && !pending} onChange={setTyped} onSubmit={onCheck} />
        ) : (
          <GameMatch key={round.position} round={round} result={result} sel={pairs} canPick={open && !pending} onChange={setBoard} />
        )}
        {state.heartsExhausted && (
          <Alert tone="error">
            <p>{t('gamesPractice.heartsExhausted')}</p>
            {balance && <HeartRestoreButton balance={balance} />}
          </Alert>
        )}
        {state.pending?.failed && (
          <Alert tone="error">
            <p>{t('gamesPractice.saveFailed')}</p>
            <Button size="sm" onClick={onRetry}>{t('gamesPractice.retry')}</Button>
          </Alert>
        )}
        {finishError && (
          <Alert tone="error">
            <p>{t('gamesPractice.loadFailed')}</p>
          </Alert>
        )}
      </div>

      <div className={`fc-bar${result ? ` fc-bar--result is-${result.correct ? 'ok' : 'bad'}` : ''}`}>
        <div className="fc-bar__inner">
          {result ? (
            <>
              <div className="fc-bar__result">
                <PlantBadge stage={feedback?.stage ?? (result.correct ? 1 : 'wilted')} />
                <div className="fc-bar__body sp-feedback">
                  <p className="fc-bar__message" role="status" aria-live="polite">{feedback?.message}</p>
                  {!result.correct && answer && (
                    <p className="fc-bar__answer">
                      {t('vocabulary.spelling.play.answerIs')} <strong>{answer}</strong>
                    </p>
                  )}
                  {result.explanation && <p className="fc-bar__answer">{result.explanation}</p>}
                </div>
              </div>
              <Button ref={nextBtn} size="lg" className="fc-bar__btn" loading={state.finish === 'sending'} onClick={onNext}>
                {last ? t('vocabulary.spelling.play.finish') : t('flashcards.continue')}
              </Button>
            </>
          ) : (
            <>
              <Button size="lg" variant="secondary" className="fc-bar__btn" disabled={!open || pending} onClick={onSkip}>
                {t('gamesPractice.skip')}
              </Button>
              <Button size="lg" className="fc-bar__btn" loading={pending} disabled={!open || !canCheck} onClick={onCheck}>
                {t('vocabulary.spelling.play.check')}
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
