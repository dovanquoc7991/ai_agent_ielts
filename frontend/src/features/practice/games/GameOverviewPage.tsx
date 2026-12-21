import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, Play } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { GAME_DIFFICULTIES, queryKeys, startGame, type GameDifficulty, type PracticeSourceKind, type GameType, type StartGameBody } from '../../../api'
import { useToast } from '../../../components/ui'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Select } from '../../../components/ui/fields'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import { Seo } from '../../../seo'
import { useGameHistory, useHeartsOut, useVocabDecks } from '../../vocabulary/hooks'
import { gameFailure } from '../../vocabulary/vocabLogic'
import { LevelHelp } from '../LevelHelp'
import { useLoader, useLoaderHold } from '../loading/loaderContext'
import { scoreLevel } from '../spelling/spellingGames'
import { GameCardArt } from './GameCardArt'
import { defaultRounds, GAME_HUE, gameFromSlug, GAMES_HUB, gamesPlayPath, roundChoices } from './gameCatalog'
import { useGameStats } from './useGameStats'
import { readDifficulty } from '../practicePrefs'
import '../practice.css'
import '../vocabReview.css'
import '../spelling/spelling.css'
import './games.css'
import { deckLabel } from '../roadmap/levels'

const SOURCES = ['MY_WORDS', 'REVIEW', 'DECK'] as const satisfies readonly PracticeSourceKind[]

/** `/dashboard/practice/games/:game`: what the game is, its word set and settings, the learner's scores, then Start. */
export default function GameOverviewPage() {
  const { game } = useParams()
  const type = gameFromSlug(game)
  if (!type) return <Navigate to={GAMES_HUB} replace />
  return <GameOverview game={type} />
}

