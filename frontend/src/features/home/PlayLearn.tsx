import { useRef, type ComponentType } from 'react'
import { Check } from 'lucide-react'
import { Section } from '../../components/layout/Section'
import { useInView, useSeenOnce } from '../../components/motion/useInView'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { cx } from '../../components/ui/cx'
import { useT } from '../../i18n/i18nContext'
import { useAuthHref } from '../auth/authDialogUrl'
import type { MessageKey } from '../../i18n/types'
import { useReducedMotion } from '../../theme/useReducedMotion'
import { LeaderboardArt } from './playArt/LeaderboardArt'
import { PlayFlashcardsArt } from './playArt/PlayFlashcardsArt'
import { SentenceBuilderArt } from './playArt/SentenceBuilderArt'
import { SpeedQuizArt } from './playArt/SpeedQuizArt'
import { SpellItArt } from './playArt/SpellItArt'
import { WordMatchArt } from './playArt/WordMatchArt'
import './play-learn.css'

const POINTS: MessageKey[] = [
  'home.play.flashcards.points.review',
  'home.play.flashcards.points.audio',
  'home.play.flashcards.points.decks',
]

type GameId = 'wordMatch' | 'spellIt' | 'sentenceBuilder' | 'speedQuiz'
/** `live`: shipped in VT-3 (Word Match = matching pairs, Spell It = type the word, Sentence Builder = fill the gap). */
const GAMES: Array<{ id: GameId; Art: ComponentType; live: boolean }> = [
  { id: 'wordMatch', Art: WordMatchArt, live: true },
  { id: 'spellIt', Art: SpellItArt, live: true },
  { id: 'sentenceBuilder', Art: SentenceBuilderArt, live: true },
  { id: 'speedQuiz', Art: SpeedQuizArt, live: false },
]

/**
 * Overview panel promoting the planned flashcards, mini games and leaderboard (Phase 2 drafts, not
 * built yet: "Coming soon", and the buttons go only to existing pages). The art loops run only while
 * the panel is in view (data-in-view) and never under reduced motion (no `play--animated`); the
 * leaderboard's one-time entrance waits for the panel's first view (data-seen). The cards have no
 * staggered entrance (only How it works has one). Each h3 carries a visually hidden "(coming soon)"
 * so heading navigation hears it too.
 */
export function PlayLearn() {
  const { t } = useT()
  const authHref = useAuthHref()
  const reduced = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref)
  const seen = useSeenOnce(inView)
  return (
    <Section id="play-learn" labelledBy="play-heading" className="play">
      <div
        ref={ref}
        className={cx('play__body', !reduced && 'play--animated')}
        data-in-view={inView ? 'true' : 'false'}
        data-seen={seen ? '' : undefined}>
        <div className="play__head">
          <h2 id="play-heading" tabIndex={-1} className="section__title play__title">
            {t('home.play.titleBefore')}
            <span className="section__hl">{t('home.play.titleHighlight')}</span>
            {t('home.play.titleAfter')}
          </h2>
          <Badge tone="accent" size="md" className="play__soon">
            {t('home.play.comingSoon')}
          </Badge>
          <p className="section__tagline">{t('home.play.sub')}</p>
        </div>

        <div className="play__bento">
          <div className="play-card play-card--flash">
            <div className="play-card__body">
              <div className="play-card__copy">
                <h3 className="play-card__title">
                  {t('home.play.flashcards.title')}{' '}
                  <span className="visually-hidden">{t('home.soonSr')}</span>
                </h3>
                <p className="play-card__text">{t('home.play.flashcards.text')}</p>
                <ul className="play-card__points">
                  {POINTS.map((key) => (
                    <li key={key}>
                      <Check size={18} aria-hidden="true" />
                      {t(key)}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="play-card__art">
                <PlayFlashcardsArt />
              </div>
            </div>
          </div>
          <div className="play-card play-card--board">
            <div className="play-card__body">
              <div className="play-card__copy">
                <h3 className="play-card__title">
                  {t('home.play.leaderboard.title')}{' '}
                  <span className="visually-hidden">{t('home.soonSr')}</span>
                </h3>
                <p className="play-card__text">{t('home.play.leaderboard.text')}</p>
              </div>
              <div className="play-card__art">
                <LeaderboardArt />
              </div>
            </div>
          </div>
        </div>

        <ul className="play__games">
          {GAMES.map(({ id, Art, live }, i) => (
            <li key={id} className={`play-game play-game--${i % 2 === 0 ? 'a' : 'b'}`}>
              <div className="play-game__art">
                <Art />
              </div>
              <h3 className="play-game__title">
                {t(`home.play.games.${id}.title` as const)}{' '}
                {live ? (
                  <Badge tone="success">{t('home.play.live')}</Badge>
                ) : (
                  <span className="visually-hidden">{t('home.soonSr')}</span>
                )}
              </h3>
              <p className="play-game__text">{t(`home.play.games.${id}.text` as const)}</p>
              <Badge className="play-game__skill">{t(`home.play.games.${id}.skill` as const)}</Badge>
            </li>
          ))}
        </ul>

        <div className="play__cta">
          <Button size="lg" to={authHref('register')} preventScrollReset>
            {t('home.play.cta.register')}
          </Button>
          <Button size="lg" variant="secondary" to="/packages">
            {t('home.play.cta.packages')}
          </Button>
        </div>
      </div>
    </Section>
  )
}
