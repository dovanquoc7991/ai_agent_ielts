import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Check, Minus, RotateCcw, Star, Volume2, Zap } from 'lucide-react'
import {
  patchMyWordFlags,
  postReviews,
  queryKeys,
  REVIEW_RATINGS,
  type ReviewCard,
  type ReviewCounts,
  type ReviewEventResult,
  type ReviewQueue,
  type ReviewRating,
  type VocabSettings,
} from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Emoji } from '../../components/ui/Emoji'
import { TextField } from '../../components/ui/fields'
import { useToast } from '../../components/ui'
import { useT } from '../../i18n/i18nContext'
import { useGamification, useQuestNotifier, useVocabMutation } from './hooks'
import { flushOutbox, newUlid, ReviewOutbox, secureRandom } from './reviewOutbox'
import {
  checkTyped,
  clearLeechFlag,
  currentItem,
  dropCurrent,
  flip,
  isDone,
  nextDue,
  position,
  previewDays,
  rate,
  startSession,
  submitTyped,
  suggestedRating,
  summarize,
  type SessionClock,
  type SessionState,
} from './sessionMachine'
import { cardContent, localDate } from './vocabLogic'
import { useSpeech } from './useSpeech'
import { useSwipe } from './useSwipe'
import { Confetti, CountUp } from './VocabEffects'
import { shouldCelebrateReview } from './effectsLogic'
import './vocabulary.css'

export type AnswerStyle = 'flip' | 'type'

const SHORTCUT_KEYS: Record<string, ReviewRating> = { '1': 'AGAIN', '2': 'HARD', '3': 'GOOD', '4': 'EASY' }

const RATING_ICON = { AGAIN: RotateCcw, HARD: Minus, GOOD: Check, EASY: Zap } as const

const clock: SessionClock = { now: () => Date.now(), newId: () => newUlid(Date.now(), secureRandom) }

