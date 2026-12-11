import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Link } from 'react-router'
import { Heart } from 'lucide-react'
import { REVIEW_RATINGS, type ReviewCard, type ReviewRating, type VocabSettings } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { useT } from '../../../i18n/i18nContext'
import { AddToDeckMenu } from '../../vocabulary/AddToDeckMenu'
import { newUlid, secureRandom } from '../../vocabulary/reviewOutbox'
import { currentItem, flip, isDone, position, rate, startSession, summarize, type SessionClock, type SessionState } from '../../vocabulary/sessionMachine'
import { useSpeech } from '../../vocabulary/useSpeech'
import { cardContent } from '../../vocabulary/vocabLogic'
import type { useFeedbackSound } from './feedbackSound'
import { FlashcardResult, type MissedWord } from './FlashcardResult'
import { TermSpeaker } from './TermSpeaker'
import { usePracticeProgress } from './practiceActive'
import { useSpeakOnNewCard } from './useSpeakOnNewCard'
import { useReviewSync } from './useReviewSync'

const clock: SessionClock = { now: () => Date.now(), newId: () => newUlid(Date.now(), secureRandom) }
const SHORTCUT_KEYS: Record<string, ReviewRating> = { '1': 'AGAIN', '2': 'HARD', '3': 'GOOD', '4': 'EASY' }
const PRIMARY: ReviewRating = 'GOOD'

interface Props {
  cards: ReviewCard[]
  accent: VocabSettings['accent']
  settings: VocabSettings
  sound: ReturnType<typeof useFeedbackSound>
  /** Starts a new batch (the server has no session: the queue is read again). */
  onMore: () => void
}