function GameOverview({ game }: { game: GameType }) {
  const { t, locale, formatDate } = useT()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const loader = useLoader()
  const stats = useGameStats()
  const history = useGameHistory(1)
  const decks = useVocabDecks({ scope: 'all', per_page: 500 })
  const heartsOut = useHeartsOut()
  const hue = GAME_HUE[game]
  const mine = stats.data?.find((s) => s.game === game)
  const name = t(`vocabulary.games.type.${game}.name`)

  const [source, setSource] = useState<PracticeSourceKind>('MY_WORDS')
  const [deck, setDeck] = useState('')
  const [difficulty, setDifficulty] = useState<GameDifficulty>(readDifficulty)
  const [count, setCount] = useState(defaultRounds(game))
  const [needDeck, setNeedDeck] = useState(false)

  const start = useMutation({
    mutationFn: (body: StartGameBody) => startGame(body),
    onSuccess: (session) => {
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.gamification })
      void navigate(gamesPlayPath(session.id))
    },
    onError: (error) => {
      loader.hide()
      const f = gameFailure(error)
      if (f.kind === 'not_enough_words') toast.info(t('gamesPractice.notEnough', { minimum: f.minimum ?? 6, available: f.available ?? 0 }), { title: t('vocabulary.games.notEnough.title') })
      else if (f.kind === 'hearts_exhausted') toast.warning(t('flashcards.heartsOut'))
      else toast.error(t('gamesPractice.failed'))
      if (f.kind === 'hearts_exhausted') void qc.invalidateQueries({ queryKey: queryKeys.me.plan })
    },
  })
  // Held until the play page takes over (this page unmounts then).
  useLoaderHold(start.isPending || start.isSuccess)
  const begin = () => {
    if (heartsOut) {
      toast.warning(t('flashcards.heartsOut'))
      return
    }
    if (source === 'DECK' && !deck) {
      setNeedDeck(true)
      return
    }
    setNeedDeck(false)
    loader.play()
    start.mutate({ game, source_kind: source, ...(source === 'DECK' ? { source_ref: deck } : {}), difficulty, round_count: count })
  }
  const recent = (history.data?.data ?? []).filter((s) => s.game === game && s.status === 'FINISHED')

  return (
    <div className="vr-page practice-page">
      <Seo title={name} noindex canonicalPath={false} />
      <Link to={GAMES_HUB} className="vr-back">
        <ChevronLeft size={18} aria-hidden="true" />
        {t('gamesPractice.title')}
      </Link>

      <header className="vr-banner sp-banner sp-banner--tint" data-hue={hue}>
        <div className="vr-banner__text">
          <h1 className="vr-banner__title">{name}</h1>
          <p className="vr-banner__lead">{t(`vocabulary.games.type.${game}.text`)}</p>
        </div>
        <GameCardArt game={game} className="vr-banner__art sp-banner__art sp-banner__art--game" />
      </header>

      <h2 id="gp-settings-h" className="sp-label">{t('gamesPractice.settings')}</h2>
      <Card as="section" className="vr-card" data-hue={hue} aria-labelledby="gp-settings-h">
        <div className="sp-section">
          <h3 className="sp-section__title">{t('gamesPractice.wordsTitle')}</h3>
          <div className="sp-opts" role="group" aria-label={t('gamesPractice.wordsTitle')}>
            {SOURCES.map((s) => (
              <button
                key={s}
                type="button"
                className="sp-opt sp-opt--pill"
                aria-pressed={source === s}
                onClick={() => {
                  setSource(s)
                  setNeedDeck(false)
                }}
              >
                {t(`gamesPractice.source.${s}`)}
              </button>
            ))}
          </div>
          {source === 'DECK' && (
            <div className="gp-deck">
              <Select
                label={t('gamesPractice.deck')}
                value={deck}
                onChange={(e) => {
                  setDeck(e.target.value)
                  setNeedDeck(false)
                }}
                options={[{ value: '', label: t('gamesPractice.deckPlaceholder') }, ...(decks.data?.data ?? []).map((d) => ({ value: d.id, label: deckLabel(d, locale, t) }))]}
                error={needDeck ? t('gamesPractice.pickDeck') : undefined}
              />
            </div>
          )}
        </div>

        <div className="sp-section">
          <h3 className="sp-section__title">
            {t('gamesPractice.levelTitle')}{' '}
            <LevelHelp label={t('gamesPractice.levelHelp')} items={GAME_DIFFICULTIES.map((d) => t(`gamesPractice.levelText.${d}`))} />
          </h3>
          <div className="sp-opts" role="group" aria-label={t('gamesPractice.levelTitle')}>
            {GAME_DIFFICULTIES.map((d) => (
              <button key={d} type="button" className="sp-opt sp-opt--pill" aria-pressed={difficulty === d} onClick={() => setDifficulty(d)}>
                {t(`vocabulary.games.difficultyName.${d}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="sp-section">
          <h3 className="sp-section__title">{t(game === 'MATCH_PAIRS' ? 'gamesPractice.boards' : 'gamesPractice.rounds')}</h3>
          <div className="sp-opts" role="group" aria-label={t(game === 'MATCH_PAIRS' ? 'gamesPractice.boards' : 'gamesPractice.rounds')}>
            {roundChoices(game).map((n) => (
              <button key={n} type="button" className="sp-opt sp-opt--pill" aria-pressed={count === n} onClick={() => setCount(n)}>
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="sp-start" data-hue={hue}>
          <Button size="lg" leftIcon={<Play size={18} aria-hidden="true" />} loading={start.isPending} onClick={begin}>
            {t('vocabulary.games.setup.start')}
          </Button>
        </div>
      </Card>

      <h2 id="gp-stats-h" className="sp-label">{t('gamesPractice.statsTitle')}</h2>
      <Card as="section" className="vr-card" data-hue={hue} aria-labelledby="gp-stats-h">
        {stats.isPending ? (
          <Skeleton height={80} />
        ) : mine && mine.sessions > 0 ? (
          <dl className="sp-stats">
            <div><dd>{mine.sessions}</dd><dt>{t('gamesPractice.statSessions')}</dt></div>
            <div><dd>{mine.best_score_pct ?? '–'}%</dd><dt>{t('gamesPractice.statBest')}</dt></div>
            <div><dd>{mine.avg_score_pct_30d ?? '–'}%</dd><dt>{t('gamesPractice.statAvg')}</dt></div>
          </dl>
        ) : (
          <p className="vr-note">{t('gamesPractice.statsEmpty')}</p>
        )}
        {recent.length > 0 && (
          <>
            <h3 className="sp-section__title">{t('gamesPractice.historyTitle')}</h3>
            <ul className="sp-history">
              {recent.map((s) => {
                const pct = s.round_count > 0 ? Math.round(((s.correct_count ?? 0) * 100) / s.round_count) : 0
                return (
                  <li key={s.id}>
                    <span>{formatDate(s.finished_at ?? s.started_at, { dateStyle: 'medium' })}</span>
                    <span>{t(`vocabulary.games.difficultyName.${s.difficulty}`)}</span>
                    <span>{t('vocabulary.games.history.correct', { correct: s.correct_count ?? 0, total: s.round_count })}</span>
                    <b className={`is-${scoreLevel(pct)}`}>{pct}%</b>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </Card>
    </div>
  )
}
