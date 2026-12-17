import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Heart, Mic } from 'lucide-react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { isApiError, postDeckPracticeMiss, postPracticeResults, postWordsPracticeMiss, queryKeys, type DeckEntry, type VocabDeckDetail, type VocabSettings, type WordItem } from '../../../api'
import { useToast } from '../../../components/ui'
import { Button } from '../../../components/ui/Button'
import { useT } from '../../../i18n/i18nContext'
import type { Locale, MessageKey } from '../../../i18n/types'
import { AddToDeckMenu } from '../../vocabulary/AddToDeckMenu'
import { useVocabSettings } from '../../vocabulary/hooks'
import { newUlid } from '../../vocabulary/reviewOutbox'
import { useSpeech } from '../../vocabulary/useSpeech'
import { ipaText, userWordMeaning } from '../../vocabulary/vocabLogic'
import type { useFeedbackSound } from './feedbackSound'
import { FlashcardResult, type MissedWord } from './FlashcardResult'
import { AfterLoader } from '../loading/AfterLoader'
import { meaningTokens, planAnswer, type AnswerSetting } from './answerModes'
import { ArrangeAnswer } from './ArrangeAnswer'
import { ChoiceAnswer } from './ChoiceAnswer'
import { matchMeaning, type MeaningResult } from './meaningMatch'
import { feedbackKey, pickPool, plantStage } from './feedbackMessage'
import { HeartRestoreButton } from '../../plan/HeartRestoreButton'
import { useMyPlan } from '../../plan/usePlan'
import { PlantBadge } from './PlantBadge'
import { TermSpeaker } from './TermSpeaker'
import { usePracticeProgress } from './practiceActive'
import { useSpeakOnNewCard } from './useSpeakOnNewCard'
import { useWordToggle } from './useWordToggle'

const EXIT_PATH = '/dashboard/practice/vocabulary'

/** Words per round: enough to practise, short enough to finish. */
const ROUND_SIZE = 20
/** A wrong card comes back a few cards later; after this many wrong attempts it is skipped for the round. */
const REQUEUE_GAP = 3
const MAX_ATTEMPTS = 3

interface PracticeCard {
  ref: string
  term: string
  pos: string | null
  ipa: string | null
  /** Every meaning that counts as right (Vietnamese and English), and the one shown as the answer. */
  accepted: string[]
  shown: string
  word: WordItem | null
  /** The learner's saved copy of this word (null = not saved yet); a custom word is always theirs. */
  userWordId: string | null
}

interface QueueItem {
  card: PracticeCard
  retry: number
  /** Fixes this word's shuffles (and, in random mode, its answer mode) for the attempt. */
  seed: number
}

function toCard(entry: DeckEntry, locale: Locale, accent: VocabSettings['accent']): PracticeCard | null {
  const { word, user_word: uw } = entry
  const bank = uw ? uw.word : word
  const accepted = [uw?.meaning, bank?.meaning_vi, bank?.definition_en].filter((m): m is string => Boolean(m?.trim()))
  if (accepted.length === 0) return null
  if (uw) return { ref: uw.id, term: uw.term, pos: uw.pos, ipa: bank ? ipaText(bank, accent) : null, accepted, shown: userWordMeaning(uw, locale), word: bank, userWordId: uw.id }
  if (!word) return null
  const shown = (locale === 'vi' ? word.meaning_vi : word.definition_en) ?? accepted[0]
  return { ref: word.id, term: word.headword, pos: word.pos, ipa: ipaText(word, accent), accepted, shown, word, userWordId: word.user_word_id ?? null }
}

function pickRound(cards: PracticeCard[]): QueueItem[] {
  const pool = [...cards]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, ROUND_SIZE).map((card) => ({ card, retry: 0, seed: Math.floor(Math.random() * 2 ** 32) }))
}

/** What is practised: a deck, or the learner's own words (`id` null, no deck). */
export type PracticeSource = Pick<VocabDeckDetail, 'words'> & { id: string | null }