/** Flashcard player: flip the card, rate how well you knew it, hear a short jingle, then a results page at the end. */
export function FlashcardSession({ cards, accent, settings, sound, onMore }: Props) {
  const { t, locale } = useT()
  const sync = useReviewSync()
  const speech = useSpeech(accent, settings.speech_rate)
  const [state, setState] = useState<SessionState>(() => startSession(cards, clock.now()))
  /** The rating chosen on the current card, shown as right/wrong feedback until the learner continues. */
  const [feedback, setFeedback] = useState<ReviewRating | null>(null)
  const [missed, setMissed] = useState<MissedWord[]>([])
  const doneSound = useRef(false)
  const item = currentItem(state)
  const card = item?.card ?? null
  const done = isDone(state)
  const back = state.flipped
  usePracticeProgress(state.finished, state.total, position(state).n, !done)

  const doFlip = useCallback(() => setState((s) => flip(s)), [])

  const choose = useCallback(
    (rating: ReviewRating) => {
      if (!card || !state.flipped || feedback || sync.heartsExhausted) return
      setFeedback(rating)
      sound.play(rating === 'AGAIN' ? 'wrong' : 'correct')
    },
    [card, state.flipped, feedback, sync.heartsExhausted, sound],
  )

  const next = useCallback(() => {
    if (!card || !feedback) return
    const out = rate(state, feedback, clock)
    if (feedback === 'AGAIN') setMissed((m) => (m.some((x) => x.id === card.user_word_id) ? m : [...m, { id: card.user_word_id, term: card.term, pos: card.pos, ipa: card.ipa, meaning: cardContent(card, { showVi: settings.show_vi, locale }).meanings[0]?.text ?? '', word: null, userWordId: card.user_word_id }]))
    setState(out.state)
    setFeedback(null)
    if (out.event) sync.send(out.event)
  }, [card, feedback, state, sync, settings.show_vi, locale])

  // Shortcuts: Space / Enter flip or continue; 1-4 rate. Not while a button, link or field has focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || done) return
      const el = e.target instanceof HTMLElement ? e.target : null
      const tag = el?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A' || el?.isContentEditable) return
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        if (feedback) next()
        else if (!state.flipped) doFlip()
        return
      }
      const rating = SHORTCUT_KEYS[e.key]
      if (rating && state.flipped && !feedback) {
        e.preventDefault()
        choose(rating)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [done, feedback, state.flipped, next, doFlip, choose])

  useSpeakOnNewCard(card ? `${card.user_word_id}:${item?.retry}` : 'end', card?.term ?? null, settings.sound, speech)

  useEffect(() => {
    if (done && !doneSound.current) {
      doneSound.current = true
      sound.play('done')
    }
  }, [done, sound])

  if (done) {
    const sum = summarize(state)
    const remembered = sum.ratings.GOOD + sum.ratings.EASY
    return (
      <FlashcardResult
        reviewed={sum.reviewed}
        accuracy={sum.accuracy}
        remembered={remembered}
        toReview={sum.ratings.AGAIN}
        missed={missed}
        unsynced={sync.waiting > 0 || sync.failed ? { retry: () => void sync.retry() } : undefined}
        onMore={onMore}
      />
    )
  }

  if (!card) return null
  const content = cardContent(card, { showVi: settings.show_vi, locale })
  const tone = feedback ? (feedback === 'AGAIN' ? 'bad' : 'ok') : ''
  const onCardKey = (e: ReactKeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ' ') && !state.flipped && e.target === e.currentTarget) {
      e.preventDefault()
      doFlip()
    }
  }

  return (
    <section className="fc-play" aria-label={t('flashcards.title')}>
      <div
        className={`fc-card${back ? ' is-back' : ''}${tone ? ` is-${tone}` : ''}`}
        role="button"
        tabIndex={state.flipped ? -1 : 0}
        aria-label={state.flipped ? undefined : t('flashcards.flip')}
        onClick={() => !state.flipped && doFlip()}
        onKeyDown={onCardKey}
      >
        <div className="fc-card__inner">
          <div className="fc-card__face fc-card__front" aria-hidden={back}>
            <div className="fc-card__word" onClick={(e) => e.stopPropagation()}>
              <TermSpeaker word={card.term} onSpeak={speech.speak} />
              <p className="fc-card__term">{card.term}</p>
            </div>
            <p className="fc-card__hint">{t('flashcards.hint')}</p>
          </div>
          <div className="fc-card__face fc-card__back" aria-hidden={!back} onClick={(e) => e.stopPropagation()}>
            <p className="fc-card__meta">
              <strong>{card.term}</strong>
              {card.pos && <span className="fc-card__pos">{card.pos}</span>}
              {card.ipa && <span>{card.ipa}</span>}
            </p>
            {content.meanings.map((m) => (
              <p key={m.text} className="fc-card__meaning" lang={m.lang}>
                {m.text}
              </p>
            ))}
            {content.example && <p className="fc-card__example">{content.example.en}</p>}
            {back && (
              <div className="fc-card__actions">
                <Button variant="secondary" size="sm" aria-pressed="true" disabled leftIcon={<Heart size={16} fill="currentColor" aria-hidden="true" />}>
                  {t('flashcards.inYourWords')}
                </Button>
                <AddToDeckMenu wordRef={card.user_word_id} term={card.term} />
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="fc-feedback" role="status" aria-live="polite" data-tone={tone}>
        {feedback ? t(feedback === 'AGAIN' ? 'flashcards.wrong' : 'flashcards.correct') : ''}
      </p>

      <div className="fc-actions">
        {!back ? (
          <Button size="lg" className="fc-actions__main" onClick={doFlip}>
            {t('flashcards.show')}
          </Button>
        ) : feedback ? (
          <Button size="lg" className="fc-actions__main" onClick={next}>
            {t('flashcards.continue')}
          </Button>
        ) : (
          REVIEW_RATINGS.map((r) => (
            <Button key={r} size="lg" variant={r === PRIMARY ? 'primary' : 'secondary'} className={`fc-actions__rate fc-actions__rate--${r}`} onClick={() => choose(r)}>
              {t(`flashcards.rate.${r}`)}
            </Button>
          ))
        )}
      </div>
      {sync.heartsExhausted && (
        <p className="fc-note" role="alert">
          {t('flashcards.heartsOut')} <Link to="/dashboard/practice/vocabulary">{t('flashcards.result.back')}</Link>
        </p>
      )}
    </section>
  )
}
