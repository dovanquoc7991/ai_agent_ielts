import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Check, X } from 'lucide-react'
import { answerGameRound, finishGame, isApiError, queryKeys, startGame, type GameAnswerResponse, type GameSession, type GameSummary } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import {
  allAnswered,
  answerAccepted,
  answerFailed,
  answeredCount,
  beginFinish,
  canAnswer,
  currentResult,
  currentRound,
  finishFailed,
  finishSucceeded,
  isLastRound,
  markExpired,
  markHeartsExhausted,
  nextRound,
  retryRequest,
  startGameSession,
  submitAnswer,
  type AnswerRequest,
  type GameState,
} from './gameMachine'
import { ChoiceRenderer, MatchRenderer, TypeRenderer } from './GameRounds'
import { useGameSession, useQuestNotifier } from './hooks'
import { gameFailure, GAME_THEME } from './vocabLogic'
import { shouldCelebrateGame } from './effectsLogic'
import { VocabHero, VocabularyNav } from './VocabularyShared'
import { Confetti, CountUp } from './VocabEffects'
import './vocabulary.css'

/** `/dashboard/vocabulary/games/:id`: plays, resumes and shows the results of one game session. */
export default function GamePlayPage() {
  const { t } = useT()
  const { id = '' } = useParams()
  const query = useGameSession(id)
  const session = query.data
  const title = session ? t(`vocabulary.games.type.${session.game}.name`) : t('vocabulary.games.title')
  return (
    <div className="vocab-page">
      <Seo title={title} noindex canonicalPath={false} />
      <VocabHero title={title} emoji={session ? GAME_THEME[session.game].emoji : 'bullseye'} hue={session ? GAME_THEME[session.game].hue : 'rose'} />
      <VocabularyNav />
      {query.isPending ? (
        <div aria-hidden="true">
          <Skeleton variant="card" height={260} />
        </div>
      ) : query.isError || !session ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : (
        <GameRunner key={session.id} session={session} />
      )}
    </div>
  )
}

