import { ChevronLeft, Play } from 'lucide-react'
import { Link } from 'react-router'
import type { SpellGameStats, SpellSessionCategory } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Emoji } from '../../../components/ui/Emoji'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'
import { QueryError } from '../../../pages/QueryError'
import { Seo } from '../../../seo'
import { SPELL_THEME } from '../../vocabulary/spellLogic'
import { SpellingGameArt } from './SpellingGameArt'
import { gamePath, scoreLevel, SPELL_GAMES } from './spellingGames'
import { useSpellStats } from './useSpellStats'
import '../practice.css'
import '../vocabReview.css'
import './spelling.css'

/** `/dashboard/practice/spelling`: the spelling games as a list, each opening its own overview. */
export default function SpellingHubPage() {
  const { t } = useT()
  const stats = useSpellStats()
  const byGame = new Map<SpellSessionCategory, SpellGameStats>((stats.data ?? []).map((s) => [s.category, s]))
  // "Continue" goes to the game played most recently, else to the first one.
  const lastPlayed = [...byGame.values()].filter((s) => s.last_played_at).sort((a, b) => (b.last_played_at ?? '').localeCompare(a.last_played_at ?? ''))[0]
  const resume = lastPlayed?.category ?? SPELL_GAMES[0]
  const gameName = (c: SpellSessionCategory) => t(`vocabulary.spelling.category.${c}.name` as MessageKey)

  return (
    <div className="vr-page practice-page">
      <Seo title={t('spellingPractice.seoTitle')} noindex canonicalPath={false} />
      <Link to="/dashboard/practice" className="vr-back">
        <ChevronLeft size={18} aria-hidden="true" />
        {t('practicePage.title')}
      </Link>

      <header className="vr-banner sp-banner" data-hue="sky">
        <div className="vr-banner__text">
          <h1 className="vr-banner__title">{t('spellingPractice.title')}</h1>
          <p className="vr-banner__lead">{t('spellingPractice.subtitle')}</p>
          <Button to={gamePath(resume)} leftIcon={<Play size={16} aria-hidden="true" />}>
            {lastPlayed ? t('spellingPractice.continue', { game: gameName(resume) }) : t('spellingPractice.start')}
          </Button>
        </div>
        <Emoji name="headphone" size={150} className="vr-banner__art sp-banner__art" />
      </header>

      <section className="practice-group sp-hub" aria-labelledby="sp-games-h">
        <h2 id="sp-games-h" className="practice-group__label">{t('spellingPractice.listTitle')}</h2>
        {stats.isPending ? (
          <Skeleton height={320} />
        ) : stats.isError ? (
          <QueryError error={stats.error} onRetry={() => void stats.refetch()} retrying={stats.isFetching} />
        ) : (
          <div className="practice-group__cards">
            {SPELL_GAMES.map((category) => {
              const s = byGame.get(category)
              return (
                <article key={category} className="practice-card practice-card--link" data-hue={SPELL_THEME[category].hue}>
                  <h3 className="practice-card__title">
                    <Link to={gamePath(category)} className="practice-card__link">{gameName(category)}</Link>
                  </h3>
                  <p className="practice-card__text">{t(`vocabulary.spelling.category.${category}.text` as MessageKey)}</p>
                  <p className="sp-card__last">
                    {s?.last_score_pct != null ? (
                      <>
                        {t('spellingPractice.lastTime')} <b className={`is-${scoreLevel(s.last_score_pct)}`}>{s.last_score_pct}%</b>
                        {' · '}{t('spellingPractice.levelValue', { level: s.level ?? 1 })}{' · '}{t('spellingPractice.sessions', { count: s.sessions })}
                      </>
                    ) : (
                      t('spellingPractice.notPlayed')
                    )}
                  </p>
                  <SpellingGameArt category={category} className="practice-card__art" />
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
