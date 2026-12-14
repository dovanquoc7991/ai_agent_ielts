import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, Play } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { queryKeys, SPELL_ITEM_COUNTS, SPELL_LEVELS, startSpelling, type SpellCategory, type StartSpellBody, type VocabAccent } from '../../../api'
import { useToast } from '../../../components/ui'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'
import { Seo } from '../../../seo'
import { useHeartsOut, useSpellHistory, useSpellWeakSpots, useVocabSettings } from '../../vocabulary/hooks'
import { SPELL_THEME, spellFailure } from '../../vocabulary/spellLogic'
import { LevelHelp } from '../LevelHelp'
import { useLoader, useLoaderHold } from '../loading/loaderContext'
import { SpellingGameArt } from './SpellingGameArt'
import { gameFromSlug, scoreLevel, SPELLING_HUB, spellingPlayPath } from './spellingGames'
import { useSpellStats } from './useSpellStats'
import { readSpellCount } from '../practicePrefs'
import '../practice.css'
import '../vocabReview.css'
import './spelling.css'

const ACCENTS: readonly VocabAccent[] = ['en-GB', 'en-AU', 'en-US']

/** `/dashboard/practice/spelling/:game`: what the game is, its level and settings, the learner's scores, then Start. */
export default function SpellingGamePage() {
  const { game } = useParams()
  const category = gameFromSlug(game)
  if (!category) return <Navigate to={SPELLING_HUB} replace />
  return <GameOverview category={category} />
}

