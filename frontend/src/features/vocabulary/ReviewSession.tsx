import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Volume2 } from 'lucide-react'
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
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { TextField } from '../../components/ui/fields'
import { useToast } from '../../components/ui'
import { useT } from '../../i18n/i18nContext'
import { useGamification, useVocabMutation } from './hooks'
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
import './vocabulary.css'

export type AnswerStyle = 'flip' | 'type'

const SHORTCUT_KEYS: Record<string, ReviewRating> = { '1': 'AGAIN', '2': 'HARD', '3': 'GOOD', '4': 'EASY' }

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
  const flushing = useRef(false)
  const again = useRef(false)
  const interacted = useRef(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const firstRun = useRef(true)

  // XP earned today; the query is refetched when the session saves its answers (it lives under the vocab key).
  const gamification = useGamification()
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
        const outcome = await flushOutbox(outbox, async (events) => {
          const res = await postReviews(events)
          setCounts(res.meta.counts)
          return res.data
        })
        if (outcome.accepted.length > 0) {
          setResults((r) => [...r, ...outcome.accepted])
          void qc.invalidateQueries({ queryKey: queryKeys.vocab.all })
          void qc.invalidateQueries({ queryKey: queryKeys.account.overview })
        }
        setWaiting(outcome.remaining)
        setSyncFailed(outcome.failed)
      } while (again.current)
    } finally {
      flushing.current = false
      setSyncing(false)
    }
  }, [outbox, qc])

  // Unsent answers of an earlier visit are replayed first (same ids), and again when the connection returns.
  useEffect(() => {
    if (outbox.all().length > 0) void flush()
    const online = () => void flush()
    window.addEventListener('online', online)
    return () => window.removeEventListener('online', online)
  }, [outbox, flush])

  const rateWith = useCallback(
    (rating: ReviewRating) => {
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
    return (
      <Card as="section" padding="lg" className="vocab-review__summary" aria-labelledby="vocab-sum-h">
        <h2 id="vocab-sum-h" tabIndex={-1} ref={(el) => el?.focus()}>
          {t('vocabulary.review.summary.title')}
        </h2>
        {sum.reviewed === 0 && <p>{t('vocabulary.review.summary.none')}</p>}
        <dl className="vocab-report__summary">
          <div>
            <dt>{t('vocabulary.review.summary.reviewed')}</dt>
            <dd>{formatNumber(sum.reviewed)}</dd>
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
        <ul className="vocab-review__tally" aria-label={t('vocabulary.review.summary.breakdown')}>
          {REVIEW_RATINGS.map((r) => (
            <li key={r}>
              {t(`vocabulary.review.rating.${r}`)}: {formatNumber(sum.ratings[r])}
            </li>
          ))}
        </ul>
        {goalMet && <p role="status">{t('vocabulary.review.summary.goalMet')}</p>}
        {xp && <p className="vocab-card__note">{t('vocabulary.xp.reviewToday', { xp: formatNumber(xp.today.xp), level: formatNumber(xp.level) })}</p>}
        <SyncNotice waiting={waiting} failed={syncFailed} syncing={syncing} onRetry={() => void flush()} />
        <div className="vocab-card__actions">
          {meta.has_more && (
            <Button onClick={onMore}>{t('vocabulary.review.summary.more')}</Button>
          )}
          <Button variant={meta.has_more ? 'secondary' : 'primary'} to="/dashboard/vocabulary/my-words">
            {t('vocabulary.review.summary.myWords')}
          </Button>
          <Button variant="secondary" to="/dashboard/vocabulary/progress">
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
        <div className="vocab-card__actions" role="group" aria-label={t('vocabulary.review.style.label')}>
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

      <Card className="vocab-review__card" padding="lg">
        <div className="vocab-card__head">
          {card.is_new && <Badge tone="info">{t('vocabulary.review.newBadge')}</Badge>}
          {card.leech && <Badge tone="warning">{t('vocabulary.review.leech.badge')}</Badge>}
          {item.retry > 0 && <Badge tone="neutral">{t('vocabulary.review.practiceAgain')}</Badge>}
        </div>

        <div
          ref={cardRef}
          tabIndex={-1}
          className={state.flipped ? 'vocab-review__face vocab-review__face--back' : 'vocab-review__face'}
          aria-label={t(state.flipped ? 'vocabulary.review.backLabel' : 'vocabulary.review.frontLabel')}
          role="group"
        >
          {typing && !state.flipped ? (
            <form onSubmit={onCheck} className="vocab-form">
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
              <div className="vocab-card__actions">
                <Button type="submit">{t('vocabulary.review.typeCheck')}</Button>
                <Button type="button" variant="ghost" onClick={() => check('')}>
                  {t('vocabulary.review.typeGiveUp')}
                </Button>
              </div>
            </form>
          ) : (
            <>
              <div className="vocab-card__head">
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
                    aria-label={t('vocabulary.review.pronounce', { word: card.term })}
                    onClick={() => speech.speak(card.term)}
                  >
                    <Volume2 size={18} aria-hidden="true" />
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
                <p className="vocab-review__typed">
                  <strong>{t(`vocabulary.review.typed.${state.typed.result}`, { term: card.term })}</strong>{' '}
                  {state.typed.input.trim() && t('vocabulary.review.typed.yours', { input: state.typed.input })}
                </p>
              )}
              {state.flipped && (
                <div className="vocab-review__answer">
                  <MeaningLines content={content} fallbackKey={card.word_available ? 'vocabulary.review.noMeaning' : 'vocabulary.review.unavailable'} />
                  {content.example && (
                    <p className="vocab-card__note">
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
          <Button size="lg" aria-keyshortcuts="Space" onClick={doFlip}>
            {t('vocabulary.review.showAnswer')}
          </Button>
        )}

        {state.flipped && (
          <div role="group" aria-label={t('vocabulary.review.ratingGroup')} className="vocab-review__ratings">
            {REVIEW_RATINGS.map((r, i) => (
              <Button
                key={r}
                variant={suggested === r ? 'primary' : 'secondary'}
                aria-keyshortcuts={String(i + 1)}
                onClick={() => rateWith(r)}
                className="vocab-review__rate"
              >
                <span>{t(`vocabulary.review.rating.${r}`)}</span>
                <span className="vocab-review__when">{daysText(previewDays(card.box, r))}</span>
                {suggested === r && <span className="vocab-review__suggested">{t('vocabulary.review.suggested')}</span>}
              </Button>
            ))}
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

      <p className="visually-hidden" role="status" aria-live="polite">
        {announce}
      </p>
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
