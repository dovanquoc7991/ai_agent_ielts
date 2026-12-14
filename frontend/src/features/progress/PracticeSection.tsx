import { useState, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { VocabProgress } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { QueryError } from '../../pages/QueryError'
import { useReducedMotion } from '../../theme/useReducedMotion'
import { useTokenColors } from '../dashboard/charts/useTokenColors'
import { scoreLevel, SPELL_GAMES, type ScoreLevel } from '../practice/spelling/spellingGames'
import { MasteredArt, ReviewArt, ScoreArt, SpellingArt } from './PracticeStatArt'
import { usePracticeProgress } from './usePracticeProgress'

const LEVEL_COLOR: Record<ScoreLevel, string> = { good: 'var(--success)', mid: 'var(--warning)', bad: 'var(--error)' }

type Metric = 'reviews' | 'accuracy'
const METRICS: readonly Metric[] = ['reviews', 'accuracy']

function Stat({ tone, art, label, value, note }: { tone: string; art: ReactNode; label: string; value: string; note: string }) {
  return (
    <Card className={`pr-card pr-stat pr-stat--${tone}`}>
      <span className="pr-stat__icon" aria-hidden="true">
        {art}
      </span>
      <span className="pr-stat__label">{label}</span>
      <strong className="pr-stat__value">{value}</strong>
      <span className="pr-stat__foot">{note}</span>
    </Card>
  )
}

/** Reviews per day, or the share of them recalled, over the last 14 days. */
function ReviewsCard({ data, total }: { data: VocabProgress; total: number }) {
  const { t, formatDate, formatNumber } = useT()
  const [metric, setMetric] = useState<Metric>('reviews')
  const reduced = useReducedMotion()
  const colors = useTokenColors(['border', 'text-muted', 'surface-raised', 'text', 'accent'])
  const percent = (value: number) => formatNumber(value, { style: 'percent', maximumFractionDigits: 0 })
  const points = data.last_14_days.map((d) => ({
    label: formatDate(`${d.date}T12:00:00`, { day: 'numeric', month: 'numeric' }),
    reviews: d.reviews,
    accuracy: d.accuracy,
  }))
  const tooltip = { background: colors['surface-raised'], border: `1px solid ${colors.border}`, borderRadius: 8, color: colors.text }
  const axis = { tick: { fill: colors['text-muted'], fontSize: 11 }, tickLine: false } as const
  const name = t(`progressPage.practice.chart.${metric}`)
  const summary = t('progressPage.practice.chart.summary', {
    reviews: total,
    accuracy: data.accuracy_14d === null ? '–' : percent(data.accuracy_14d),
  })

  return (
    <Card as="section" className="pr-card pr-practice__card" aria-labelledby="pr-reviews-title">
      <div className="pr-card__head">
        <div>
          <h3 id="pr-reviews-title">{t('progressPage.practice.chart.title')}</h3>
          <p>{t('progressPage.practice.chart.subtitle')}</p>
        </div>
        <div className="pr-practice__toggle" role="group" aria-label={t('progressPage.practice.chart.metric')}>
          {METRICS.map((item) => (
            <button key={item} type="button" aria-pressed={metric === item} onClick={() => setMetric(item)}>
              {t(`progressPage.practice.chart.${item}`)}
            </button>
          ))}
        </div>
      </div>
      {total === 0 ? (
        <p className="pr-empty">{t('progressPage.practice.chart.empty')}</p>
      ) : (
        <div className="pr-practice__chart" aria-hidden="true">
          <ResponsiveContainer width="100%" height={170} initialDimension={{ width: 420, height: 170 }}>
            {metric === 'reviews' ? (
              <BarChart accessibilityLayer={false} data={points} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
                <CartesianGrid stroke={colors.border} vertical={false} />
                <XAxis dataKey="label" {...axis} axisLine={{ stroke: colors.border }} interval="preserveStartEnd" />
                <Tooltip isAnimationActive={!reduced} contentStyle={tooltip} />
                <Bar dataKey="reviews" name={name} fill={colors.accent} radius={[4, 4, 0, 0]} isAnimationActive={!reduced} />
              </BarChart>
            ) : (
              <LineChart accessibilityLayer={false} data={points} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                <CartesianGrid stroke={colors.border} vertical={false} />
                <XAxis dataKey="label" {...axis} axisLine={{ stroke: colors.border }} interval="preserveStartEnd" />
                <YAxis domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={percent} {...axis} axisLine={false} />
                <Tooltip isAnimationActive={!reduced} contentStyle={tooltip} formatter={(value) => percent(Number(value))} />
                <Line dataKey="accuracy" name={name} stroke={colors.accent} strokeWidth={2.5} dot={{ r: 2 }} connectNulls isAnimationActive={!reduced} />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
      <p className="visually-hidden">{summary}</p>
    </Card>
  )
}

/** Share of correct answers of each spelling type over the last 30 days. */
function SpellingCard({ lab }: { lab: NonNullable<VocabProgress['lab_accuracy_30d']> }) {
  const { t, formatNumber } = useT()
  return (
    <Card as="section" className="pr-card pr-practice__card" aria-labelledby="pr-spelling-title">
      <div className="pr-card__head">
        <div>
          <h3 id="pr-spelling-title">{t('progressPage.practice.spelling.title')}</h3>
          <p>{t('progressPage.practice.spelling.subtitle')}</p>
        </div>
      </div>
      <ul className="pr-practice__bars">
        {SPELL_GAMES.map((category) => {
          const row = lab.find((c) => c.category === category)
          const pct = row?.accuracy == null ? null : Math.round(row.accuracy * 100)
          const name = t(`vocabulary.spelling.category.${category}.name` as MessageKey)
          return (
            <li key={category}>
              <span>{name}</span>
              <span className="pr-progress-track" aria-hidden="true">
                {pct !== null && <span style={{ width: `${pct}%`, background: LEVEL_COLOR[scoreLevel(pct)] }} />}
              </span>
              <strong>{pct === null ? '–' : formatNumber(pct / 100, { style: 'percent' })}</strong>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

/** The Practice summary of the Progress page; the detail is in the dialog's Practice tab. */
export function PracticeSection({ onViewDetails }: { onViewDetails: () => void }) {
  const { t, formatNumber } = useT()
  const practice = usePracticeProgress()
  const { data, vocab } = practice
  const percent = (value: number | null) => (value === null ? '–' : formatNumber(value, { style: 'percent', maximumFractionDigits: 0 }))

  let body
  if (practice.isPending) {
    body = (
      <div className="pr-practice__stats" role="status">
        <span className="visually-hidden">{t('common.loading')}</span>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} variant="card" />
        ))}
      </div>
    )
  } else if (!data) {
    body = <QueryError error={vocab.error} onRetry={() => void vocab.refetch()} retrying={vocab.isFetching} />
  } else if (practice.nothingPractised) {
    body = (
      <Card className="pr-card">
        <div className="pr-empty">
          <p>{t('progressPage.practice.empty')}</p>
          <Button to="/dashboard/practice" variant="secondary" size="sm">
            {t('progressPage.practice.start')}
          </Button>
        </div>
      </Card>
    )
  } else {
    const lab = data.lab_accuracy_30d
    body = (
      <>
        <div className="pr-practice__stats">
          <Stat
            tone="words"
            art={<MasteredArt />}
            label={t('progressPage.practice.stats.mastered')}
            value={`${data.words.MASTERED} / ${data.words.total}`}
            note={data.words_learned_7d === undefined ? '' : t('progressPage.practice.stats.learned', { count: data.words_learned_7d })}
          />
          <Stat
            tone="review"
            art={<ReviewArt />}
            label={t('progressPage.practice.stats.reviewAccuracy')}
            value={percent(data.accuracy_14d)}
            note={t('progressPage.practice.stats.reviewNote', { count: practice.reviews })}
          />
          {lab && (
            <Stat
              tone="spell"
              art={<SpellingArt />}
              label={t('progressPage.practice.stats.spellAccuracy')}
              value={percent(practice.spelling)}
              note={t('progressPage.practice.stats.spellNote', { count: practice.spellingAnswered })}
            />
          )}
          <Stat
            tone="game"
            art={<ScoreArt />}
            label={t('progressPage.practice.stats.gameScore')}
            value={percent(practice.gameScore === null ? null : practice.gameScore / 100)}
            note={t('progressPage.practice.stats.gameNote', { count: practice.gamesScored })}
          />
        </div>
        <div className="pr-practice__grid">
          <ReviewsCard data={data} total={practice.reviews} />
          {lab && <SpellingCard lab={lab} />}
        </div>
      </>
    )
  }

  return (
    <section className="pr-section pr-practice" aria-labelledby="pr-practice-title">
      <div className="pr-section__head">
        <h2 id="pr-practice-title">{t('progressPage.practice.title')}</h2>
        <span className="pr-section__tools">
          <Button variant="link" size="sm" className="pr-action-link" onClick={onViewDetails}>
            {t('progressPage.practice.viewDetails')}
          </Button>
        </span>
      </div>
      {body}
    </section>
  )
}
