import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { GAME_DIFFICULTIES, GAME_TYPES, queryKeys, startGame, type GameDifficulty, type GameSourceKind, type GameType } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Emoji } from '../../components/ui/Emoji'
import { EmptyState } from '../../components/ui/EmptyState'
import { RadioGroup, Select } from '../../components/ui/fields'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { useGameHistory, useGamification, useVocabDecks, useVocabTopics } from './hooks'
import { gameFailure, GAME_ROUND_CHOICES, GAME_THEME, type GameFailure } from './vocabLogic'
import { Pager, VocabHero, VocabularyNav } from './VocabularyShared'
import { XpStreakCard } from './XpStreakCard'
import './vocabulary.css'

const SOURCES: GameSourceKind[] = ['MY_WORDS', 'DECK', 'TOPIC']

/** `/dashboard/vocabulary/games`: choose a game and its words, see today's free games, XP and recent games. */
export default function GamesPage() {
  const { t } = useT()
  return (
    <div className="vocab-page">
      <Seo title={t('vocabulary.games.title')} noindex canonicalPath={false} />
      <VocabHero title={t('vocabulary.games.title')} lead={t('vocabulary.games.description')} emoji="bullseye" hue="rose" />
      <VocabularyNav />
      <XpStreakCard />
      <StartGame />
      <Card as="section" padding="md" className="vocab-section" aria-labelledby="game-spelling-h" data-hue="sky">
        <h2 id="game-spelling-h" className="vocab-section__title">
          {t('vocabulary.games.spelling.title')}
        </h2>
        <p className="vocab-card__note">{t('vocabulary.games.spelling.text')}</p>
        <div className="vocab-card__actions">
          <Button variant="secondary" to="/dashboard/vocabulary/spelling">
            {t('vocabulary.games.spelling.action')}
          </Button>
        </div>
      </Card>
      <History />
    </div>
  )
}

function StartGame() {
  const { t, locale, formatNumber } = useT()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const gamification = useGamification()
  const decks = useVocabDecks()
  const topics = useVocabTopics()
  const [game, setGame] = useState<GameType>('MULTIPLE_CHOICE')
  const [source, setSource] = useState<GameSourceKind>('MY_WORDS')
  const [ref, setRef] = useState('')
  const [difficulty, setDifficulty] = useState<GameDifficulty>('NORMAL')
  const [count, setCount] = useState<number | null>(null)
  const [failure, setFailure] = useState<GameFailure | null>(null)
  const [needSource, setNeedSource] = useState(false)

  const isMatch = game === 'MATCH_PAIRS'
  const counts = isMatch ? GAME_ROUND_CHOICES.boards : GAME_ROUND_CHOICES.rounds
  const roundCount = count !== null && (counts as readonly number[]).includes(count) ? count : counts[0]
  const games = gamification.data?.games
  const out = games?.remaining === 0

  const start = useMutation({
    mutationFn: () =>
      startGame({ game, source_kind: source, ...(source === 'MY_WORDS' ? {} : { source_ref: ref }), difficulty, round_count: roundCount }),
    onSuccess: (session) => {
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.gamification })
      navigate(`/dashboard/vocabulary/games/${session.id}`)
    },
    onError: (error) => {
      setFailure(gameFailure(error))
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.gamification })
    },
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setFailure(null)
    if (source !== 'MY_WORDS' && !ref) {
      setNeedSource(true)
      return
    }
    setNeedSource(false)
    start.mutate()
  }

  const sourceOptions =
    source === 'DECK'
      ? (decks.data?.data ?? []).map((d) => ({ value: d.id, label: d.title }))
      : (topics.data ?? []).map((tp) => ({ value: tp.slug, label: locale === 'vi' && tp.name_vi ? tp.name_vi : tp.name_en }))

  const limit = failure?.kind === 'daily_limit' ? failure : out ? { kind: 'daily_limit' as const, limit: games?.games_per_day ?? null } : null

  return (
    <Card as="section" padding="md" className="vocab-section" aria-labelledby="game-setup-h">
      <div className="vocab-head__row">
        <h2 id="game-setup-h" className="vocab-section__title">
          {t('vocabulary.games.setup.title')}
        </h2>
        {games && (
          <Badge tone={out ? 'warning' : 'info'}>
            <span role="status">
              {games.remaining === null || games.games_per_day === null
                ? t('vocabulary.games.quota.unlimited')
                : t('vocabulary.games.quota.left', { remaining: formatNumber(games.remaining), limit: formatNumber(games.games_per_day) })}
            </span>
          </Badge>
        )}
      </div>

      {limit && (
        <Alert tone="info" title={t('vocabulary.games.dailyLimit.title')}>
          <p>{t('vocabulary.games.dailyLimit.text', { limit: formatNumber(limit.limit ?? games?.games_per_day ?? 0) })}</p>
          <div className="vocab-card__actions">
            <Button size="sm" to="/pricing">
              {t('vocabulary.games.dailyLimit.pricing')}
            </Button>
            <Button size="sm" variant="secondary" to="/dashboard/vocabulary/review">
              {t('vocabulary.games.dailyLimit.review')}
            </Button>
          </div>
        </Alert>
      )}
      {failure?.kind === 'not_enough_words' && (
        <Alert tone="info" title={t('vocabulary.games.notEnough.title')}>
          <p>
            {t('vocabulary.games.notEnough.text', { minimum: formatNumber(failure.minimum ?? 0), available: formatNumber(failure.available ?? 0) })}
          </p>
          <div className="vocab-card__actions">
            <Button size="sm" to="/dashboard/vocabulary">
              {t('vocabulary.games.notEnough.save')}
            </Button>
          </div>
        </Alert>
      )}
      {failure?.kind === 'other' && <Alert tone="error">{t('vocabulary.games.setup.failed')}</Alert>}

      <form className="vocab-form" onSubmit={submit} noValidate>
        <RadioGroup
          legend={t('vocabulary.games.setup.game')}
          name="game"
          variant="cards"
          value={game}
          hint={t(`vocabulary.games.type.${game}.text`)}
          onChange={(v) => setGame(v as GameType)}
          className="vocab-games-picker"
          options={GAME_TYPES.map((g) => ({
            value: g,
            label: t(`vocabulary.games.type.${g}.name`),
            icon: <Emoji name={GAME_THEME[g].emoji} size={40} />,
          }))}
        />
        <RadioGroup
          legend={t('vocabulary.games.setup.sourceLegend')}
          name="source"
          variant="pills"
          value={source}
          onChange={(v) => {
            setSource(v as GameSourceKind)
            setRef('')
            setNeedSource(false)
          }}
          options={SOURCES.map((s) => ({ value: s, label: t(`vocabulary.games.source.${s}`) }))}
        />
        {source !== 'MY_WORDS' && (
          <Select
            key={source}
            label={t(source === 'DECK' ? 'vocabulary.games.setup.deck' : 'vocabulary.games.setup.topic')}
            value={ref}
            onChange={(e) => {
              setRef(e.target.value)
              setNeedSource(false)
            }}
            options={sourceOptions}
            error={needSource ? t('vocabulary.games.setup.pickSource') : undefined}
          />
        )}
        <div className="vocab-grid2">
          <Select
            label={t('vocabulary.games.setup.difficulty')}
            hint={t('vocabulary.games.setup.difficultyHint')}
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as GameDifficulty)}
            options={GAME_DIFFICULTIES.map((d) => ({ value: d, label: t(`vocabulary.games.difficultyName.${d}`) }))}
          />
          <Select
            label={t(isMatch ? 'vocabulary.games.setup.boards' : 'vocabulary.games.setup.rounds')}
            value={String(roundCount)}
            onChange={(e) => setCount(Number(e.target.value))}
            options={[...counts].sort((a, b) => a - b).map((n) => ({ value: String(n), label: String(n) }))}
          />
        </div>
        <div className="vocab-card__actions vocab-dock vocab-dock--flat">
          <Button type="submit" variant="accent" size="lg" className="vocab-cta" loading={start.isPending} disabled={out}>
            {start.isPending ? t('vocabulary.games.setup.starting') : t('vocabulary.games.setup.start')}
          </Button>
          <span className="vocab-card__note">{t('vocabulary.games.quota.reviewNote')}</span>
        </div>
      </form>
    </Card>
  )
}

