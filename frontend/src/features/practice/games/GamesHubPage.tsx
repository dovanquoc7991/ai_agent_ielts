import { ChevronLeft, Play } from 'lucide-react'
import { Link } from 'react-router'
import type { GameStats, GameType } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import { QueryError } from '../../../pages/QueryError'
import { Seo } from '../../../seo'
import { scoreLevel } from '../spelling/spellingGames'
import { GameArt } from '../PracticeArt'
import { GameCardArt } from './GameCardArt'
import { GAME_HUE, gamePath, PRACTICE_GAMES } from './gameCatalog'
import { useGameStats } from './useGameStats'
import '../practice.css'
import '../vocabReview.css'
import '../spelling/spelling.css'
import './games.css'

/** `/dashboard/practice/games`: the games as a list, each opening its own overview. */
export default function GamesHubPage() {
  const { t } = useT()
  const stats = useGameStats()
  const byGame = new Map<GameType, GameStats>((stats.data ?? []).map((s) => [s.game, s]))
  // "Continue" goes to the game played most recently, else to the first one.
  const lastPlayed = [...byGame.values()].filter((s) => s.last_played_at).sort((a, b) => (b.last_played_at ?? '').localeCompare(a.last_played_at ?? ''))[0]
  const resume = lastPlayed?.game ?? PRACTICE_GAMES[0]
  const name = (g: GameType) => t(`vocabulary.games.type.${g}.name`)

  return (
    <div className="vr-page practice-page">
      <Seo title={t('gamesPractice.seoTitle')} noindex canonicalPath={false} />
      <Link to="/dashboard/practice" className="vr-back">
        <ChevronLeft size={18} aria-hidden="true" />
        {t('practicePage.title')}
      </Link>

      <header className="vr-banner sp-banner" data-hue="teal">
        <div className="vr-banner__text">
          <h1 className="vr-banner__title">{t('gamesPractice.title')}</h1>
          <p className="vr-banner__lead">{t('gamesPractice.subtitle')}</p>
          <Button to={gamePath(resume)} leftIcon={<Play size={16} aria-hidden="true" />}>
            {lastPlayed ? t('gamesPractice.continue', { game: name(resume) }) : t('gamesPractice.start')}
          </Button>
        </div>
        <GameArt className="vr-banner__art sp-banner__art" />
      </header>

      <section className="practice-group sp-hub" aria-labelledby="gp-games-h">
        <h2 id="gp-games-h" className="practice-group__label">{t('gamesPractice.listTitle')}</h2>
        {stats.isPending ? (
          <Skeleton height={320} />
        ) : stats.isError ? (
          <QueryError error={stats.error} onRetry={() => void stats.refetch()} retrying={stats.isFetching} />
        ) : (
          <div className="practice-group__cards">
            {PRACTICE_GAMES.map((game) => {
              const s = byGame.get(game)
              return (
                <article key={game} className="practice-card practice-card--link" data-hue={GAME_HUE[game]}>
                  <h3 className="practice-card__title">
                    <Link to={gamePath(game)} className="practice-card__link">{name(game)}</Link>
                  </h3>
                  <p className="practice-card__text">{t(`vocabulary.games.type.${game}.text`)}</p>
                  <p className="sp-card__last">
                    {s?.last_score_pct != null ? (
                      <>
                        {t('gamesPractice.lastTime')} <b className={`is-${scoreLevel(s.last_score_pct)}`}>{s.last_score_pct}%</b>
                        {' · '}{t('gamesPractice.sessions', { count: s.sessions })}
                      </>
                    ) : (
                      t('gamesPractice.notPlayed')
                    )}
                  </p>
                  <GameCardArt game={game} className="practice-card__art" />
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
