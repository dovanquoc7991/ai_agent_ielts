import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Check, Eye, Play, RotateCcw, Turtle, Volume2, X } from 'lucide-react'
import {
  answerSpelling,
  finishSpelling,
  queryKeys,
  startSpelling,
  type SpellItem,
  type SpellResult,
  type SpellSession,
  type SpellSummary,
  type VocabAccent,
} from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { TextField } from '../../components/ui/fields'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { shouldCelebrateGame } from './effectsLogic'
import { useQuestNotifier, useSpellSession, useVocabSettings } from './hooks'
import { DiffView } from './SpellDiff'
import { playUtterances, transcriptOf, type SpellPlayback } from './spellAudio'
import { confusionText, inputHintKey, inputPropsFor, isKnownTag, SPELL_PAGE, SPELL_THEME, spellFailure } from './spellLogic'
import {
  allAnswered,
  answerAccepted,
  answerFailed,
  answeredCount,
  beginFinish,
  canAnswer,
  canPlay,
  currentItem,
  currentResult,
  finishFailed,
  finishSucceeded,
  isAssisted,
  isLastItem,
  markAssisted,
  markExpired,
  markHeartsExhausted,
  nextItem,
  playsOf,
  recordPlay,
  retryRequest,
  startSpellSession,
  submitSpellAnswer,
  type SpellAnswerRequest,
  type SpellState,
} from './spellMachine'
import { createBrowserSpeechSource, type SpeechSource } from './speech'
import { Confetti, CountUp } from './VocabEffects'
import { VocabHero, VocabularyNav } from './VocabularyShared'
import './vocabulary.css'

/** `/dashboard/vocabulary/spelling/:id`: plays, resumes and shows the results of one Spelling lab session. */
export default function SpellingPlayPage() {
  const { t } = useT()
  const { id = '' } = useParams()
  const query = useSpellSession(id)
  const session = query.data
  const theme = session ? SPELL_THEME[session.category] : { hue: 'violet' as const, emoji: 'headphone' as const }
  return (
    <div className="vocab-page">
      <Seo title={t('vocabulary.spelling.title')} noindex canonicalPath={false} />
      <VocabHero
        title={session ? t(`vocabulary.spelling.category.${session.category}.name`) : t('vocabulary.spelling.title')}
        emoji={theme.emoji}
        hue={theme.hue}
      />
      <VocabularyNav />
      {query.isPending ? (
        <div aria-hidden="true">
          <Skeleton variant="card" height={320} />
        </div>
      ) : query.isError || !session ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : (
        <SpellRunner key={session.id} session={session} />
      )}
    </div>
  )
}

type AudioState = 'idle' | 'playing' | 'ended' | 'error'

/** One voice at a time; the hook lives in the item view, so playback stops when the item changes or the page closes. */
function useSpellAudio(source: SpeechSource, accent: VocabAccent, rate: number) {
  const [state, setState] = useState<AudioState>('idle')
  const current = useRef<SpellPlayback | null>(null)
  const stop = useCallback(() => {
    current.current?.cancel()
    current.current = null
    setState('idle')
  }, [])
  useEffect(() => () => current.current?.cancel(), [])
  const play = useCallback(
    (item: SpellItem, slow: boolean) => {
      current.current?.cancel()
      current.current = playUtterances(source, item.utterances, { accent, rate, slow, onState: setState })
    },
    [source, accent, rate],
  )
  return { supported: source.supported(), state, play, stop }
}