function browserStore() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** "in 1 day" / "in 4 days" from the documented interval list (an estimate; the saved answer shows the server's date). */
function useDaysText() {
  const { t } = useT()
  return (days: number) => (days === 1 ? t('vocabulary.review.next.inDay') : t('vocabulary.review.next.inDays', { count: days }))
}

export function ReviewSession({
  cards,
  meta,
  settings,
  onMore,
}: {
  cards: ReviewCard[]
  meta: ReviewQueue['meta']
  settings: VocabSettings
  /** Starts a new batch (the server has no session: the queue is read again). */
  onMore: () => void
}) {
  const { t, locale, formatDate, formatNumber } = useT()
  const toast = useToast()
  const qc = useQueryClient()
  const daysText = useDaysText()
  const outbox = useMemo(() => new ReviewOutbox(browserStore()), [])
  const [state, setState] = useState<SessionState>(() => startSession(cards, clock.now()))
  const [style, setStyle] = useState<AnswerStyle>('flip')
  const [typedInput, setTypedInput] = useState('')
  const [announce, setAnnounce] = useState('')
  const [results, setResults] = useState<ReviewEventResult[]>([])
  const [counts, setCounts] = useState<ReviewCounts>(meta.counts)
  const [waiting, setWaiting] = useState(() => outbox.all().length)
  const [syncFailed, setSyncFailed] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [heartsExhausted, setHeartsExhausted] = useState(false)
  const heartsExhaustedRef = useRef(false)
  const flushing = useRef(false)
  const again = useRef(false)
  const interacted = useRef(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const firstRun = useRef(true)

  // XP earned today; the query is refetched when the session saves its answers (it lives under the vocab key).
  const gamification = useGamification()
  const quests = useQuestNotifier()
  const speech = useSpeech(meta.accent, settings.speech_rate)
  const item = currentItem(state)
  const card = item?.card ?? null
  const done = isDone(state)

  const flush = useCallback(async () => {
    if (flushing.current) {
      again.current = true
      return
    }
    flushing.current = true
    setSyncing(true)
    try {
      do {
        again.current = false
        const questsDone = quests.watch()
        const outcome = await flushOutbox(outbox, async (events) => {
          const res = await postReviews(events)
          setCounts(res.meta.counts)
          return res.data
        })
        if (outcome.accepted.length > 0) {
          setResults((r) => [...r, ...outcome.accepted])
          void qc.invalidateQueries({ queryKey: queryKeys.vocab.all })
          void qc.invalidateQueries({ queryKey: queryKeys.account.overview })
          void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
          void questsDone()
        }
        if (outcome.heartsExhausted) {
          heartsExhaustedRef.current = true
          setHeartsExhausted(true)
          void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
        }
        setWaiting(outcome.remaining)
        setSyncFailed(outcome.failed)
      } while (again.current && !heartsExhaustedRef.current)
    } finally {
      flushing.current = false
      setSyncing(false)
    }
  }, [outbox, qc, quests])

  // Unsent answers of an earlier visit are replayed first (same ids), and again when the connection returns.
  useEffect(() => {
    if (outbox.all().length > 0) void flush()
    const online = () => void flush()
    window.addEventListener('online', online)
    return () => window.removeEventListener('online', online)
  }, [outbox, flush])

  const rateWith = useCallback(
    (rating: ReviewRating) => {
      if (heartsExhaustedRef.current) return
      const before = currentItem(state)
      if (!before) return
      const out = rate(state, rating, clock)
      setState(out.state)
      setTypedInput('')
      const when = daysText(previewDays(before.card.box, rating))
      setAnnounce(
        before.retry > 0
          ? t('vocabulary.review.announce.practice', { rating: t(`vocabulary.review.rating.${rating}`) })
          : t('vocabulary.review.announce.rated', { rating: t(`vocabulary.review.rating.${rating}`), when }),
      )
      if (out.event) {
        outbox.add(out.event)
        setWaiting(outbox.all().length)
        void flush()
      }
    },
    [state, outbox, flush, daysText, t],
  )

  const swipe = useSwipe(rateWith, state.flipped && !isDone(state) && !heartsExhausted)

  const doFlip = useCallback(() => {
    setState((s) => flip(s))
    setAnnounce(t('vocabulary.review.announce.flipped'))
  }, [t])

  // Shortcuts: Space shows the answer, 1-4 rate. Never while typing, with modifiers, or on a focused button/link
  // (those keep their own keys), so screen reader and keyboard navigation keep working.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      interacted.current = true
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || done) return
      const el = e.target instanceof HTMLElement ? e.target : null
      const tag = el?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return
      if (e.key === ' ') {
        if (tag === 'BUTTON' || tag === 'A' || state.flipped || style !== 'flip') return
        e.preventDefault()
        doFlip()
        return
      }
      const rating = SHORTCUT_KEYS[e.key]
      if (rating && state.flipped) {
        e.preventDefault()
        rateWith(rating)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [done, state.flipped, style, doFlip, rateWith])

  // Focus follows the card: the new card (or the typing field), then the answer side once shown.
  const cardKey = card ? `${card.user_word_id}:${item?.retry}` : 'end'
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false
      return
    }
    if (!state.flipped && style === 'type' && inputRef.current) inputRef.current.focus()
    else cardRef.current?.focus()
  }, [cardKey, state.flipped, style])

  // Autoplay only when the learner turned sound on and has already interacted with the page.
  useEffect(() => {
    if (card && settings.sound && interacted.current && speech.supported && style === 'flip') speech.speak(card.term)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardKey])

  useEffect(() => {
    const mark = () => {
      interacted.current = true
    }
    window.addEventListener('pointerdown', mark)
    return () => window.removeEventListener('pointerdown', mark)
  }, [])

  const flagMutation = useVocabMutation((v: { id: string; body: { suspended?: boolean; leech?: false } }) => patchMyWordFlags(v.id, v.body))
  const suspend = () => {
    if (!card) return
    flagMutation.mutate(
      { id: card.user_word_id, body: { suspended: true } },
      {
        onSuccess: () => {
          setState((s) => dropCurrent(s, clock.now()))
          toast.success(t('vocabulary.review.leech.suspended'))
        },
        onError: () => toast.error(t('vocabulary.review.leech.failed')),
      },
    )
  }
  const clearLeech = () => {
    if (!card) return
    flagMutation.mutate(
      { id: card.user_word_id, body: { leech: false } },
      {
        onSuccess: () => {
          setState((s) => clearLeechFlag(s))
          toast.success(t('vocabulary.review.leech.cleared'))
        },
        onError: () => toast.error(t('vocabulary.review.leech.failed')),
      },
    )
  }

  const check = (input: string) => {
    if (!card) return
    const result = checkTyped(input, card.term)
    setState((s) => submitTyped(s, input))
    setAnnounce(t(`vocabulary.review.typed.${result}`, { term: card.term }))
  }
  const onCheck = (e: FormEvent) => {
    e.preventDefault()
    check(typedInput)
  }

  /* ---------- Summary ---------- */
  if (done) {
    const sum = summarize(state)
    const xp = gamification.data
    const due = nextDue(results)
    const goalMet = counts.goal > 0 && counts.new_today >= counts.goal
    const celebrate = shouldCelebrateReview({ reviewed: sum.reviewed, accuracy: sum.accuracy, goalMet })
    const rated = REVIEW_RATINGS.reduce((n, r) => n + sum.ratings[r], 0)
    return (
      <Card as="section" padding="lg" className="vocab-review__summary" aria-labelledby="vocab-sum-h" data-hue={celebrate ? 'amber' : 'violet'}>
        {celebrate && <Confetti />}
        <div className="vocab-summary__hero">
          <span className="vocab-summary__art" aria-hidden="true">
            <Emoji name={celebrate ? 'trophy' : 'sparkles'} size={64} />
          </span>
          <h2 id="vocab-sum-h" tabIndex={-1} ref={(el) => el?.focus()}>
            {t('vocabulary.review.summary.title')}
          </h2>
        </div>
        {sum.reviewed === 0 && <p>{t('vocabulary.review.summary.none')}</p>}
        <dl className="vocab-report__summary vocab-tiles">
          <div>
            <dt>{t('vocabulary.review.summary.reviewed')}</dt>
            <dd>
              <CountUp value={sum.reviewed} text={formatNumber} />
            </dd>
          </div>
          <div>
            <dt>{t('vocabulary.review.summary.accuracy')}</dt>
            <dd>{sum.accuracy === null ? t('vocabulary.progress.none') : formatNumber(sum.accuracy, { style: 'percent', maximumFractionDigits: 0 })}</dd>
          </div>
          <div>
            <dt>{t('vocabulary.review.summary.nextDue')}</dt>
            <dd>{due ? formatDate(localDate(due)) : waiting > 0 || syncing ? t('vocabulary.review.summary.nextDuePending') : t('vocabulary.progress.none')}</dd>
          </div>
        </dl>
        {rated > 0 && (
          <div className="vocab-summary__bar" aria-hidden="true">
            {REVIEW_RATINGS.map((r) => (
              <span key={r} className={`vocab-summary__seg vocab-summary__seg--${r}`} style={{ flexGrow: sum.ratings[r] }} />
            ))}
          </div>
        )}
        <ul className="vocab-review__tally" aria-label={t('vocabulary.review.summary.breakdown')}>
          {REVIEW_RATINGS.map((r) => (
            <li key={r} className={`vocab-review__tally-item vocab-review__tally-item--${r}`}>
              {t(`vocabulary.review.rating.${r}`)}: {formatNumber(sum.ratings[r])}
            </li>
          ))}
        </ul>
        {goalMet && (
          <p role="status" className="vocab-summary__goal">
            {t('vocabulary.review.summary.goalMet')}
          </p>
        )}
        {heartsExhausted && (
          <Alert tone="error">
            <p>{t('vocabulary.review.heartsExhausted')}</p>
          </Alert>
        )}
        {xp && <p className="vocab-card__note vocab-summary__xp">{t('vocabulary.xp.reviewToday', { xp: formatNumber(xp.today.xp), level: formatNumber(xp.level) })}</p>}
        <SyncNotice waiting={waiting} failed={syncFailed} syncing={syncing} onRetry={() => void flush()} />
        <div className="vocab-card__actions vocab-summary__actions">
          {meta.has_more && (
            <Button size="lg" variant="accent" disabled={heartsExhausted} onClick={onMore}>
              {t('vocabulary.review.summary.more')}
            </Button>
          )}
          <Button size="lg" variant={meta.has_more ? 'secondary' : 'accent'} to="/dashboard/vocabulary/my-words">
            {t('vocabulary.review.summary.myWords')}
          </Button>
          <Button size="lg" variant="secondary" to="/dashboard/vocabulary/progress">
            {t('vocabulary.review.summary.progress')}
          </Button>
        </div>
      </Card>
    )
  }

  if (!card || !item) return null
  const content = cardContent(card, { showVi: meta.show_vi, locale })
  const ipa = card.ipa
  const pos = position(state)
  const suggested = state.typed ? suggestedRating(state.typed.result) : null
  const typing = style === 'type'
  const tone = card.leech || item.retry > 0 ? 'amber' : card.is_new ? 'sky' : 'violet'
  const cardsLeft = Math.max(0, pos.of - pos.n)

  return (
    <div className="vocab-review">
      <div className="vocab-review__bar">
        <progress
          className="vocab-review__progress"
          value={state.finished}
          max={Math.max(1, state.total)}
          aria-label={t('vocabulary.review.progressLabel')}
        />
        <p className="vocab-counts" aria-live="polite">
          {t('vocabulary.review.progress', { n: pos.n, m: pos.of })}
        </p>
        <div className="vocab-card__actions vocab-review__style" role="group" aria-label={t('vocabulary.review.style.label')}>
          {(['flip', 'type'] as const).map((s) => (
            <Button
              key={s}
              size="sm"
              variant={style === s ? 'primary' : 'secondary'}
              aria-pressed={style === s}
              disabled={state.flipped}
              onClick={() => setStyle(s)}
            >
              {t(`vocabulary.review.style.${s}`)}
            </Button>
          ))}
        </div>
      </div>

      <div className="vocab-stage" data-stack={Math.min(2, cardsLeft)}>
        <Card className="vocab-review__card" padding="md" data-hue={tone} data-flipped={state.flipped ? 'true' : undefined}>
          <div className="vocab-card__head vocab-review__badges">
            {card.is_new && <Badge tone="info">{t('vocabulary.review.newBadge')}</Badge>}
            {card.leech && <Badge tone="warning">{t('vocabulary.review.leech.badge')}</Badge>}
            {item.retry > 0 && <Badge tone="neutral">{t('vocabulary.review.practiceAgain')}</Badge>}
          </div>

          {/* Tap anywhere on the front to flip: a pointer shortcut only (Space and the Show answer button are the keyboard path). */}
          <div
            key={cardKey}
            ref={cardRef}
            tabIndex={-1}
            className={state.flipped ? 'vocab-review__face vocab-review__face--back' : 'vocab-review__face'}
            data-tappable={!state.flipped && !typing ? 'true' : undefined}
            aria-label={t(state.flipped ? 'vocabulary.review.backLabel' : 'vocabulary.review.frontLabel')}
            role="group"
            onClick={(e) => {
              if (state.flipped || typing || (e.target instanceof Element && e.target.closest('button, a, input'))) return
              doFlip()
            }}
            {...swipe}
          >
            {typing && !state.flipped ? (
              <form onSubmit={onCheck} className="vocab-form vocab-review__typeform">
                <p className="vocab-review__prompt">{t('vocabulary.review.typePrompt')}</p>
                <MeaningLines content={content} fallbackKey="vocabulary.review.noMeaning" />
                <TextField
                  ref={inputRef}
                  label={t('vocabulary.review.typeLabel')}
                  value={typedInput}
                  onChange={(e) => setTypedInput(e.target.value)}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  lang="en"
                />
                <div className="vocab-card__actions vocab-dock">
                  <Button type="submit" size="lg" variant="accent">
                    {t('vocabulary.review.typeCheck')}
                  </Button>
                  <Button type="button" size="lg" variant="ghost" onClick={() => check('')}>
                    {t('vocabulary.review.typeGiveUp')}
                  </Button>
                </div>
              </form>
            ) : (
              <>
                <div className="vocab-card__head vocab-review__headrow">
                  <h2 className="vocab-review__term" lang="en">
                    {card.term}
                  </h2>
                  {card.pos && <Badge tone="accent">{card.pos}</Badge>}
                  {ipa && (
                    <span className="vocab-card__ipa" aria-label={t('vocabulary.word.ipa')}>
                      {ipa}
                    </span>
                  )}
                  {speech.supported && (
                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      className="vocab-speak"
                      aria-label={t('vocabulary.review.pronounce', { word: card.term })}
                      onClick={() => speech.speak(card.term)}
                    >
                      <Volume2 size={20} aria-hidden="true" />
                    </Button>
                  )}
                </div>
                {!speech.supported && <p className="vocab-card__note">{t('vocabulary.review.speechUnavailable')}</p>}
                {speech.state === 'error' && speech.supported && (
                  <p className="vocab-card__note" role="status">
                    {t('vocabulary.review.speechFailed')}
                  </p>
                )}
                {state.typed && (
                  <p className="vocab-review__typed" data-result={state.typed.result}>
                    <strong>{t(`vocabulary.review.typed.${state.typed.result}`, { term: card.term })}</strong>{' '}
                    {state.typed.input.trim() && t('vocabulary.review.typed.yours', { input: state.typed.input })}
                  </p>
                )}
                {state.flipped && (
                  <div className="vocab-review__answer">
                    <MeaningLines content={content} fallbackKey={card.word_available ? 'vocabulary.review.noMeaning' : 'vocabulary.review.unavailable'} />
                    {content.example && (
                      <p className="vocab-card__note vocab-review__quote">
                        <strong>{t('vocabulary.myWords.row.example')}: </strong>
                        <span lang="en">{content.example.en}</span>
                        {content.example.vi && (
                          <>
                            <br />
                            <span lang="vi">{content.example.vi}</span>
                          </>
                        )}
                      </p>
                    )}
                    {content.note && (
                      <p className="vocab-card__note">
                        <strong>{t('vocabulary.myWords.row.note')}: </strong>
                        {content.note}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {!state.flipped && !typing && (
            <div className="vocab-dock">
              <Button size="lg" variant="accent" fullWidth className="vocab-cta" aria-keyshortcuts="Space" onClick={doFlip}>
                {t('vocabulary.review.showAnswer')}
                <kbd className="vocab-keycap" aria-hidden="true">
                  Space
                </kbd>
              </Button>
            </div>
          )}

          {state.flipped && (
            <div className="vocab-dock">
              <div role="group" aria-label={t('vocabulary.review.ratingGroup')} className="vocab-review__ratings">
                {REVIEW_RATINGS.map((r, i) => {
                  const Icon = RATING_ICON[r]
                  return (
                    <Button
                      key={r}
                      variant={suggested === r ? 'primary' : 'secondary'}
                      aria-keyshortcuts={String(i + 1)}
                      disabled={heartsExhausted}
                      onClick={() => rateWith(r)}
                      className={`vocab-review__rate vocab-rate vocab-rate--${r}`}
                      data-suggested={suggested === r ? 'true' : undefined}
                    >
                      <Icon className="vocab-rate__icon" size={22} aria-hidden="true" />
                      <span className="vocab-rate__label">{t(`vocabulary.review.rating.${r}`)}</span>
                      <span className="vocab-review__when">{daysText(previewDays(card.box, r))}</span>
                      {suggested === r && (
                        <span className="vocab-review__suggested">
                          <Star size={12} aria-hidden="true" /> {t('vocabulary.review.suggested')}
                        </span>
                      )}
                      <kbd className="vocab-keycap vocab-rate__key" aria-hidden="true">
                        {i + 1}
                      </kbd>
                    </Button>
                  )
                })}
              </div>
            </div>
          )}

          {card.leech && (
            <div className="vocab-review__leech">
              <p>{t('vocabulary.review.leech.text')}</p>
              <div className="vocab-card__actions">
                <Button variant="secondary" size="sm" loading={flagMutation.isPending} onClick={suspend}>
                  {t('vocabulary.review.leech.suspend')}
                </Button>
                <Button variant="ghost" size="sm" loading={flagMutation.isPending} onClick={clearLeech}>
                  {t('vocabulary.review.leech.clear')}
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>

      <p className="visually-hidden" role="status" aria-live="polite">
        {announce}
      </p>
      {heartsExhausted && (
        <Alert tone="error">
          <p>{t('vocabulary.review.heartsExhausted')}</p>
        </Alert>
      )}
      <SyncNotice waiting={waiting} failed={syncFailed} syncing={syncing} onRetry={() => void flush()} />
      <details className="vocab-review__help">
        <summary>{t('vocabulary.review.shortcuts.title')}</summary>
        <ul>
          <li>{t('vocabulary.review.shortcuts.flip')}</li>
          <li>{t('vocabulary.review.shortcuts.rate')}</li>
        </ul>
        <p className="vocab-card__note">{t('vocabulary.review.shortcuts.note')}</p>
      </details>
      <p className="vocab-card__note">
        <Link to="/dashboard/vocabulary/my-words">{t('vocabulary.review.summary.myWords')}</Link>
      </p>
    </div>
  )
}

function MeaningLines({ content, fallbackKey }: { content: ReturnType<typeof cardContent>; fallbackKey: 'vocabulary.review.noMeaning' | 'vocabulary.review.unavailable' }) {
  const { t } = useT()
  if (content.meanings.length === 0) return <p className="vocab-card__note">{t(fallbackKey)}</p>
  return (
    <>
      {content.meanings.map((m, i) => (
        <p key={i} lang={m.lang} className={i === 0 ? 'vocab-card__meaning' : 'vocab-card__meaning vocab-card__meaning--second'}>
          {m.text}
        </p>
      ))}
    </>
  )
}

/** Answers are saved as they are given; this only speaks up when some are still waiting (never blocks the session). */
function SyncNotice({ waiting, failed, syncing, onRetry }: { waiting: number; failed: boolean; syncing: boolean; onRetry: () => void }) {
  const { t } = useT()
  if (waiting === 0) return null
  return (
    <p className="vocab-card__note" role="status">
      {syncing && !failed ? t('vocabulary.review.sync.saving') : t('vocabulary.review.sync.waiting', { count: waiting })}{' '}
      {failed && !syncing && (
        <Button variant="link" size="sm" onClick={onRetry}>
          {t('vocabulary.review.sync.retry')}
        </Button>
      )}
    </p>
  )
}
