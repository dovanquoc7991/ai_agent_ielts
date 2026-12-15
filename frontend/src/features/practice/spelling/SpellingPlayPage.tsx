import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { Eye, Play, RotateCcw, Turtle, Volume2 } from 'lucide-react'
import { answerSpelling, finishSpelling, queryKeys, startSpelling, startSpellMistakes, type SpellItem, type SpellResult, type SpellSession, type VocabAccent } from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'
import { QueryError } from '../../../pages/QueryError'
import { useSpellSession, useVocabSettings } from '../../vocabulary/hooks'
import { DiffView } from '../../vocabulary/SpellDiff'
import { transcriptOf } from '../../vocabulary/spellAudio'
import { inputHintKey, inputPropsFor, isKnownTag, spellFailure } from '../../vocabulary/spellLogic'
import {
  answerAccepted, answerFailed, beginFinish, canAnswer, canPlay, currentItem, currentResult, finishFailed, finishSucceeded,
  isAssisted, isLastItem, markAssisted, markExpired, markHeartsExhausted, nextItem, playsOf, recordPlay, retryRequest, startSpellSession, submitSpellAnswer,
  type SpellAnswerRequest, type SpellState,
} from '../../vocabulary/spellMachine'
import { createBrowserSpeechSource, type SpeechSource } from '../../vocabulary/speech'
import { feedbackKey, pickPool, plantStage } from '../flashcards/feedbackMessage'
import { PlantBadge, type PlantStage } from '../flashcards/PlantBadge'
import { PracticeShell } from '../flashcards/PracticeShell'
import { AfterLoader } from '../loading/AfterLoader'
import { useLoader, useLoaderHold } from '../loading/loaderContext'
import { useFeedbackSound } from '../flashcards/feedbackSound'
import { usePracticeProgress } from '../flashcards/practiceActive'
import '../flashcards/flashcards.css'
import { SpellingResult } from './SpellingResult'
import { MAX_ATTEMPTS, nextDue, requeue, tick, type RetryEntry } from './spellRetry'
import { backPathOf, SPELLING_HUB, spellingPlayPath } from './spellingGames'
import { useSpellAudio } from './useSpellAudio'
import './spelling.css'

/** `/practice/spelling/:id`: the full-screen game (its own shell, like the flashcard practice), then its results. */
export default function SpellingPlayPage() {
  const { id = '' } = useParams()
  const query = useSpellSession(id)
  const sound = useFeedbackSound()
  const session = query.data
  return (
    <PracticeShell sound={sound} exitPath={session ? backPathOf(session.category) : SPELLING_HUB} titleKey="spellingPractice.title">
      <AfterLoader key={id} pending={query.isPending}>
        {query.isPending ? (
          <Skeleton variant="card" height={320} />
        ) : query.isError || !session ? (
          <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        ) : (
          <SpellRunner key={session.id} session={session} sound={sound} />
        )}
      </AfterLoader>
    </PracticeShell>
  )
}

/** An item shown again after a wrong answer: practice only, the server checks it but does not store or score it. */
interface RetryView {
  position: number
  retry: number
  result: SpellResult | null
  pending: boolean
  failed: boolean
  plays: number
  assisted: boolean
  shownAt: number
  request: SpellAnswerRequest | null
}

interface Flow {
  /** Wrong items waiting to come back (see spellRetry.ts). */
  queue: RetryEntry[]
  retry: RetryView | null
  /** Positions that have left the round: right, or out of attempts. */
  left: number[]
  /** Right answers in a row and answers given so far (the plant grows with the first, the wordings rotate with the second). */
  streak: number
  answers: number
  feedback: { message: string; stage: PlantStage } | null
}