function SpellRunner({ session }: { session: SpellSession }) {
  const { t } = useT()
  const qc = useQueryClient()
  const { settings } = useVocabSettings()
  const quests = useQuestNotifier()
  const source = useMemo<SpeechSource>(() => createBrowserSpeechSource(), [])
  // The pure machine is the source of truth; the ref keeps handlers free of stale closures and double effects.
  const [state, setState] = useState<SpellState>(() => startSpellSession(session, Date.now()))
  const ref = useRef<SpellState>(state)
  const [finishError, setFinishError] = useState(false)
  const sending = useRef(false)
  const itemEl = useRef<HTMLDivElement>(null)
  const nextBtn = useRef<HTMLElement>(null)
  const resultsHead = useRef<HTMLHeadingElement>(null)

  const update = (fn: (s: SpellState) => SpellState) => {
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
      const summary = await finishSpelling(session.id)
      void questsDone()
      update((s) => finishSucceeded(s, summary))
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.gamification })
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.progress })
      void qc.invalidateQueries({ queryKey: ['vocab', 'spells'] })
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.spellWeak })
    } catch (error) {
      if (spellFailure(error).kind === 'expired') update(markExpired)
      else {
        update(finishFailed)
        setFinishError(true)
      }
    }
  }

  const send = async (request: SpellAnswerRequest) => {
    if (sending.current) return
    sending.current = true
    try {
      const result = await answerSpelling(session.id, request)
      update((s) => answerAccepted(s, result))
      void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
    } catch (error) {
      const failure = spellFailure(error)
      if (failure.kind === 'expired') update(markExpired)
      else if (failure.kind === 'hearts_exhausted') {
        update(markHeartsExhausted)
        void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
      }
      else if (failure.kind === 'finished') void doFinish()
      else update(answerFailed)
    } finally {
      sending.current = false
    }
  }

  const onSubmit = (answer: string) => {
    const { state: next, request } = submitSpellAnswer(ref.current, answer, Date.now())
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
  // A session that is already submitted opens straight on its results (the call is idempotent and pays nothing twice).
  useEffect(() => {
    if (session.status === 'SUBMITTED') void doFinish()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const item = currentItem(state)
  const result = currentResult(state)
  // Focus goes to the Play button on each new item (no keyboard pops up) and to Next once the answer is checked.
  useEffect(() => {
    if (!state.summary && !state.expired) itemEl.current?.querySelector<HTMLElement>('[data-round-focus]')?.focus()
  }, [state.index, state.summary, state.expired])
  useEffect(() => {
    if (result) nextBtn.current?.focus()
  }, [result])
  useEffect(() => {
    if (state.summary) resultsHead.current?.focus()
  }, [state.summary])

  if (state.expired) {
    return (
      <Card as="section" padding="lg" className="vocab-review__summary" aria-labelledby="spell-expired-h">
        <h2 id="spell-expired-h" tabIndex={-1} ref={(el) => el?.focus()}>
          {t('vocabulary.spelling.play.expired.title')}
        </h2>
        <p>{t('vocabulary.spelling.play.expired.text')}</p>
        <div className="vocab-card__actions">
          <Button to={SPELL_PAGE}>{t('vocabulary.spelling.play.expired.back')}</Button>
        </div>
      </Card>
    )
  }

  if (state.summary) return <SpellResults summary={state.summary} state={state} headingRef={resultsHead} />
  if (!item) return null

  const last = isLastItem(state)
  const hue = SPELL_THEME[session.category].hue

  return (
    <div className="vocab-review">
      <div className="vocab-review__bar vocab-review__bar--game">
        <progress
          className="vocab-review__progress"
          value={answeredCount(state)}
          max={Math.max(1, state.items.length)}
          aria-label={t('vocabulary.spelling.play.progress')}
        />
        <p className="vocab-counts">{t('vocabulary.spelling.play.item', { n: state.index + 1, total: state.items.length })}</p>
        {session.adaptive && <p className="vocab-counts">{t('vocabulary.spelling.adaptive.note', { count: session.adaptive.weak_items, total: state.items.length })}</p>}
      </div>
      <Card className="vocab-review__card vocab-game__card" padding="md" data-hue={hue}>
        <div ref={itemEl} key={item.position} className="spell-item">
          <ItemView
            item={item}
            result={result}
            canAnswer={canAnswer(state)}
            pending={!!state.pending && !state.pending.failed}
            plays={playsOf(state)}
            canPlay={canPlay(state)}
            assisted={isAssisted(state)}
            source={source}
            accent={session.accent}
            rate={settings.speech_rate}
            onPlay={() => update(recordPlay)}
            onTranscript={() => update(markAssisted)}
            onSubmit={onSubmit}
            next={
              result &&
              (last || allAnswered(state) ? (
                <Button ref={nextBtn} size="lg" variant="accent" loading={state.finish === 'sending'} onClick={() => void doFinish()}>
                  {t('vocabulary.spelling.play.finish')}
                </Button>
              ) : (
                <Button ref={nextBtn} size="lg" variant="accent" onClick={() => update((s) => nextItem(s, Date.now()))}>
                  {t('vocabulary.spelling.play.next')}
                </Button>
              ))
            }
          />
        </div>
        {state.heartsExhausted && (
          <Alert tone="error">
            <p>{t('vocabulary.spelling.play.heartsExhausted')}</p>
          </Alert>
        )}
        {state.pending?.failed && (
          <Alert tone="error">
            <p>{t('vocabulary.spelling.play.saveFailed')}</p>
            <Button size="sm" onClick={onRetry}>
              {t('vocabulary.spelling.play.retry')}
            </Button>
          </Alert>
        )}
        {finishError && (
          <Alert tone="error">
            <p>{t('vocabulary.spelling.results.loadFailed')}</p>
          </Alert>
        )}
      </Card>
    </div>
  )
}

interface ItemViewProps {
  item: SpellItem
  result: SpellResult | null
  canAnswer: boolean
  pending: boolean
  plays: number
  canPlay: boolean
  assisted: boolean
  source: SpeechSource
  accent: VocabAccent
  rate: number
  /** The learner started a play: counts it (the machine enforces max_plays). */
  onPlay: () => void
  onTranscript: () => void
  onSubmit: (answer: string) => void
  next: React.ReactNode
}

function ItemView({ item, result, canAnswer, pending, plays, canPlay, assisted, source, accent, rate, onPlay, onTranscript, onSubmit, next }: ItemViewProps) {
  const { t } = useT()
  const [value, setValue] = useState('')
  const [slow, setSlow] = useState(false)
  const [transcript, setTranscript] = useState(false)
  const input = inputPropsFor(item.input_hint, item.category)
  const audio = useSpellAudio(source, accent, rate)
  const { supported } = audio
  const play = (slow: boolean) => {
    onPlay()
    audio.play(item, slow)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (canAnswer && value.trim()) {
      audio.stop()
      onSubmit(value)
    }
  }
  // On a phone the keyboard hides the field: bring it into view once the visual viewport has resized.
  const keepInView = (e: React.FocusEvent<HTMLInputElement>) => {
    const el = e.currentTarget
    if (typeof window !== 'undefined' && window.visualViewport) setTimeout(() => el.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 300)
  }
  const showTranscript = () => {
    setTranscript(true)
    onTranscript()
  }

  const audioText =
    audio.state === 'playing'
      ? t('vocabulary.spelling.audio.playing')
      : audio.state === 'ended'
        ? t('vocabulary.spelling.audio.ended')
        : audio.state === 'error'
          ? t('vocabulary.spelling.audio.error')
          : ''

  return (
    <form className="spell-form" onSubmit={submit} noValidate>
      <p className="game-round__direction">{t('vocabulary.spelling.play.listen', { label: item.label })}</p>

      {!supported && (
        <Alert tone="warning" title={t('vocabulary.spelling.audio.unsupportedTitle')}>
          <p>{t('vocabulary.spelling.audio.unsupportedText')}</p>
        </Alert>
      )}

      <div className="spell-audio">
        <Button
          type="button"
          size="lg"
          variant="accent"
          className="spell-audio__play"
          data-round-focus=""
          disabled={!supported || !canPlay}
          leftIcon={plays === 0 ? <Play size={22} aria-hidden="true" /> : <RotateCcw size={22} aria-hidden="true" />}
          onClick={() => play(slow)}
        >
          {plays === 0 ? t('vocabulary.spelling.audio.play') : t('vocabulary.spelling.audio.replay')}
        </Button>
        <Button
          type="button"
          size="lg"
          variant={slow ? 'primary' : 'secondary'}
          aria-pressed={slow}
          leftIcon={<Turtle size={20} aria-hidden="true" />}
          onClick={() => setSlow((s) => !s)}
        >
          {t('vocabulary.spelling.audio.slow')}
        </Button>
      </div>
      <p className="vocab-card__note spell-audio__status">
        <Volume2 size={16} aria-hidden="true" />{' '}
        {item.max_plays === null
          ? t('vocabulary.spelling.audio.plays', { n: plays })
          : t('vocabulary.spelling.audio.playsOf', { n: plays, max: item.max_plays })}
        <span role="status" aria-live="polite" className="spell-audio__live">
          {audioText && ` · ${audioText}`}
        </span>
      </p>

      <div className="spell-transcript">
        {transcript || assisted ? (
          <p className="vocab-card__note" aria-live="polite">
            <Eye size={16} aria-hidden="true" /> {t('vocabulary.spelling.transcript.shown')} <strong lang="en">{transcriptOf(item.utterances)}</strong>
          </p>
        ) : (
          !result && (
            <Button type="button" size="sm" variant="secondary" leftIcon={<Eye size={16} aria-hidden="true" />} onClick={showTranscript}>
              {t('vocabulary.spelling.transcript.show')}
            </Button>
          )
        )}
        {(transcript || assisted) && <p className="vocab-card__note">{t('vocabulary.spelling.transcript.assisted')}</p>}
      </div>

      <div className="spell-answer" data-state={result ? (result.correct ? 'correct' : 'wrong') : undefined} data-upper={input.upper || undefined}>
        <TextField
          label={item.label}
          hint={t(inputHintKey(item.input_hint, item.category))}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          readOnly={!canAnswer}
          inputMode={input.inputMode}
          autoCapitalize={input.autoCapitalize}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          maxLength={120}
          onFocus={keepInView}
        />
      </div>

      <div className="game-feedback" role="status" aria-live="polite">
        {pending && <p className="vocab-card__note">{t('vocabulary.spelling.play.saving')}</p>}
        {result && <Feedback result={result} given={value.trim()} assisted={assisted} onReplaySlow={() => audio.play(item, true)} canReplay={supported} />}
      </div>

      <div className="vocab-card__actions vocab-dock">
        {result ? (
          next
        ) : (
          <Button type="submit" size="lg" variant="accent" loading={pending} disabled={!value.trim() || !canAnswer}>
            {t('vocabulary.spelling.play.check')}
          </Button>
        )}
      </div>
    </form>
  )
}

function tagText(t: ReturnType<typeof useT>['t'], tag: SpellResult['error_tags'][number]): string | null {
  if (!isKnownTag(tag.tag)) return null
  return t(`vocabulary.spelling.tag.${tag.tag}`, {
    expected: tag.expected ?? '',
    actual: tag.actual ?? '',
    letter: tag.letter ?? '',
    chars: tag.chars ?? '',
  })
}

/** Text plus icon, never colour alone. The right answer is always shown. */
function Feedback({ result, given, assisted, onReplaySlow, canReplay }: { result: SpellResult; given: string; assisted: boolean; onReplaySlow: () => void; canReplay: boolean }) {
  const { t } = useT()
  const tags = result.error_tags.map((tag) => tagText(t, tag)).filter((x): x is string => !!x)
  return (
    <div className={result.correct ? 'game-feedback__box game-feedback__box--ok' : 'game-feedback__box game-feedback__box--no'}>
      <p className="game-feedback__head">
        {result.correct ? <Check size={18} aria-hidden="true" /> : <X size={18} aria-hidden="true" />}{' '}
        {result.correct ? t('vocabulary.spelling.play.correct') : t('vocabulary.spelling.play.incorrect')}
      </p>
      <p>
        {t('vocabulary.spelling.play.answerIs')} <strong className="spell-value">{result.expected}</strong>
      </p>
      {!result.correct && (
        <p>
          {t('vocabulary.spelling.play.youTyped')} <strong className="spell-value">{given || t('vocabulary.spelling.play.nothing')}</strong>
        </p>
      )}
      {!result.correct && <DiffView diff={result.diff} />}
      {!result.correct && result.diff.length > 0 && <p className="vocab-card__note">{t('vocabulary.spelling.diff.legend')}</p>}
      {!result.correct && tags.map((text, i) => <p key={i}>{text}</p>)}
      {!result.correct && tags.length === 0 && result.explanation && <p className="vocab-card__note">{result.explanation}</p>}
      {assisted && <p className="vocab-card__note">{t('vocabulary.spelling.transcript.assistedResult')}</p>}
      {canReplay && (
        <div className="vocab-card__actions">
          <Button type="button" size="sm" variant="secondary" leftIcon={<Turtle size={16} aria-hidden="true" />} onClick={onReplaySlow}>
            {t('vocabulary.spelling.play.replaySlowly')}
          </Button>
        </div>
      )}
    </div>
  )
}

function SpellResults({ summary, state, headingRef }: { summary: SpellSummary; state: SpellState; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  const { t, formatNumber } = useT()
  const navigate = useNavigate()
  const [again, setAgain] = useState<'idle' | 'sending' | 'failed' | 'limit'>('idle')
  const { xp } = summary
  const correct = summary.correct_count ?? 0
  const celebrate = shouldCelebrateGame({ correct, total: summary.item_count })
  const labelOf = (position: number) => state.items.find((i) => i.position === position)?.label ?? ''
  const playAgain = async () => {
    setAgain('sending')
    try {
      const next = await startSpelling({ category: summary.category, level: summary.level, accent: summary.accent, item_count: summary.item_count })
      navigate(`${SPELL_PAGE}/${next.id}`)
    } catch (error) {
      setAgain(spellFailure(error).kind === 'daily_limit' ? 'limit' : 'failed')
    }
  }
  return (
    <Card as="section" padding="lg" className="vocab-review__summary" aria-labelledby="spell-results-h" data-hue={celebrate ? 'amber' : SPELL_THEME[summary.category].hue}>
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
              strokeDashoffset={100 - Math.round(Math.max(0, Math.min(100, summary.score_pct ?? 0)))}
            />
          </svg>
          <span className="vocab-ring__label">
            {formatNumber(correct)}/{formatNumber(summary.item_count)}
          </span>
        </span>
        <h2 id="spell-results-h" tabIndex={-1} ref={headingRef}>
          {t('vocabulary.spelling.results.title')}
        </h2>
        {summary.adaptive && <p className="vocab-card__note">{t('vocabulary.spelling.adaptive.note', { count: summary.adaptive.weak_items, total: summary.item_count })}</p>}
      </div>
      <dl className="vocab-report__summary vocab-tiles">
        <div>
          <dt>{t('vocabulary.spelling.results.score')}</dt>
          <dd>{formatNumber((summary.score_pct ?? 0) / 100, { style: 'percent', maximumFractionDigits: 0 })}</dd>
        </div>
        <div>
          <dt>{t('vocabulary.spelling.results.correct')}</dt>
          <dd>{t('vocabulary.spelling.results.correctValue', { correct: formatNumber(correct), total: formatNumber(summary.item_count) })}</dd>
        </div>
        <div>
          <dt>{t('vocabulary.spelling.results.xpEarned')}</dt>
          <dd>
            <CountUp value={summary.xp_awarded} text={(n) => t('vocabulary.spelling.results.xpValue', { xp: formatNumber(n) })} />
          </dd>
        </div>
      </dl>
      {summary.xp_awarded === 0 && <p className="vocab-card__note">{t('vocabulary.spelling.results.noXp')}</p>}
      <p>
        <strong>{t('vocabulary.spelling.results.level', { level: formatNumber(xp.level) })}</strong>{' '}
        {xp.xp_to_next === null ? t('vocabulary.spelling.results.topLevel') : t('vocabulary.spelling.results.toNext', { xp: formatNumber(xp.xp_to_next), next: formatNumber(xp.level + 1) })}
      </p>

      {summary.confusions.length > 0 && (
        <section aria-labelledby="spell-conf-h" className="vocab-section">
          <h3 id="spell-conf-h">{t('vocabulary.spelling.results.confusions')}</h3>
          <ul className="spell-confusions">
            {summary.confusions.map((c, i) => (
              <li key={i}>{confusionText(t, c)}</li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="spell-items-h" className="vocab-section">
        <h3 id="spell-items-h">{t('vocabulary.spelling.results.items')}</h3>
        <ol className="spell-results">
          {summary.results.map((r) => (
            <li key={r.position} className="spell-results__row" data-state={!r.answered ? 'open' : r.correct ? 'correct' : 'wrong'}>
              <p className="spell-results__head">
                {r.correct ? <Check size={18} aria-hidden="true" /> : <X size={18} aria-hidden="true" />}{' '}
                <span>{labelOf(r.position)}</span>
                <span className="visually-hidden">
                  {' '}
                  {!r.answered ? t('vocabulary.spelling.results.notAnswered') : r.correct ? t('vocabulary.spelling.play.correct') : t('vocabulary.spelling.play.incorrect')}
                </span>
              </p>
              <p>
                {t('vocabulary.spelling.play.answerIs')} <strong className="spell-value">{r.expected}</strong>
              </p>
              {!r.correct && (
                <p>
                  {t('vocabulary.spelling.play.youTyped')}{' '}
                  <strong className="spell-value">{r.answered && r.given ? r.given : t('vocabulary.spelling.results.notAnswered')}</strong>
                </p>
              )}
              {!r.correct && r.answered && <DiffView diff={r.diff} />}
              {state.assisted[r.position] && <p className="vocab-card__note">{t('vocabulary.spelling.transcript.assistedResult')}</p>}
            </li>
          ))}
        </ol>
      </section>

      {again === 'failed' && <Alert tone="error">{t('vocabulary.spelling.results.againFailed')}</Alert>}
      {again === 'limit' && (
        <Alert tone="info" title={t('vocabulary.spelling.dailyLimit.title')}>
          <p>{t('vocabulary.spelling.results.againLimit')}</p>
          <div className="vocab-card__actions">
            <Button size="sm" to="/pricing">
              {t('vocabulary.spelling.dailyLimit.pricing')}
            </Button>
          </div>
        </Alert>
      )}
      <div className="vocab-card__actions vocab-summary__actions">
        <Button size="lg" variant="accent" loading={again === 'sending'} onClick={() => void playAgain()}>
          {t('vocabulary.spelling.results.again')}
        </Button>
        <Button size="lg" variant="secondary" to={SPELL_PAGE}>
          {t('vocabulary.spelling.results.back')}
        </Button>
        <Link className="vocab-card__note" to="/dashboard/vocabulary/games">
          {t('vocabulary.spelling.results.games')}
        </Link>
      </div>
    </Card>
  )
}