/** Set when one session or quiz of a stage is practised instead of a whole deck. */
export interface PracticeStep {
  /** Quiz rules: every word is asked once and wrong answers cost no hearts. */
  quiz: boolean
  /** Where the learner goes when the hearts run out. */
  exitPath: string
  /** Called once per round: words right on the first try, out of the words asked. */
  onFinish: (correct: number, total: number) => void
  /** The buttons of the result screen. */
  actions: (again: () => void) => ReactNode
}

interface DeckPracticeProps {
  deck: PracticeSource
  sound: ReturnType<typeof useFeedbackSound>
  answerSetting: AnswerSetting
  step?: PracticeStep
}

/** Practise the words of one deck by typing their meaning (case and accents ignored, near meanings accepted). */
export function DeckPractice({ deck, sound, answerSetting, step }: DeckPracticeProps) {
  const { locale } = useT()
  const { settings } = useVocabSettings()
  const [round, setRound] = useState(0)
  const cards = deck.words.map((e) => toCard(e, locale, settings.accent)).filter((c): c is PracticeCard => c !== null)
  // The first round has already been behind the loading screen; each further one gets it again.
  return (
    <AfterLoader key={round} skip={round === 0}>
      <DeckRound deckId={deck.id} cards={cards} settings={settings} sound={sound} answerSetting={answerSetting} step={step} onMore={() => setRound((r) => r + 1)} />
    </AfterLoader>
  )
}

interface DeckRoundProps extends Omit<DeckPracticeProps, 'deck'> {
  deckId: string | null
  cards: PracticeCard[]
  settings: VocabSettings
  onMore: () => void
}