function History() {
  const { t, formatNumber, formatDate } = useT()
  const [page, setPage] = useState(1)
  const query = useGameHistory(page)
  const rows = query.data?.data ?? []
  const lastPage = query.data?.meta.last_page ?? 1
  return (
    <section className="vocab-section" aria-labelledby="game-history-h">
      <h2 id="game-history-h" className="vocab-section__title">
        {t('vocabulary.games.history.title')}
      </h2>
      {query.isPending ? (
        <Skeleton variant="card" height={80} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : rows.length === 0 ? (
        <EmptyState
          className="vocab-empty"
          size="sm"
          headingLevel={3}
          icon={<Emoji name="trophy" size={48} />}
          title={t('vocabulary.games.history.empty')}
        />
      ) : (
        <>
          <ul className="vocab-list vocab-list--rows" aria-label={t('vocabulary.games.history.title')}>
            {rows.map((g) => (
              <Card as="li" key={g.id} className="vocab-card vocab-history" data-hue={GAME_THEME[g.game].hue}>
                <div className="vocab-card__head">
                  <span className="vocab-history__art" aria-hidden="true">
                    <Emoji name={GAME_THEME[g.game].emoji} size={28} />
                  </span>
                  <h3 className="vocab-card__word">
                    {t('vocabulary.games.history.item', {
                      game: t(`vocabulary.games.type.${g.game}.name`),
                      difficulty: t(`vocabulary.games.difficultyName.${g.difficulty}`),
                    })}
                  </h3>
                  <Badge tone={g.status === 'FINISHED' ? 'success' : g.status === 'ACTIVE' ? 'info' : 'neutral'}>
                    {t(`vocabulary.games.history.status.${g.status}`)}
                  </Badge>
                </div>
                <p className="vocab-card__note">
                  {formatDate(g.started_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  {g.correct_count !== null &&
                    ` · ${t('vocabulary.games.history.correct', { correct: formatNumber(g.correct_count), total: formatNumber(g.round_count) })}`}
                  {g.xp_awarded > 0 && ` · ${t('vocabulary.games.history.xp', { xp: formatNumber(g.xp_awarded) })}`}
                </p>
                {g.status !== 'ABANDONED' && (
                  <div className="vocab-card__actions">
                    <Link to={`/dashboard/vocabulary/games/${g.id}`}>
                      {t(g.status === 'ACTIVE' ? 'vocabulary.games.history.resume' : 'vocabulary.games.history.results')}
                      <span className="visually-hidden"> {t(`vocabulary.games.type.${g.game}.name`)}</span>
                    </Link>
                  </div>
                )}
              </Card>
            ))}
          </ul>
          <Pager page={page} pageCount={lastPage} onChange={setPage} />
        </>
      )}
    </section>
  )
}