function GameOverview({ category }: { category: SpellCategory }) {
  const { t, formatDate } = useT()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const loader = useLoader()
  const { settings } = useVocabSettings()
  const weak = useSpellWeakSpots()
  const stats = useSpellStats()
  const history = useSpellHistory(1)
  const heartsOut = useHeartsOut()
  const theme = SPELL_THEME[category]
  const mine = stats.data?.find((s) => s.category === category)
  const trackedLevel = weak.data?.levels.find((l) => l.category === category)?.level ?? 1

  // Until the learner picks, the level follows their tracked level, or the one an exam result's advice asked for.
  const [params] = useSearchParams()
  const [pickedLevel, setLevel] = useState<number | null>(() => SPELL_LEVELS.find((l) => String(l) === params.get('level')) ?? null)
  const [pickedAccent, setAccent] = useState<VocabAccent | null>(null)
  const [count, setCount] = useState<number>(readSpellCount)
  const level = pickedLevel ?? trackedLevel
  const accent = pickedAccent ?? settings.accent

  const start = useMutation({
    mutationFn: (body: StartSpellBody) => startSpelling(body),
    onSuccess: (session) => {
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.gamification })
      void navigate(spellingPlayPath(session.id))
    },
    onError: (error) => {
      loader.hide()
      const f = spellFailure(error)
      if (f.kind === 'daily_limit') toast.warning(t('vocabulary.spelling.dailyLimit.text', { limit: f.limit ?? 0 }), { title: t('vocabulary.spelling.dailyLimit.title') })
      else if (f.kind === 'not_available') toast.warning(t('vocabulary.spelling.notAvailable.text'), { title: t('vocabulary.spelling.notAvailable.title') })
      else if (f.kind === 'hearts_exhausted') toast.warning(t('flashcards.heartsOut'))
      else toast.error(t('vocabulary.spelling.setup.failed'))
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
    loader.play()
    start.mutate({ category, level, accent, item_count: count })
  }
  const recent = (history.data?.data ?? []).filter((s) => s.category === category && s.status === 'SUBMITTED')
  const name = t(`vocabulary.spelling.category.${category}.name` as MessageKey)

  return (
    <div className="vr-page practice-page">
      <Seo title={name} noindex canonicalPath={false} />
      <Link to={SPELLING_HUB} className="vr-back">
        <ChevronLeft size={18} aria-hidden="true" />
        {t('spellingPractice.title')}
      </Link>

      <header className="vr-banner sp-banner sp-banner--tint" data-hue={theme.hue}>
        <div className="vr-banner__text">
          <h1 className="vr-banner__title">{name}</h1>
          <p className="vr-banner__lead">{t(`vocabulary.spelling.category.${category}.text` as MessageKey)}</p>
        </div>
        <SpellingGameArt category={category} className="vr-banner__art sp-banner__art sp-banner__art--game" />
      </header>

      <h2 id="sp-settings-h" className="sp-label">{t('spellingPractice.settings')}</h2>
      <Card as="section" className="vr-card" data-hue={theme.hue} aria-labelledby="sp-settings-h">

        <div className="sp-section">
          <h3 className="sp-section__title">
            {t('spellingPractice.levelTitle')} <LevelHelp label={t('spellingPractice.levelHelp')} items={SPELL_LEVELS.map((l) => t(`vocabulary.spelling.levelText.l${l}` as MessageKey))} />
          </h3>
          <div className="sp-levels" role="group" aria-label={t('spellingPractice.levelTitle')}>
            {SPELL_LEVELS.map((l) => (
              <button key={l} type="button" className="sp-opt" aria-pressed={level === l} onClick={() => setLevel(l)}>
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="sp-section">
          <h3 className="sp-section__title">{t('vocabulary.spelling.setup.accent')}</h3>
          <div className="sp-opts" role="group" aria-label={t('vocabulary.spelling.setup.accent')}>
            {ACCENTS.map((a) => (
              <button key={a} type="button" className="sp-opt sp-opt--pill" aria-pressed={accent === a} onClick={() => setAccent(a)}>
                {t(`vocabulary.settings.accents.${a}` as MessageKey)}
              </button>
            ))}
          </div>
        </div>

        <div className="sp-section">
          <h3 className="sp-section__title">{t('vocabulary.spelling.setup.count')}</h3>
          <div className="sp-opts" role="group" aria-label={t('vocabulary.spelling.setup.count')}>
            {SPELL_ITEM_COUNTS.map((n) => (
              <button key={n} type="button" className="sp-opt sp-opt--pill" aria-pressed={count === n} onClick={() => setCount(n)}>
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="sp-start" data-hue={theme.hue}>
          <Button size="lg" leftIcon={<Play size={18} aria-hidden="true" />} loading={start.isPending} onClick={begin}>
            {t('vocabulary.spelling.setup.start')}
          </Button>
        </div>
      </Card>

      <h2 id="sp-stats-h" className="sp-label">{t('spellingPractice.statsTitle')}</h2>
      <Card as="section" className="vr-card" data-hue={theme.hue} aria-labelledby="sp-stats-h">
        {stats.isPending ? (
          <Skeleton height={80} />
        ) : mine && mine.sessions > 0 ? (
          <dl className="sp-stats">
            <div><dd>{mine.sessions}</dd><dt>{t('spellingPractice.statSessions')}</dt></div>
            <div><dd>{mine.best_score_pct ?? '–'}%</dd><dt>{t('spellingPractice.statBest')}</dt></div>
            <div><dd>{mine.avg_score_pct_30d ?? '–'}%</dd><dt>{t('spellingPractice.statAvg')}</dt></div>
          </dl>
        ) : (
          <p className="vr-note">{t('spellingPractice.statsEmpty')}</p>
        )}
        {recent.length > 0 && (
          <>
            <h3 className="sp-section__title">{t('vocabulary.spelling.history.title')}</h3>
            <ul className="sp-history">
              {recent.map((s) => (
                <li key={s.id}>
                  <span>{formatDate(s.submitted_at ?? s.started_at, { dateStyle: 'medium' })}</span>
                  <span>{t('spellingPractice.levelValue', { level: s.level })}</span>
                  <span>{t('vocabulary.spelling.history.correct', { correct: s.correct_count ?? 0, total: s.item_count })}</span>
                  <b className={`is-${scoreLevel(s.score_pct ?? 0)}`}>{s.score_pct ?? 0}%</b>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  )
}