function SpellRunner({ session, sound }: { session: SpellSession; sound: ReturnType<typeof useFeedbackSound> }) {
  const { t } = useT()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { settings } = useVocabSettings()
  const source = useMemo<SpeechSource>(() => createBrowserSpeechSource(), [])
  // The pure machine is the source of truth; the ref keeps handlers free of stale closures and double effects.
  const [state, setState] = useState<SpellState>(() => startSpellSession(session, Date.now()))
  const ref = useRef<SpellState>(state)
  const [flow, setFlow] = useState<Flow>(() => ({
    queue: [],
    retry: null,
    left: session.items.filter((i) => i.answered).map((i) => i.position),
    streak: 0,
    answers: 0,
    feedback: null,
  }))
  const flowRef = useRef<Flow>(flow)
  const [finishError, setFinishError] = useState(false)
  const [again, setAgain] = useState<'idle' | 'sending' | 'failed'>('idle')
  const sending = useRef(false)
  const loader = useLoader()
  useLoaderHold(again === 'sending')
  /** Items answered with Skip: they are not shown again (they stay in the learner's mistakes). */
  const skippedRef = useRef(new Set<number>())
  const nextBtn = useRef<HTMLButtonElement>(null)

  const update = (fn: (s: SpellState) => SpellState) => {
    ref.current = fn(ref.current)
    setState(ref.current)
  }
  const updateFlow = (fn: (f: Flow) => Flow) => {
    flowRef.current = fn(flowRef.current)
    setFlow(flowRef.current)
  }
  const updateRetry = (fn: (r: RetryView) => RetryView) => updateFlow((f) => (f.retry ? { ...f, retry: fn(f.retry) } : f))

  /** The wording and the plant of the answer panel, from the run of right answers (the same rules as the deck practice). */
  const recordOutcome = (result: SpellResult, retry: number) => {
    sound.play(result.correct ? 'correct' : 'wrong')
    updateFlow((f) => {
      const streak = result.correct ? f.streak + 1 : 0
      const answers = f.answers + 1
      const pool = pickPool({ result: result.correct ? 'correct' : 'wrong', retry, streak, maxAttempts: MAX_ATTEMPTS })
      return { ...f, streak, answers, feedback: { message: t(feedbackKey(pool, answers - 1)), stage: plantStage(result.correct, streak) } }
    })
  }

  const doFinish = async () => {
    const { state: next, call } = beginFinish(ref.current)
    if (!call) return
    update(() => next)
    setFinishError(false)
    try {
      const summary = await finishSpelling(session.id)
      update((s) => finishSucceeded(s, summary))
      sound.play('done')
      for (const key of [queryKeys.vocab.gamification, queryKeys.vocab.progress, queryKeys.vocab.spellWeak, queryKeys.vocab.spellStats, queryKeys.vocab.spellMistakes, ['vocab', 'spells']]) {
        void qc.invalidateQueries({ queryKey: key })
      }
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
      const result = await answerSpelling(session.id, { ...request, assisted: !!ref.current.assisted[request.position] })
      update((s) => answerAccepted(s, result))
      recordOutcome(result, 0)
      void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
    } catch (error) {
      const failure = spellFailure(error)
      if (failure.kind === 'expired') update(markExpired)
      else if (failure.kind === 'hearts_exhausted') {
        update(markHeartsExhausted)
        void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
      } else if (failure.kind === 'finished') void doFinish()
      else update(answerFailed)
    } finally {
      sending.current = false
    }
  }

  const sendRetry = async (request: SpellAnswerRequest) => {
    if (sending.current) return
    sending.current = true
    const view = flowRef.current.retry
    updateRetry((r) => ({ ...r, pending: true, failed: false, request }))
    try {
      const result = await answerSpelling(session.id, { ...request, assisted: !!view?.assisted, retry: true })
      updateRetry((r) => ({ ...r, result, pending: false }))
      recordOutcome(result, view?.retry ?? 1)
    } catch (error) {
      if (spellFailure(error).kind === 'expired') update(markExpired)
      else updateRetry((r) => ({ ...r, pending: false, failed: true }))
    } finally {
      sending.current = false
    }
  }

  const onSubmit = (answer: string) => {
    sound.prime()
    if (answer.trim() === '') skippedRef.current.add((flowRef.current.retry?.position ?? currentItem(ref.current)?.position) as number)
    else skippedRef.current.delete((flowRef.current.retry?.position ?? currentItem(ref.current)?.position) as number)
    const view = flowRef.current.retry
    if (view) {
      if (view.result || view.pending) return
      void sendRetry({ position: view.position, answer: answer.trim().slice(0, 120), plays: Math.min(50, view.plays), response_ms: Math.max(0, Math.min(3_600_000, Math.round(Date.now() - view.shownAt))) })
      return
    }
    const { state: next, request } = submitSpellAnswer(ref.current, answer, Date.now())
    if (!request) return
    update(() => next)
    void send(request)
  }
  const onRetry = () => {
    const view = flowRef.current.retry
    if (view) {
      if (view.request) void sendRetry(view.request)
      return
    }
    const { state: next, request } = retryRequest(ref.current)
    if (!request) return
    update(() => next)
    void send(request)
  }

  /** Continue: the item leaves the round or is queued to come back, then the next one is a due repeat, the next scored item, or the end. */
  const onNext = () => {
    sound.prime()
    const f = flowRef.current
    const s = ref.current
    const view = f.retry
    const shown = view ? view.position : currentItem(s)?.position
    const right = view ? view.result?.correct : currentResult(s)?.correct
    if (shown === undefined || right === undefined) return
    const attempt = view?.retry ?? 0
    const mainLeft = !isLastItem(s)
    let queue = tick(f.queue)
    const left = [...f.left]
    if (right || attempt >= MAX_ATTEMPTS - 1 || skippedRef.current.has(shown)) left.push(shown)
    else queue = requeue(queue, shown, attempt)
    const due = nextDue(queue, mainLeft)
    if (due) {
      queue = queue.filter((e) => e !== due)
      updateFlow((x) => ({ ...x, queue, left, retry: { position: due.position, retry: due.retry, result: null, pending: false, failed: false, plays: 0, assisted: false, shownAt: Date.now(), request: null } }))
    } else if (mainLeft) {
      updateFlow((x) => ({ ...x, queue, left, retry: null }))
      update((st) => nextItem(st, Date.now()))
    } else {
      updateFlow((x) => ({ ...x, queue, left, retry: null }))
      void doFinish()
    }
  }

  const playAgain = async () => {
    setAgain('sending')
    loader.play()
    try {
      const next =
        session.category === 'WEAK_SPOTS'
          ? await startSpellMistakes({ accent: session.accent, item_count: session.item_count })
          : await startSpelling({ category: session.category, level: session.level, accent: session.accent, item_count: session.item_count })
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.gamification })
      void navigate(spellingPlayPath(next.id))
    } catch {
      loader.hide()
      setAgain('failed')
    }
  }

  // A session that is already submitted opens straight on its results (the call is idempotent and pays nothing twice).
  useEffect(() => {
    if (session.status === 'SUBMITTED') void doFinish()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const view = flow.retry
  const item = view ? (state.items.find((i) => i.position === view.position) ?? null) : currentItem(state)
  const result = view ? view.result : currentResult(state)
  const total = Math.max(1, state.items.length)
  usePracticeProgress(flow.left.length, total, Math.min(flow.left.length + 1, total), !state.summary && !state.expired)
  // Continue gets focus once the answer is checked (the Play button is not focused: no ring, no keyboard pops up).
  useEffect(() => {
    if (result) nextBtn.current?.focus()
  }, [result])

  if (state.expired) {
    return (
      <EmptyState
        hideIcon
        title={t('vocabulary.spelling.play.expired.title')}
        description={t('vocabulary.spelling.play.expired.text')}
        action={<Button to={backPathOf(session.category)}>{t('spellingPractice.backToGame')}</Button>}
      />
    )
  }
  if (state.summary) return <SpellingResult summary={state.summary} again={again} onAgain={() => void playAgain()} />
  if (!item) return null

  // The last screen: nothing scored is left, nothing is waiting and this answer does not queue a repeat.
  const comesBack = !!result && !result.correct && (view?.retry ?? 0) < MAX_ATTEMPTS - 1 && !skippedRef.current.has(item.position)
  const last = isLastItem(state) && flow.queue.length === 0 && !comesBack
  return (
    <ItemView
      key={`${item.position}-${view?.retry ?? 0}`}
      item={item}
      result={result}
      canAnswer={view ? !view.result && !view.pending : canAnswer(state)}
      pending={view ? view.pending : !!state.pending && !state.pending.failed}
      plays={view ? view.plays : playsOf(state)}
      canPlay={view ? !view.result : canPlay(state)}
      assisted={view ? view.assisted : isAssisted(state)}
      source={source}
      accent={session.accent}
      rate={settings.speech_rate}
      nextRef={nextBtn}
      last={last}
      finishing={state.finish === 'sending'}
      heartsExhausted={state.heartsExhausted}
      saveFailed={view ? view.failed : !!state.pending?.failed}
      finishError={finishError}
      feedback={flow.feedback}
      adaptiveNote={session.adaptive ? t('vocabulary.spelling.adaptive.note', { count: session.adaptive.weak_items, total: state.items.length }) : null}
      onPlay={() => (view ? updateRetry((r) => ({ ...r, plays: r.plays + 1 })) : update(recordPlay))}
      onTranscript={() => (view ? updateRetry((r) => ({ ...r, assisted: true })) : update(markAssisted))}
      onSubmit={onSubmit}
      onRetry={onRetry}
      onNext={onNext}
    />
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
  nextRef: React.RefObject<HTMLButtonElement | null>
  last: boolean
  finishing: boolean
  heartsExhausted: boolean
  saveFailed: boolean
  finishError: boolean
  feedback: { message: string; stage: PlantStage } | null
  adaptiveNote: string | null
  onPlay: () => void
  onTranscript: () => void
  onSubmit: (answer: string) => void
  onRetry: () => void
  onNext: () => void
}

function ItemView(p: ItemViewProps) {
  const { t } = useT()
  const { item, result } = p
  const [value, setValue] = useState('')
  const [slow, setSlow] = useState(false)
  const input = inputPropsFor(item.input_hint, item.category)
  const audio = useSpellAudio(p.source, p.accent, p.rate)
  const play = () => {
    p.onPlay()
    audio.play(item, slow)
  }
  // Each new item is read out at once, once the page has had a click or key press (browsers refuse speech before). The short
  // delay, cancelled on cleanup, keeps a double mount (Strict Mode) from reading it twice.
  const interacted = typeof navigator !== 'undefined' && navigator.userActivation?.hasBeenActive === true
  useEffect(() => {
    if (!interacted || !audio.supported || !p.canPlay || result) return
    const timer = window.setTimeout(() => {
      p.onPlay()
      audio.play(item, false)
    }, 250)
    return () => window.clearTimeout(timer)
    // Only a new item (this view is keyed by it) starts by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Skipping sends an empty answer: the item counts as wrong and joins the learner's mistakes.
  const skip = () => {
    if (!p.canAnswer) return
    audio.stop()
    p.onSubmit('')
  }
  const skipped = !!result && !result.correct && value.trim() === ''
  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    if (p.canAnswer && value.trim()) {
      audio.stop()
      p.onSubmit(value)
    }
  }
  const audioText = audio.state === 'playing' ? t('vocabulary.spelling.audio.playing') : audio.state === 'error' ? t('vocabulary.spelling.audio.error') : ''
  const tags = result && !result.correct ? result.error_tags.map((tag) => tagText(t, tag)).filter((x): x is string => !!x) : []

  return (
    <section className="fc-play fc-play--bar" aria-label={t('spellingPractice.title')}>
      <div className="fc-q sp-q">
        <h2 className="fc-q__title">{t('spellingPractice.listen')}</h2>
        {p.adaptiveNote && <p className="vr-note">{p.adaptiveNote}</p>}
        {!audio.supported && (
          <Alert tone="warning" title={t('vocabulary.spelling.audio.unsupportedTitle')}>
            <p>{t('vocabulary.spelling.audio.unsupportedText')}</p>
          </Alert>
        )}
        <button
          type="button"
          className={`sp-play${audio.state === 'playing' ? ' is-playing' : ''}`}
          disabled={!audio.supported || !p.canPlay}
          aria-label={p.plays === 0 ? t('vocabulary.spelling.audio.play') : t('vocabulary.spelling.audio.replay')}
          onClick={play}
        >
          {p.plays === 0 ? <Play size={48} aria-hidden="true" /> : <RotateCcw size={44} aria-hidden="true" />}
        </button>
        <div className="sp-tools">
          <button type="button" className="sp-chip" aria-pressed={slow} onClick={() => setSlow((s) => !s)}>
            <Turtle size={16} aria-hidden="true" /> {t('vocabulary.spelling.audio.slow')}
          </button>
          {!result && !p.assisted && (
            <button type="button" className="sp-chip" onClick={p.onTranscript}>
              <Eye size={16} aria-hidden="true" /> {t('vocabulary.spelling.transcript.show')}
            </button>
          )}
          <span className="sp-plays">
            <Volume2 size={16} aria-hidden="true" />{' '}
            {item.max_plays === null ? t('vocabulary.spelling.audio.plays', { n: p.plays }) : t('vocabulary.spelling.audio.playsOf', { n: p.plays, max: item.max_plays })}
            <span role="status" aria-live="polite">{audioText && ` · ${audioText}`}</span>
          </span>
        </div>
        {p.assisted && (
          <p className="sp-transcript" aria-live="polite">
            {t('vocabulary.spelling.transcript.shown')} <strong lang="en">{transcriptOf(item.utterances)}</strong>
            <small>{t('vocabulary.spelling.transcript.assisted')}</small>
          </p>
        )}
        <form className="sp-form" onSubmit={submit} noValidate>
          <input
            className={`fc-input sp-input${result ? (result.correct ? ' is-ok' : ' is-bad') : ''}`}
            aria-label={item.label}
            aria-describedby="sp-hint"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            readOnly={!p.canAnswer}
            inputMode={input.inputMode}
            autoCapitalize={input.autoCapitalize}
            data-upper={input.upper || undefined}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            maxLength={120}
          />
          <p id="sp-hint" className="sp-hint">{t(inputHintKey(item.input_hint, item.category))}</p>
        </form>
        {p.heartsExhausted && (
          <Alert tone="error">
            <p>{t('vocabulary.spelling.play.heartsExhausted')}</p>
          </Alert>
        )}
        {p.saveFailed && (
          <Alert tone="error">
            <p>{t('vocabulary.spelling.play.saveFailed')}</p>
            <Button size="sm" onClick={p.onRetry}>{t('vocabulary.spelling.play.retry')}</Button>
          </Alert>
        )}
        {p.finishError && (
          <Alert tone="error">
            <p>{t('vocabulary.spelling.results.loadFailed')}</p>
          </Alert>
        )}
      </div>

      <div className={`fc-bar${result ? ` fc-bar--result is-${result.correct ? 'ok' : 'bad'}` : ''}`}>
        <div className="fc-bar__inner">
          {result ? (
            <>
              <div className="fc-bar__result">
                <PlantBadge stage={p.feedback?.stage ?? (result.correct ? 1 : 'wilted')} />
                <div className="fc-bar__body sp-feedback">
                  <p className="fc-bar__message" role="status" aria-live="polite">
                    {p.feedback?.message ?? (result.correct ? t('vocabulary.spelling.play.correct') : t('vocabulary.spelling.play.incorrect'))}
                  </p>
                  <p className="fc-bar__answer">
                    {t('vocabulary.spelling.play.answerIs')} <strong className="spell-value">{result.expected}</strong>
                  </p>
                  {!result.correct && !skipped && <DiffView diff={result.diff} />}
                  {tags.map((text, i) => (
                    <p key={i} className="fc-bar__answer">{text}</p>
                  ))}
                  {!result.correct && tags.length === 0 && result.explanation && <p className="fc-bar__answer">{explanationText(t, result.diff, value)}</p>}
                  {p.assisted && <p className="fc-bar__answer">{t('vocabulary.spelling.transcript.assistedResult')}</p>}
                </div>
              </div>
              <Button ref={p.nextRef} size="lg" className="fc-bar__btn" loading={p.finishing} onClick={p.onNext}>
                {p.last ? t('vocabulary.spelling.play.finish') : t('flashcards.continue')}
              </Button>
            </>
          ) : (
            <>
              <Button size="lg" variant="secondary" className="fc-bar__btn" disabled={!p.canAnswer || p.pending} onClick={skip}>
                {t('spellingPractice.skip')}
              </Button>
              <Button size="lg" className="fc-bar__btn" loading={p.pending} disabled={!value.trim() || !p.canAnswer} onClick={() => submit()}>
                {t('vocabulary.spelling.play.check')}
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  )
}

/** The note for a wrong answer that has no error tag. Built here: the server's `explanation` is English only. */
function explanationText(t: ReturnType<typeof useT>['t'], diff: SpellResult['diff'], given: string): string {
  if (given.trim() === '' || (diff.length > 0 && diff.every((op) => op.op === 'del'))) return t('vocabulary.spelling.explain.noAnswer')
  const first = diff.find((op) => op.op !== 'match')
  if (!first) return t('vocabulary.spelling.explain.mismatch')
  const params = { position: first.pos + 1, expected: first.expected ?? '', actual: first.actual ?? '' }
  const key = first.op === 'del' ? 'missing' : first.op === 'ins' ? 'extra' : 'wrong'
  return t(`vocabulary.spelling.explain.${key}`, params)
}

function tagText(t: ReturnType<typeof useT>['t'], tag: SpellResult['error_tags'][number]): string | null {
  if (!isKnownTag(tag.tag)) return null
  return t(`vocabulary.spelling.tag.${tag.tag}` as MessageKey, { expected: tag.expected ?? '', actual: tag.actual ?? '', letter: tag.letter ?? '', chars: tag.chars ?? '' })
}