function GameRunner({ session }: { session: GameSession }) {
  const quests = useQuestNotifier()
  const { t } = useT()
  const qc = useQueryClient()
  // The pure machine is the source of truth; the ref keeps handlers free of stale closures and double effects.
  const [state, setState] = useState<GameState>(() => startGameSession(session, Date.now()))
  const ref = useRef<GameState>(state)
  const [finishError, setFinishError] = useState(false)
  const sending = useRef(false)
  const roundEl = useRef<HTMLDivElement>(null)
  const nextBtn = useRef<HTMLElement>(null)
  const resultsHead = useRef<HTMLHeadingElement>(null)

  const update = (fn: (s: GameState) => GameState) => {
    ref.current = fn(ref.current)
    setState(ref.current)
  }

  const doFinish = async () => {
    const { state: next, call } = beginFinish(ref.current)
    if (!call) return
    update(() => next)
    setFinishError(false)
    const questsDone = quests.watch()
    try {
      const summary = await finishGame(session.id)
      void questsDone()
      update((s) => finishSucceeded(s, summary))
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.gamification })
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.progress })
      void qc.invalidateQueries({ queryKey: ['vocab', 'games'] })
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
      const result = await answerGameRound(session.id, request)
      update((s) => answerAccepted(s, result))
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
    const { state: next, request } = submitAnswer(ref.current, response, Date.now())
    if (!request) return
    update(() => next)
    void send(request)
  }
  const onRetry = () => {
    const { state: next, request } = retryRequest(ref.current)
    if (!request) return
    update(() => next)
    void send(request)
  }

  // A session that is already finished opens straight on its results (the call is idempotent and pays nothing twice).
  useEffect(() => {
    if (session.status === 'FINISHED') void doFinish()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const round = currentRound(state)
  const result = currentResult(state)
  // Focus moves to the round on each new round, and to the Next button once the answer is graded.
  useEffect(() => {
    if (!state.summary && !state.expired) roundEl.current?.querySelector<HTMLElement>('[data-round-focus]')?.focus()
  }, [state.index, state.summary, state.expired])
  useEffect(() => {
    if (result) nextBtn.current?.focus()
  }, [result])
  useEffect(() => {
    if (state.summary) resultsHead.current?.focus()
  }, [state.summary])

  if (state.expired) {
    return (
      <Card as="section" padding="lg" className="vocab-review__summary" aria-labelledby="game-expired-h">
        <h2 id="game-expired-h" tabIndex={-1} ref={(el) => el?.focus()}>
          {t('vocabulary.games.play.expired.title')}
        </h2>
        <p>{t('vocabulary.games.play.expired.text')}</p>
        <div className="vocab-card__actions">
          <Button to="/dashboard/vocabulary/games">{t('vocabulary.games.play.expired.back')}</Button>
        </div>
      </Card>
    )
  }

  if (state.summary) return <GameResults summary={state.summary} headingRef={resultsHead} />

  if (!round) return null
  const last = isLastRound(state)
  const answerable = canAnswer(state)
  const answeredNow = answeredCount(state)

  return (
    <div className="vocab-review">
      <div className="vocab-review__bar vocab-review__bar--game">
        <progress
          className="vocab-review__progress"
          value={answeredNow}
          max={Math.max(1, state.rounds.length)}
          aria-label={t('vocabulary.games.play.progress')}
        />
        <p className="vocab-counts">{t('vocabulary.games.play.round', { n: state.index + 1, total: state.rounds.length })}</p>
      </div>
      <Card className="vocab-review__card vocab-game__card" padding="md" data-hue={GAME_THEME[session.game].hue}>
        <div ref={roundEl} key={round.position} className="vocab-game__round">
          {round.kind === 'CHOICE' && <ChoiceRenderer round={round} result={result} canAnswer={answerable} onAnswer={onAnswer} />}
          {round.kind === 'TYPE' && <TypeRenderer round={round} result={result} canAnswer={answerable} onAnswer={onAnswer} difficulty={session.difficulty} />}
          {round.kind === 'MATCH' && <MatchRenderer round={round} result={result} canAnswer={answerable} onAnswer={onAnswer} />}
        </div>

        <div className="game-feedback" role="status" aria-live="polite">
          {state.pending && !state.pending.failed && <p className="vocab-card__note">{t('vocabulary.games.play.saving')}</p>}
          {result && <Feedback round={round} result={result} />}
        </div>
        {state.heartsExhausted && (
          <Alert tone="error">
            <p>{t('vocabulary.games.play.heartsExhausted')}</p>
          </Alert>
        )}
        {state.pending?.failed && (
          <Alert tone="error">
            <p>{t('vocabulary.games.play.saveFailed')}</p>
            <Button size="sm" onClick={onRetry}>
              {t('vocabulary.games.play.retry')}
            </Button>
          </Alert>
        )}
        {finishError && (
          <Alert tone="error">
            <p>{t('vocabulary.games.results.loadFailed')}</p>
          </Alert>
        )}
        {result && (
          <div className="vocab-card__actions vocab-dock">
            {last || allAnswered(state) ? (
              <Button ref={nextBtn} size="lg" variant="accent" loading={state.finish === 'sending'} onClick={() => void doFinish()}>
                {t('vocabulary.games.play.finish')}
              </Button>
            ) : (
              <Button ref={nextBtn} size="lg" variant="accent" onClick={() => update((s) => nextRound(s, Date.now()))}>
                {t('vocabulary.games.play.next')}
              </Button>
            )}
          </div>
        )}
      </Card>
    </div>
  )
}

/** Text plus icon, never colour alone. Wording is encouraging, with the right answer shown. */
function Feedback({ round, result }: { round: NonNullable<ReturnType<typeof currentRound>>; result: NonNullable<ReturnType<typeof currentResult>> }) {
  const { t, formatNumber } = useT()
  const answer = 'text' in result.correct_answer ? result.correct_answer.text : null
  return (
    <div className={result.correct ? 'game-feedback__box game-feedback__box--ok' : 'game-feedback__box game-feedback__box--no'}>
      <p className="game-feedback__head">
        {result.correct ? <Check size={18} aria-hidden="true" /> : <X size={18} aria-hidden="true" />}{' '}
        {round.kind === 'MATCH'
          ? t('vocabulary.games.play.matchResult', { n: formatNumber(result.pairs_correct ?? 0), total: formatNumber(round.left.length) })
          : result.correct
            ? t('vocabulary.games.play.correct')
            : t('vocabulary.games.play.incorrect')}
      </p>
      {round.kind === 'CHOICE' && answer && !result.correct && <p>{t('vocabulary.games.play.answerIs', { answer })}</p>}
      {round.kind === 'TYPE' && answer && <p>{t('vocabulary.games.play.typeWord', { word: answer })}</p>}
      {result.explanation && <p className="vocab-card__note">{t('vocabulary.games.play.example', { text: result.explanation })}</p>}
    </div>
  )
}

function GameResults({ summary, headingRef }: { summary: GameSummary; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  const { t, formatNumber } = useT()
  const navigate = useNavigate()
  const [again, setAgain] = useState<'idle' | 'sending' | 'failed'>('idle')
  const { xp } = summary
  const celebrate = shouldCelebrateGame({ correct: summary.correct_count, total: summary.round_count })
  const playAgain = async () => {
    setAgain('sending')
    try {
      const next = await startGame({
        game: summary.game,
        source_kind: summary.source_kind,
        ...(summary.source_ref ? { source_ref: summary.source_ref } : {}),
        difficulty: summary.difficulty,
        round_count: summary.round_count,
      })
      navigate(`/dashboard/vocabulary/games/${next.id}`)
    } catch {
      setAgain('failed')
    }
  }
  return (
    <Card as="section" padding="lg" className="vocab-review__summary" aria-labelledby="game-results-h" data-hue={celebrate ? 'amber' : GAME_THEME[summary.game].hue}>
      {celebrate && <Confetti />}
      <div className="vocab-summary__hero">
        <span className="vocab-ring" aria-hidden="true">
          <svg viewBox="0 0 120 120" width="112" height="112">
            <circle className="vocab-ring__track" cx="60" cy="60" r="52" pathLength="100" />
            <circle
              className="vocab-ring__fill"
              cx="60"
              cy="60"
              r="52"
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset={100 - Math.round(Math.max(0, Math.min(1, summary.accuracy)) * 100)}
            />
          </svg>
          <span className="vocab-ring__label">
            {formatNumber(summary.correct_count)}/{formatNumber(summary.round_count)}
          </span>
        </span>
        <h2 id="game-results-h" tabIndex={-1} ref={headingRef}>
          {t('vocabulary.games.results.title')}
        </h2>
      </div>
      <dl className="vocab-report__summary vocab-tiles">
        <div>
          <dt>{t('vocabulary.games.results.score')}</dt>
          <dd>
            <CountUp value={summary.score} text={formatNumber} />
          </dd>
        </div>
        <div>
          <dt>{t('vocabulary.games.results.correct')}</dt>
          <dd>{t('vocabulary.games.results.correctValue', { correct: formatNumber(summary.correct_count), total: formatNumber(summary.round_count) })}</dd>
        </div>
        <div>
          <dt>{t('vocabulary.games.results.accuracy')}</dt>
          <dd>{formatNumber(summary.accuracy, { style: 'percent', maximumFractionDigits: 0 })}</dd>
        </div>
        <div>
          <dt>{t('vocabulary.games.results.xpEarned')}</dt>
          <dd>{t('vocabulary.games.results.xpValue', { xp: formatNumber(summary.xp_awarded) })}</dd>
        </div>
      </dl>
      {summary.xp_awarded === 0 && <p className="vocab-card__note">{t('vocabulary.games.results.noXp')}</p>}
      <div>
        <p>
          <strong>{t('vocabulary.games.results.level', { level: formatNumber(xp.level) })}</strong>{' '}
          {xp.xp_to_next === null ? t('vocabulary.games.results.topLevel') : t('vocabulary.games.results.toNext', { xp: formatNumber(xp.xp_to_next), next: formatNumber(xp.level + 1) })}
        </p>
        <p className="vocab-card__note">{t('vocabulary.games.results.xpTotal', { xp: formatNumber(xp.xp_total) })}</p>
      </div>
      <section aria-labelledby="game-missed-h" className="vocab-section">
        <h3 id="game-missed-h">{t('vocabulary.games.results.missedTitle')}</h3>
        {summary.missed.length === 0 ? (
          <p>{t('vocabulary.games.results.missedNone')}</p>
        ) : (
          <ul className="vocab-tally-list">
            {summary.missed.map((m) => (
              <li key={m.position}>
                <Link to={`/dashboard/vocabulary?q=${encodeURIComponent(m.term)}`} aria-label={t('vocabulary.games.results.missedLink', { term: m.term })}>
                  {m.term}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {again === 'failed' && <Alert tone="error">{t('vocabulary.games.results.againFailed')}</Alert>}
      <div className="vocab-card__actions vocab-summary__actions">
        <Button size="lg" variant="accent" loading={again === 'sending'} onClick={() => void playAgain()}>
          {t('vocabulary.games.results.playAgain')}
        </Button>
        <Button size="lg" variant="secondary" to="/dashboard/vocabulary/review">
          {t('vocabulary.games.results.review')}
        </Button>
        <Button size="lg" variant="secondary" to="/dashboard/vocabulary/games">
          {t('vocabulary.games.results.back')}
        </Button>
      </div>
    </Card>
  )
}