function DeckRound({ deckId, cards, settings, sound, answerSetting, step, onMore }: DeckRoundProps) {
  const { t } = useT()
  const exitPath = step?.exitPath ?? EXIT_PATH
  const maxAttempts = step?.quiz ? 1 : MAX_ATTEMPTS
  const qc = useQueryClient()
  const toast = useToast()
  /** The daily hearts ran out: the round stops after the answer that spent the last one. */
  const [heartsOut, setHeartsOut] = useState(false)
  const hearts = useMyPlan(false).data?.hearts
  const speech = useSpeech(settings.accent, settings.speech_rate)
  const [initial] = useState<QueueItem[]>(() => pickRound(cards))
  const [queue, setQueue] = useState<QueueItem[]>(initial)
  const [total] = useState(queue.length)
  const [finished, setFinished] = useState(0)
  const [right, setRight] = useState(0)
  const [missed, setMissed] = useState<MissedWord[]>([])
  /** Right answers in a row (the plant grows with it) and answers given so far, this one included (rotates the wordings). */
  const [streak, setStreak] = useState(0)
  const [answers, setAnswers] = useState(0)
  const [typed, setTyped] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [placed, setPlaced] = useState<number[]>([])
  const [checked, setChecked] = useState<MeaningResult | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const doneSound = useRef(false)
  const item = queue[0] ?? null
  const card = item?.card ?? null
  const done = queue.length === 0
  /** How this word is asked now: the header setting, with the shuffles fixed by the attempt's seed. */
  const plan = useMemo(() => (card && item ? planAnswer(answerSetting, card.shown, cards.filter((c) => c.ref !== card.ref).map((c) => c.shown), item.seed) : null), [answerSetting, card, item, cards])
  const mode = plan?.mode ?? 'type'
  useSpeakOnNewCard(card ? `${card.ref}:${item?.retry}` : 'end', card?.term ?? null, settings.sound, speech)
  usePracticeProgress(finished, total, Math.min(finished + 1, total), !done)
  const words = useWordToggle()

  useEffect(() => {
    if (checked) nextRef.current?.focus()
    else inputRef.current?.focus()
  }, [card?.ref, item?.retry, checked])

  useEffect(() => {
    if (done && !doneSound.current) {
      doneSound.current = true
      sound.play('done')
    }
  }, [done, sound])

  /** At the end of the round the server learns which own words were missed (they need review) and which were right. */
  const reported = useRef(false)
  useEffect(() => {
    if (!done || reported.current) return
    reported.current = true
    step?.onFinish(right, total)
    const missedRefs = new Set(missed.map((m) => m.id))
    const results = initial.flatMap(({ card: c }) => {
      const id = c.userWordId ? { user_word_id: c.userWordId } : c.word ? { word_id: c.word.id } : null
      return id ? [{ client_event_id: newUlid(), ...id, correct: !missedRefs.has(c.ref) }] : []
    })
    if (results.length === 0) return
    // The same event ids on the second try, so a request that did arrive is never counted twice.
    postPracticeResults(results)
      .catch(() => postPracticeResults(results))
      .then(async () => {
        void qc.invalidateQueries({ queryKey: queryKeys.gamification.overview })
        void qc.invalidateQueries({ queryKey: queryKeys.gamification.level })
        await qc.invalidateQueries({ queryKey: queryKeys.vocab.all })
      })
      .catch(() => toast.error(t('deckPractice.resultsFailed')))
  }, [done, initial, missed, right, total, step, qc, t, toast])

  const submit = (e?: FormEvent, giveUp = false) => {
    e?.preventDefault()
    if (!card || checked) return
    const result = giveUp ? 'wrong' : answerResult()
    setChecked(result)
    setStreak((s) => (result === 'wrong' ? 0 : s + 1))
    setAnswers((n) => n + 1)
    sound.play(result === 'wrong' ? 'wrong' : 'correct')
    if (result === 'wrong' && !step?.quiz) void spendHeart()
  }

  /** Type: near meanings count; choose: the right option; arrange: exactly the words of the meaning in order. */
  const answerResult = (): MeaningResult => {
    if (!card || !plan) return 'wrong'
    if (mode === 'choose') return picked === card.shown ? 'correct' : 'wrong'
    if (mode === 'arrange') return placed.map((i) => plan.chips[i]).join(' ') === meaningTokens(card.shown).join(' ') ? 'correct' : 'wrong'
    return matchMeaning(typed, card.accepted)
  }
  const ready = mode === 'choose' ? picked !== null : mode === 'arrange' ? !!plan && placed.length === plan.chips.length : typed.trim() !== ''

  /** A wrong answer costs one shared daily heart; other failures (offline, ...) never block the learner. */
  const spendHeart = async () => {
    try {
      const hearts = deckId === null ? await postWordsPracticeMiss() : await postDeckPracticeMiss(deckId)
      if (hearts.remaining === 0) setHeartsOut(true)
    } catch (error) {
      if (isApiError(error) && error.status === 403 && error.reason === 'hearts_exhausted') setHeartsOut(true)
    }
    void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
  }

  const next = () => {
    if (!card || !item || !checked) return
    const wrong = checked === 'wrong'
    const rest = queue.slice(1)
    if (item.retry === 0) {
      if (wrong) setMissed((m) => [...m, { id: card.ref, term: card.term, pos: card.pos, ipa: card.ipa, meaning: card.shown, word: card.word, userWordId: words.savedId(card.ref, card.userWordId) }])
      else setRight((r) => r + 1)
    }
    if (wrong && item.retry < maxAttempts - 1) {
      rest.splice(Math.min(REQUEUE_GAP, rest.length), 0, { card, retry: item.retry + 1, seed: Math.floor(Math.random() * 2 ** 32) })
    } else {
      // Right on a retry, or wrong for the third time: the word leaves this round (a wrong one stays in the missed list).
      setFinished((f) => f + 1)
    }
    setQueue(rest)
    setTyped('')
    setPicked(null)
    setPlaced([])
    setChecked(null)
  }

  if (done) {
    return (
      <FlashcardResult
        reviewed={total}
        accuracy={total === 0 ? null : right / total}
        remembered={right}
        toReview={missed.length}
        missed={missed}
        onMore={onMore}
        actions={step?.actions(onMore)}
      />
    )
  }
  if (!card) return null

  const inWords = words.savedId(card.ref, card.userWordId) !== null
  const tone = checked ? (checked === 'wrong' ? 'bad' : 'ok') : ''
  const message = checked && item ? t(feedbackKey(pickPool({ result: checked, retry: item.retry, streak, maxAttempts }), answers - 1)) : ''

  return (
    <section className="fc-play fc-play--bar" aria-label={t('flashcards.title')}>
      <div className="fc-q">
        <div className="fc-card__word">
          <TermSpeaker word={card.term} onSpeak={speech.speak} />
          <p className="fc-card__term">{card.term}</p>
        </div>
        {(card.pos || card.ipa) && (
          <p className="fc-card__meta">
            {card.pos && <span className="fc-card__pos">{card.pos}</span>}
            {card.ipa && <span>{card.ipa}</span>}
          </p>
        )}
        <h2 className="fc-q__title">{t(`deckPractice.title.${mode}` as MessageKey)}</h2>
        {mode === 'type' && (
          <div className="fc-q__middle">
          <form className="fc-answer" onSubmit={submit}>
            <input
              ref={inputRef}
              className="fc-input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              aria-label={t('deckPractice.label', { term: card.term })}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              disabled={checked !== null}
            />
            <button type="button" className="fc-answer__mic" disabled aria-label={t('deckPractice.mic')} title={t('deckPractice.mic')}>
              <Mic size={20} aria-hidden="true" />
            </button>
          </form>
          </div>
        )}
        {mode === 'choose' && plan && <ChoiceAnswer options={plan.options} correct={card.shown} picked={picked} checked={checked !== null} onPick={setPicked} />}
        {mode === 'arrange' && plan && <ArrangeAnswer chips={plan.chips} placed={placed} result={checked ? (checked === 'wrong' ? 'bad' : 'ok') : null} onChange={setPlaced} />}
      </div>

      {heartsOut && (
        <p className="fc-note" role="alert">
          {t('flashcards.heartsOut')} <Link to={exitPath}>{t('flashcards.result.back')}</Link>
        </p>
      )}
      {heartsOut && hearts && <HeartRestoreButton balance={hearts} />}

      {/* Fixed bottom bar: a divider line, "I don't know" on the left and the main action on the right. */}
      <div className={`fc-bar${checked ? ` fc-bar--result is-${tone}` : ''}`}>
        <div className="fc-bar__inner">
          {checked ? (
            <>
              <div className="fc-bar__result">
                <PlantBadge stage={plantStage(checked !== 'wrong', streak)} />
                <div className="fc-bar__body">
                  <p className="fc-bar__message" role="status" aria-live="polite">
                    {message}
                  </p>
                  {checked === 'wrong' && mode !== 'choose' && <p className="fc-bar__answer">{t('deckPractice.answerIs', { answer: card.shown })}</p>}
                  <div className="fc-bar__options">
                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      disabled={!card.word}
                      loading={words.pending}
                      aria-pressed={inWords}
                      aria-label={t(inWords ? 'flashcards.inYourWords' : 'deckPractice.addToWords')}
                      title={t(inWords ? 'flashcards.inYourWords' : 'deckPractice.addToWords')}
                      onClick={() => card.word && words.toggle(card.ref, card.term, card.word, card.userWordId)}
                    >
                      <Heart size={22} fill={inWords ? 'currentColor' : 'none'} aria-hidden="true" />
                    </Button>
                    <AddToDeckMenu iconOnly wordRef={card.ref} term={card.term} />
                  </div>
                </div>
              </div>
              {heartsOut ? (
                <Button to={exitPath} size="lg" className="fc-bar__btn">
                  {t('flashcards.result.back')}
                </Button>
              ) : (
                <Button ref={nextRef} size="lg" className="fc-bar__btn" onClick={next}>
                  {t('flashcards.continue')}
                </Button>
              )}
            </>
          ) : (
            <>
              <Button size="lg" variant="secondary" className="fc-bar__btn" onClick={() => submit(undefined, true)}>
                {t('deckPractice.dontKnow')}
              </Button>
              <Button size="lg" className="fc-bar__btn" disabled={!ready} onClick={() => submit()}>
                {t('deckPractice.check')}
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
