import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Emoji } from '../../components/ui/Emoji'
import { useT } from '../../i18n/i18nContext'
import { useMyWords } from '../vocabulary/hooks'
import type { MessageKey } from '../../i18n/types'
import { Seo } from '../../seo'
import { useSpellMistakes } from './spelling/useSpellMistakes'
import { FlashcardArt, GameArt, RedoArt } from './PracticeArt'
import './practice.css'

type Hue = 'sky' | 'rose' | 'violet' | 'amber' | 'teal'

interface PracticeCard {
  id: string
  hue: Hue
  titleKey: MessageKey
  textKey: MessageKey
  /** Destination of the whole card; cards without one are informational for now. */
  to?: string
  art: ReactNode
}

interface PracticeGroup {
  id: string
  labelKey: MessageKey
  cards: PracticeCard[]
}

const ART_CLASS = 'practice-card__art'

const GROUPS: PracticeGroup[] = [
  {
    id: 'spelling',
    labelKey: 'practicePage.groups.spelling',
    cards: [
      {
        id: 'spelling',
        hue: 'sky',
        to: '/dashboard/practice/spelling',
        titleKey: 'practicePage.cards.spelling.title',
        textKey: 'practicePage.cards.spelling.text',
        art: <Emoji name="headphone" size={104} className={ART_CLASS} />,
      },
    ],
  },
  {
    id: 'pronunciation',
    labelKey: 'practicePage.groups.pronunciation',
    cards: [
      {
        id: 'pronunciation',
        hue: 'rose',
        titleKey: 'practicePage.cards.pronunciation.title',
        textKey: 'practicePage.cards.pronunciation.text',
        art: <Emoji name="microphone" size={104} className={ART_CLASS} />,
      },
    ],
  },
  {
    id: 'study',
    labelKey: 'practicePage.groups.study',
    cards: [
      {
        id: 'vocabulary',
        hue: 'violet',
        to: '/dashboard/practice/vocabulary',
        titleKey: 'practicePage.cards.vocabulary.title',
        textKey: 'practicePage.cards.vocabulary.text',
        art: <FlashcardArt className={ART_CLASS} />,
      },
      {
        id: 'mistakes',
        hue: 'amber',
        to: '/dashboard/practice/vocabulary/review',
        titleKey: 'practicePage.cards.mistakes.title',
        textKey: 'practicePage.cards.mistakes.text',
        art: <RedoArt className={ART_CLASS} />,
      },
      {
        id: 'games',
        hue: 'teal',
        to: '/dashboard/practice/games',
        titleKey: 'practicePage.cards.games.title',
        textKey: 'practicePage.cards.games.text',
        art: <GameArt className={ART_CLASS} />,
      },
    ],
  },
]

/** `/dashboard/practice`: the practice hub. The vocabulary and old-mistakes cards link on; the others are informational for now. */
export default function PracticePage() {
  const { t } = useT()
  /** Words and spelling answered wrong, shown as a red count on the old-mistakes card. Due words are not mistakes. */
  const spellMistakes = useSpellMistakes().data?.count ?? 0
  const mistakes = (useMyWords({ missed: true, per_page: 1 }).data?.counts.missed ?? 0) + spellMistakes
  return (
    <div className="practice-page">
      <Seo title={t('practicePage.seoTitle')} noindex canonicalPath={false} />
      <header className="practice-banner">
        <Emoji name="graduation-cap" size={150} className="practice-banner__art" />
        <h1 className="practice-banner__title">{t('practicePage.title')}</h1>
        <p className="practice-banner__lead">{t('practicePage.subtitle')}</p>
      </header>
      {GROUPS.map((group) => (
        <section key={group.id} className="practice-group" aria-labelledby={`practice-${group.id}-h`}>
          <h2 id={`practice-${group.id}-h`} className="practice-group__label">
            {t(group.labelKey)}
          </h2>
          <div className="practice-group__cards">
            {group.cards.map((card) => (
              <article key={card.id} className={card.to ? 'practice-card practice-card--link' : 'practice-card'} data-hue={card.hue}>
                <h3 className="practice-card__title">
                  {card.to ? (
                    <Link to={card.to} className="practice-card__link">
                      {t(card.titleKey)}
                    </Link>
                  ) : (
                    t(card.titleKey)
                  )}
                </h3>
                <p className="practice-card__text">{t(card.textKey)}</p>
                {card.id === 'mistakes' && mistakes > 0 && (
                  <span className="practice-card__badge" role="img" aria-label={t('practicePage.cards.mistakes.due', { count: mistakes })}>
                    {mistakes > 99 ? '99+' : mistakes}
                  </span>
                )}
                {card.art}
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
