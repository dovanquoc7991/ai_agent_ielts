import type { ReactNode } from 'react'
import { Heart } from 'lucide-react'
import type { WordItem } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'
import { AddToDeckMenu } from '../../vocabulary/AddToDeckMenu'
import { TrophyArt } from './TrophyArt'
import { useResultScreen } from './practiceActive'
import { useExitLoader } from '../loading/loaderContext'
import { useWordToggle } from './useWordToggle'

/** A word the learner missed: what to show, and what is needed to save it or add it to a deck. */
export interface MissedWord {
  /** The reference used by the deck menu; also identifies the word on this page. */
  id: string
  term: string
  pos: string | null
  ipa: string | null
  meaning: string
  /** The bank word (null for a word that is always the learner's own, which the heart cannot remove). */
  word: WordItem | null
  /** The learner's saved copy of the word, if any. */
  userWordId: string | null
}

export interface FlashcardResultProps {
  reviewed: number
  /** 0..1, or null when nothing was rated. */
  accuracy: number | null
  remembered: number
  toReview: number
  missed: MissedWord[]
  /** Answers still waiting to be saved (review practice only). */
  unsynced?: { retry: () => void }
  onMore: () => void
  /** Replaces the two buttons at the end (sessions and quizzes have their own ways on). */
  actions?: ReactNode
}

type Level = 'good' | 'mid' | 'bad'
/** Red below half, orange up to 80%, green from there. */
const levelOf = (ratio: number): Level => (ratio >= 0.8 ? 'good' : ratio >= 0.5 ? 'mid' : 'bad')

/** The page after the last card: a cheer, how it went and the words to look at again. */
export function FlashcardResult({ reviewed, accuracy, remembered, toReview, missed, unsynced, onMore, actions }: FlashcardResultProps) {
  const { t, formatNumber } = useT()
  useResultScreen()
  const exitLoader = useExitLoader()
  const toggle = useWordToggle()
  const say = reviewed > 0 && toReview === 0 ? 'perfect' : accuracy === null ? 'mid' : accuracy >= 0.8 ? 'high' : accuracy >= 0.5 ? 'mid' : 'low'
  const stats: { label: MessageKey; value: string; level: Level }[] = [
    { label: 'flashcards.result.accuracy', value: accuracy === null ? '–' : formatNumber(accuracy, { style: 'percent', maximumFractionDigits: 0 }), level: levelOf(accuracy ?? 0) },
    { label: 'flashcards.result.remembered', value: `${formatNumber(remembered)} / ${formatNumber(reviewed)}`, level: levelOf(reviewed === 0 ? 0 : remembered / reviewed) },
    { label: 'flashcards.result.toReview', value: `${formatNumber(toReview)} / ${formatNumber(reviewed)}`, level: levelOf(reviewed === 0 ? 1 : 1 - toReview / reviewed) },
  ]
  return (
    <section className="fc-result" aria-labelledby="fc-result-h">
      <TrophyArt />
      <h1 id="fc-result-h" tabIndex={-1} ref={(el) => el?.focus()} className="fc-result__title">
        {t(`flashcards.result.say.${say}` as MessageKey)}
      </h1>
      <p className="fc-result__sub">{t('flashcards.result.title', { count: reviewed })}</p>
      <dl className="fc-result__stats">
        {stats.map((s) => (
          <div key={s.label} className={`fc-result__stat is-${s.level}`}>
            <dd>{s.value}</dd>
            <dt>{t(s.label)}</dt>
          </div>
        ))}
      </dl>
      <div className="fc-result__missed">
        {missed.length > 0 ? (
          <>
            <h2>{t('flashcards.result.missed')}</h2>
            <p className="fc-result__count">{t('flashcards.result.missedCount', { count: missed.length })}</p>
            <ol className="fc-result__list">
              {missed.map((m, i) => {
                const saved = toggle.savedId(m.id, m.userWordId) !== null
                const label = t(saved ? 'flashcards.inYourWords' : 'deckPractice.addToWords')
                return (
                  <li key={m.id}>
                    <span className="fc-result__num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div className="fc-result__word">
                      <p>
                        <strong>{m.term}</strong>
                        {m.pos && <span className="fc-card__pos">{m.pos}</span>}
                        {m.ipa && <span>{m.ipa}</span>}
                      </p>
                      <p className="fc-result__meaning">{m.meaning}</p>
                    </div>
                    <div className="fc-result__acts">
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        disabled={!m.word}
                        loading={toggle.pending}
                        aria-pressed={saved}
                        aria-label={`${label}: ${m.term}`}
                        title={label}
                        onClick={() => m.word && toggle.toggle(m.id, m.term, m.word, m.userWordId)}
                      >
                        <Heart size={22} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
                      </Button>
                      <AddToDeckMenu iconOnly wordRef={m.id} term={m.term} />
                    </div>
                  </li>
                )
              })}
            </ol>
          </>
        ) : (
          reviewed > 0 && <p className="fc-result__none">{t('flashcards.result.noneMissed')}</p>
        )}
      </div>
      {unsynced && (
        <p className="fc-result__sync" role="status">
          {t('flashcards.result.unsynced')}{' '}
          <Button variant="ghost" size="sm" onClick={unsynced.retry}>
            {t('flashcards.result.retry')}
          </Button>
        </p>
      )}
      {actions ?? (
        <div className="fc-result__actions">
          <Button onClick={onMore}>{t('flashcards.result.more')}</Button>
          <Button variant="secondary" onClick={exitLoader} to="/dashboard/practice/vocabulary">
            {t('flashcards.result.back')}
          </Button>
        </div>
      )}
    </section>
  )
}
