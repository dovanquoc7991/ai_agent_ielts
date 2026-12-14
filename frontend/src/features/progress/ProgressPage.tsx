import { useRef, useState } from 'react'
import { Activity, ArrowDownRight, ArrowUpRight, BookOpen, ChevronDown, Headphones, Mic2, PenLine, Trophy } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, Rectangle, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router'
import type { AttemptSummary, ExamSkill, ProgressRange, ProgressSummary, SkillProgress, StudyDay } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { cx } from '../../components/ui/cx'
import { Emoji } from '../../components/ui/Emoji'
import { Modal } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { TabPanel, Tabs } from '../../components/ui/Tabs'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { useReducedMotion } from '../../theme/useReducedMotion'
import { useAuth } from '../auth/authContext'
import { useTokenColors } from '../dashboard/charts/useTokenColors'
import { bandText } from '../dashboard/format'
import { useAttemptHistory } from '../exam-player/hooks'
import { ATTEMPT_STATUS_KEY } from '../exam-player/labels'
import { MODE_KEY, SKILL_KEY } from '../exams/labels'
import { formatDuration } from '../library/libraryUtils'
import { ResourceThumbnail } from '../library/ResourceThumbnail'
import { useStudyGoals } from '../goals/useStudyGoals'
import { PracticeDetailsPanel } from './PracticeDetailsPanel'
import { PracticeSection } from './PracticeSection'
import { mondayOf, todayIn, weekDays } from './progressWeek'
import { useProgressSummary } from './useProgressSummary'
import './progress.css'

const RANGES: readonly ProgressRange[] = ['week', 'month', 'quarter', 'all']
const SKILLS: readonly ExamSkill[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING']
const SKILL_TOKEN: Record<ExamSkill, 'success' | 'info' | 'warning' | 'error'> = {
  LISTENING: 'success',
  READING: 'info',
  WRITING: 'warning',
  SPEAKING: 'error',
}
const HISTORY_ROWS = 10

const minutesOf = (seconds: number) => Math.round(seconds / 60)
/** Noon keeps a YYYY-MM-DD date on the same calendar day in every browser time zone. */
const dayDate = (date: string) => `${date}T12:00:00`

function Estimate() {
  const { t } = useT()
  return <p className="pr-estimate">{t('progressPage.estimate')}</p>
}

function Delta({ value, digits = 0 }: { value: number | null; digits?: number }) {
  const { t } = useT()
  if (value === null) return <span className="pr-delta pr-delta--muted">{t('progressPage.overview.noComparison')}</span>
  if (value === 0) return <span className="pr-delta">{t('progressPage.overview.noChange')}</span>
  const up = value > 0
  const Icon = up ? ArrowUpRight : ArrowDownRight
  const text = Math.abs(value).toFixed(digits)
  return (
    <span className={cx('pr-delta', up ? 'pr-delta--up' : 'pr-delta--down')}>
      <Icon size={14} aria-hidden="true" />
      {t(up ? 'progressPage.overview.increase' : 'progressPage.overview.decrease', { value: text })}
    </span>
  )
}

function Overview({ data }: { data: ProgressSummary }) {
  const { t } = useT()
  const tests = data.tests_taken
  const latest = data.latest_band
  return (
    <div className="pr-overview-grid">
      <Card className="pr-card pr-stat pr-stat--tests">
        <span className="pr-stat__icon" aria-hidden="true">
          <Emoji name="scroll" size={40} />
        </span>
        <span className="pr-stat__label">{t('progressPage.overview.tests')}</span>
        <strong className="pr-stat__value">{tests.count}</strong>
        <span className="pr-stat__foot">
          <Delta value={tests.previous === null ? null : tests.count - tests.previous} />
          {tests.previous !== null && <span>{t('progressPage.overview.vsPreviousPeriod')}</span>}
        </span>
      </Card>
      <Card className="pr-card pr-stat pr-stat--band">
        <span className="pr-stat__icon" aria-hidden="true">
          <Emoji name="trophy" size={40} />
        </span>
        <span className="pr-stat__label">{t('progressPage.overview.latestBand')}</span>
        {latest ? (
          <>
            <strong className="pr-stat__value">{bandText(latest.band)}</strong>
            <span className="pr-stat__foot">
              <Delta value={latest.previous === null ? null : latest.band - latest.previous} digits={1} />
              {latest.previous !== null && <span>{t('progressPage.overview.vsPreviousTest', { band: bandText(latest.previous) })}</span>}
            </span>
          </>
        ) : (
          <strong className="pr-stat__value pr-stat__value--empty">{t('progressPage.overview.noBand')}</strong>
        )}
      </Card>
      <Card className="pr-card pr-stat pr-stat--study">
        <span className="pr-stat__icon" aria-hidden="true">
          <Emoji name="stopwatch" size={40} />
        </span>
        <span className="pr-stat__label">{t('progressPage.overview.studyTime')}</span>
        <strong className="pr-stat__value">{formatDuration(minutesOf(data.study.total_seconds), t)}</strong>
      </Card>
    </div>
  )
}

const tooltipStyle = (colors: Record<'surface-raised' | 'border' | 'text', string>) => ({
  background: colors['surface-raised'],
  border: `1px solid ${colors.border}`,
  borderRadius: 8,
  color: colors.text,
})

type PerformanceTopic = 'overall' | 'listening' | 'reading' | 'writing' | 'speaking'
type PerformanceToken = 'accent' | 'success' | 'info' | 'warning' | 'error'
const PERFORMANCE_SERIES: readonly { key: PerformanceTopic; skill: ExamSkill | null; token: PerformanceToken }[] = [
  { key: 'overall', skill: null, token: 'accent' },
  { key: 'listening', skill: 'LISTENING', token: 'success' },
  { key: 'reading', skill: 'READING', token: 'info' },
  { key: 'writing', skill: 'WRITING', token: 'warning' },
  { key: 'speaking', skill: 'SPEAKING', token: 'error' },
]
const SKILL_ICONS: Record<ExamSkill, typeof Headphones> = { LISTENING: Headphones, READING: BookOpen, WRITING: PenLine, SPEAKING: Mic2 }
const topicOf = (skill: ExamSkill) => skill.toLowerCase() as Exclude<PerformanceTopic, 'overall'>
/** Rounded to the nearest half band, the way IELTS reports an overall band. */
const halfBand = (value: number) => Math.round(value * 2) / 2

type PerformanceRow = { label: string; target?: number } & Partial<Record<PerformanceTopic, number>>

/**
 * One row per date that has any band estimate. Skills carry their own estimate; `overall` is the mean of the skill
 * estimates present that day, rounded to the nearest 0.5 (a client-side estimate, not an official overall band).
 */
function performanceRows(skills: SkillProgress[], formatDate: (v: string, o: Intl.DateTimeFormatOptions) => string, target: number | null): PerformanceRow[] {
  const dates = [...new Set(skills.flatMap((s) => s.trend.filter((p) => p.band !== null).map((p) => p.date)))].sort()
  return dates.map((date) => {
    const row: PerformanceRow = { label: formatDate(dayDate(date), { day: 'numeric', month: 'short' }) }
    const bands: number[] = []
    for (const s of skills) {
      const band = s.trend.find((p) => p.date === date)?.band
      if (band != null) {
        row[topicOf(s.skill)] = band
        bands.push(band)
      }
    }
    if (bands.length > 0) row.overall = halfBand(bands.reduce((sum, b) => sum + b, 0) / bands.length)
    if (target !== null) row.target = target
    return row
  })
}

/** First and latest value of a topic across the rows that have it. */
function topicSpan(rows: PerformanceRow[], key: PerformanceTopic): { start: number; current: number } | null {
  const values = rows.map((r) => r[key]).filter((v): v is number => typeof v === 'number')
  return values.length === 0 ? null : { start: values[0], current: values[values.length - 1] }
}

function PerformanceChart({ data, series, summary }: { data: PerformanceRow[]; series: { key: PerformanceTopic | 'target'; name: string; token: PerformanceToken | 'text-faint' }[]; summary: string }) {
  const { t } = useT()
  const reduced = useReducedMotion()
  const colors = useTokenColors(['border', 'text-muted', 'surface-raised', 'text', ...series.map((item) => item.token)])
  return (
    <div className="pr-trend">
      <div className="pr-trend__svg" aria-hidden="true">
        <ResponsiveContainer width="100%" height={340} initialDimension={{ width: 820, height: 340 }}>
          <AreaChart accessibilityLayer={false} data={data} margin={{ top: 10, right: 12, bottom: 0, left: -14 }}>
            <defs>
              {series
                .filter((item) => item.key !== 'target')
                .map((item) => (
                  <linearGradient key={item.key} id={`pr-fill-${item.key}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={colors[item.token]} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={colors[item.token]} stopOpacity={0.015} />
                  </linearGradient>
                ))}
            </defs>
            <CartesianGrid stroke={colors.border} vertical={false} />
            <XAxis dataKey="label" tick={{ fill: colors['text-muted'], fontSize: 12 }} tickLine={false} axisLine={{ stroke: colors.border }} interval="preserveStartEnd" />
            <YAxis domain={[3, 9]} ticks={[3, 4, 5, 6, 7, 8, 9]} allowDataOverflow tick={{ fill: colors['text-muted'], fontSize: 12 }} tickLine={false} axisLine={false} />
            <Tooltip
              isAnimationActive={!reduced}
              contentStyle={tooltipStyle(colors)}
              labelStyle={{ color: colors.text }}
              formatter={(value, name) => [typeof value === 'number' ? bandText(value) : String(value), name]}
            />
            {series.map((item) =>
              item.key === 'target' ? (
                <Line key={item.key} type="monotone" dataKey={item.key} name={item.name} stroke={colors[item.token]} strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} isAnimationActive={!reduced} />
              ) : (
                <Area
                  key={item.key}
                  type="monotone"
                  dataKey={item.key}
                  name={item.name}
                  stroke={colors[item.token]}
                  strokeWidth={item.key === 'overall' ? 3 : 2}
                  fill={`url(#pr-fill-${item.key})`}
                  dot={data.length === 1 ? { r: 3 } : false}
                  activeDot={false}
                  connectNulls
                  isAnimationActive={!reduced}
                />
              ),
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="visually-hidden">{summary}</p>
      <p className="pr-chart-hint">{t('progressPage.performance.hoverHint')}</p>
    </div>
  )
}

/** Band trend of the overall estimate or one skill (radio toggles), with the learner's target line on request. */
function PerformanceSection({ skills, target }: { skills: SkillProgress[]; target: number | null }) {
  const { t, formatDate } = useT()
  const [selected, setSelected] = useState<PerformanceTopic>('overall')
  const [showTarget, setShowTarget] = useState(false)
  const rows = performanceRows(skills, formatDate, target)
  const active = PERFORMANCE_SERIES.find((item) => item.key === selected) ?? PERFORMANCE_SERIES[0]
  const activeSpan = topicSpan(rows, active.key)
  const series: { key: PerformanceTopic | 'target'; name: string; token: PerformanceToken | 'text-faint' }[] = [
    { key: active.key, name: t(`progressPage.topics.${active.key}`), token: active.token },
  ]
  if (showTarget && target !== null) series.push({ key: 'target', name: t('progressPage.topics.target'), token: 'text-faint' })
  const summary = activeSpan
    ? t('progressPage.performance.summaryItem', { topic: t(`progressPage.topics.${active.key}`), start: bandText(activeSpan.start), current: bandText(activeSpan.current) })
    : ''

  return (
    <Card as="section" className="pr-card pr-performance" aria-labelledby="pr-performance-title">
      <div className="pr-card__head">
        <div>
          <h2 id="pr-performance-title">{t('progressPage.performance.title')}</h2>
          <p>{t('progressPage.performance.subtitle')}</p>
        </div>
      </div>
      <div className="pr-performance__layout">
        <div className="pr-performance__chart">
          {target !== null && (
            <label className="pr-target-switch">
              <span>{t('progressPage.topics.target')}</span>
              <input type="checkbox" role="switch" aria-label={t('progressPage.topics.target')} checked={showTarget} onChange={(event) => setShowTarget(event.currentTarget.checked)} />
              <span className="pr-target-switch__track" aria-hidden="true">
                <span />
              </span>
            </label>
          )}
          <div className="pr-chart-wrap">
            {activeSpan ? <PerformanceChart data={rows} series={series} summary={summary} /> : <p className="pr-empty pr-performance__empty">{t('progressPage.performance.empty')}</p>}
          </div>
        </div>
        <div className="pr-performance__sidebar">
          <div className="pr-topic-options" role="radiogroup" aria-label={t('progressPage.performance.selectTopics')}>
            {PERFORMANCE_SERIES.map((item) => {
              const span = topicSpan(rows, item.key)
              return (
                <label key={item.key} className={cx('pr-topic-option', selected === item.key && 'is-selected', `pr-topic-option--${item.key}`)}>
                  <input type="radio" name="progress-performance-topic" value={item.key} checked={selected === item.key} onChange={() => setSelected(item.key)} />
                  <span className="pr-topic-option__label">{t(`progressPage.topics.${item.key}`)}</span>
                  <strong>{span ? bandText(span.current) : '–'}</strong>
                  <Delta value={span ? span.current - span.start : null} digits={1} />
                </label>
              )
            })}
          </div>
        </div>
      </div>
      <p className="pr-estimate">
        {t('progressPage.estimate')} {t('progressPage.performance.overallNote')}
      </p>
    </Card>
  )
}

/** Change between the last two band estimates of a skill, null with fewer than two. */
function bandChange(skill: SkillProgress | undefined): number | null {
  const bands = (skill?.trend ?? []).map((p) => p.band).filter((b): b is number => b !== null)
  return bands.length < 2 ? null : bands[bands.length - 1] - bands[bands.length - 2]
}

/**
 * The values a skill card shows: the AVERAGE band of the range (target progress is measured from it); "–" when there
 * is none. A skill without attempts shows zeros.
 */
function skillView(skills: SkillProgress[], skill: ExamSkill, target: number | null) {
  const s = skills.find((item) => item.skill === skill)
  const current = s && s.attempts > 0 ? (s.average_band ?? null) : null
  const hasData = s !== undefined && s.attempts > 0
  const change = hasData ? bandChange(s) : 0
  const completion = current !== null && target ? Math.min(100, Math.round((current / target) * 100)) : 0
  return { s, current, hasData, change, completion }
}

function SkillsSection({ skills, target, onViewDetails }: { skills: SkillProgress[]; target: number | null; onViewDetails: () => void }) {
  const { t } = useT()
  return (
    <section className="pr-section" aria-labelledby="pr-skills-title">
      <div className="pr-section__head">
        <h2 id="pr-skills-title">{t('progressPage.skills.title')}</h2>
        <span className="pr-section__tools">
          <Button variant="link" size="sm" className="pr-action-link" onClick={onViewDetails}>
            {t('progressPage.skills.viewDetails')}
          </Button>
        </span>
      </div>
      <div className="pr-skills-grid">
        {SKILLS.map((skill) => {
          const Icon = SKILL_ICONS[skill]
          const name = t(SKILL_KEY[skill])
          const { current, change, completion } = skillView(skills, skill, target)
          return (
            <Card className={`pr-card pr-skill-card pr-skill-card--${topicOf(skill)}`} key={skill}>
              <div className="pr-skill-card__head">
                <span className="pr-skill-card__icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <h3>{name}</h3>
              </div>
              <div className="pr-skill-card__score">
                <strong>{current !== null ? bandText(current) : '–'}</strong>
                <Delta value={change} digits={1} />
              </div>
              <div className="pr-skill-card__meta">
                <span>{t('progressPage.skills.target')}</span>
                <strong>{target !== null ? bandText(target) : '–'}</strong>
              </div>
              <div
                className="pr-progress-track"
                role="progressbar"
                aria-label={t('progressPage.skills.completion', { skill: name })}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={completion}
              >
                <span style={{ width: `${completion}%` }} />
              </div>
              <div className="pr-skill-card__completion">
                <span>{t('progressPage.skills.completionLabel')}</span>
                <strong>{completion}%</strong>
              </div>
            </Card>
          )
        })}
      </div>
      <p className="pr-estimate">{t('progressPage.estimate')}</p>
    </section>
  )
}

const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

/** This week, Monday to Sunday, from the `week` summary (zero-filled days), whatever range the page shows. */
function ActivitySection({ onViewDetails }: { onViewDetails: () => void }) {
  const { t } = useT()
  // The weekly goal and the daily line follow the learner's study goals (or the defaults).
  const { goals } = useStudyGoals()
  const reduced = useReducedMotion()
  const colors = useTokenColors(['border', 'text-muted', 'surface-raised', 'text', 'success', 'success-soft'])
  const week = useProgressSummary('week').data
  // Every day Monday to Sunday keeps a column; days after today are drawn as a dim placeholder.
  const today = week ? todayIn(week.timezone) : ''
  const days = week ? weekDays(week.study.by_day, mondayOf(week.study.by_day[0]?.date ?? week.from ?? today), today) : []
  const data = days.map((d) => ({
    day: t(`progressPage.days.${WEEKDAY_KEYS[new Date(dayDate(d.date)).getDay()]}`),
    minutes: minutesOf(d.seconds),
    future: d.future,
  }))
  const total = data.reduce((sum, item) => sum + item.minutes, 0)
  const goalPercent = Math.min(100, Math.round((total / goals.weekly) * 100))

  return (
    <Card as="section" className="pr-card pr-activity" aria-labelledby="pr-activity-title">
      <div className="pr-card__head">
        <div>
          <h2 id="pr-activity-title">{t('progressPage.activity.title')}</h2>
          <p>{t('progressPage.activity.subtitle')}</p>
        </div>
        <div className="pr-activity__actions">
          <span className="pr-activity__total">
            <Activity size={17} aria-hidden="true" />
            {formatDuration(total, t)}
          </span>
        </div>
      </div>
      <div className="pr-activity__chart" aria-hidden="true">
        <ResponsiveContainer width="100%" height={185} initialDimension={{ width: 480, height: 185 }}>
          <BarChart accessibilityLayer={false} data={data} margin={{ top: 16, right: 6, bottom: 0, left: 6 }}>
            <CartesianGrid stroke={colors.border} vertical={false} />
            <XAxis dataKey="day" tick={{ fill: colors['text-muted'], fontSize: 12 }} tickLine={false} axisLine={{ stroke: colors.border }} />
            <Tooltip isAnimationActive={!reduced} contentStyle={tooltipStyle(colors)} formatter={(value) => formatDuration(Number(value), t)} />
            <ReferenceLine y={goals.daily} stroke={colors.success} strokeDasharray="5 5" />
            <Bar
              dataKey="minutes"
              fill={colors.success}
              background={(props: { index?: number; x?: number; y?: number; width?: number; height?: number }) => (
                <Rectangle
                  key={`bg-${props.index}`}
                  x={props.x}
                  y={props.y}
                  width={props.width}
                  height={props.height}
                  className={data[props.index ?? 0]?.future ? 'pr-activity__day pr-activity__day--future' : 'pr-activity__day'}
                  fill={colors['success-soft']}
                  fillOpacity={data[props.index ?? 0]?.future ? 0.35 : 1}
                  radius={5}
                />
              )}
              radius={[5, 5, 0, 0]}
              isAnimationActive={!reduced}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="visually-hidden">
        {t('progressPage.activity.chartSummary', { total: formatDuration(total, t), goal: formatDuration(goals.weekly, t) })}
      </p>
      <div className="pr-activity__goal">
        <div>
          <strong>{t('progressPage.activity.weeklyGoal')}</strong>
          <span>
            {formatDuration(total, t)} / {formatDuration(goals.weekly, t)}
          </span>
        </div>
        <div className="pr-progress-track" role="progressbar" aria-label={t('progressPage.activity.weeklyGoal')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={goalPercent}>
          <span style={{ width: `${goalPercent}%` }} />
        </div>
      </div>
      <div className="pr-activity__footer">
        <Button variant="link" size="sm" className="pr-action-link" onClick={onViewDetails}>
          {t('progressPage.activity.viewAllTitle')}
        </Button>
      </div>
    </Card>
  )
}

/** Course progress: there is no course API yet, so the card shows its empty state (no invented courses). */
function LearningSection({ onViewDetails }: { onViewDetails: () => void }) {
  const { t } = useT()
  return (
    <Card as="section" className="pr-card pr-courses" aria-labelledby="pr-courses-title">
      <div className="pr-card__head">
        <div>
          <h2 id="pr-courses-title">{t('progressPage.courses.title')}</h2>
          <p>{t('progressPage.courses.subtitle')}</p>
        </div>
        <Button variant="link" size="sm" className="pr-action-link" onClick={onViewDetails}>
          {t('progressPage.courses.viewDetails')}
        </Button>
      </div>
      <div className="pr-course-list">
        <p className="pr-empty">{t('progressPage.courses.empty')}</p>
      </div>
    </Card>
  )
}

function History({ data, onViewDetails }: { data: ProgressSummary; onViewDetails: () => void }) {
  const { t, formatDate, formatNumber } = useT()
  const rows = data.history.slice(0, HISTORY_ROWS)
  return (
    <Card as="section" className="pr-card pr-history" aria-labelledby="pr-history-title">
      <div className="pr-card__head">
        <div>
          <h2 id="pr-history-title">{t('progressPage.history.title')}</h2>
          <p>{t('progressPage.history.subtitle')}</p>
        </div>
        <Button variant="link" size="sm" className="pr-action-link" onClick={onViewDetails}>
          {t('progressPage.history.viewDetails')}
        </Button>
      </div>
      {rows.length === 0 ? (
        <div className="pr-empty">
          <p>{t('progressPage.history.empty')}</p>
          <Button to="/dashboard/library" variant="secondary" size="sm">
            {t('progressPage.history.browse')}
          </Button>
        </div>
      ) : (
        <>
          <div className="pr-table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('progressPage.history.assessment')}</th>
                  <th scope="col">{t('progressPage.history.date')}</th>
                  <th scope="col">{t('progressPage.history.score')}</th>
                  <th scope="col">{t('progressPage.history.band')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.attempt_id}>
                    <td>
                      <div className="pr-history__assessment">
                        <ResourceThumbnail imageUrl={row.exam.thumbnail_url} title={row.exam.title} />
                        <span>
                          {row.status === 'SUBMITTED' || row.status === 'EXPIRED' ? (
                            <Link to={`/dashboard/attempts/${encodeURIComponent(row.attempt_id)}/result`}>
                              <strong>{row.exam.title}</strong>
                            </Link>
                          ) : (
                            <strong>{row.exam.title}</strong>
                          )}
                          <span className="pr-history__type">
                            {t(MODE_KEY[row.mode])}
                            {row.exam.skill ? ` · ${t(SKILL_KEY[row.exam.skill])}` : ''} · {t(ATTEMPT_STATUS_KEY[row.status])}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td>{formatDate(row.submitted_at ?? row.started_at, { day: 'numeric', month: 'short' })}</td>
                    <td>{row.raw_score !== null && row.raw_max !== null ? `${formatNumber(row.raw_score)} / ${row.raw_max}` : '–'}</td>
                    <td>
                      <strong>{row.band !== null ? bandText(row.band) : '–'}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Estimate />
        </>
      )}
    </Card>
  )
}

/* ---------- Details dialog: activity, skills and the full test history ---------- */

type DetailTab = 'activity' | 'skills' | 'courses' | 'history' | 'practice'
const DETAIL_TABS: readonly DetailTab[] = ['activity', 'skills', 'courses', 'history', 'practice']
type ActivityRange = 'week' | 'month' | 'quarter' | 'year'
const ACTIVITY_RANGES: readonly ActivityRange[] = ['week', 'month', 'quarter', 'year']
/** The summary range behind each activity option (`all` holds up to 365 days of `by_day`). */
const ACTIVITY_SOURCE: Record<ActivityRange, ProgressRange> = { week: 'week', month: 'month', quarter: 'quarter', year: 'all' }
const HISTORY_PER_PAGE = 10

/** Study minutes per bar: days for a week or 30 days, weeks for a quarter, calendar months for a year. */
function activityBars(days: StudyDay[], range: ActivityRange, formatDate: (v: string, o: Intl.DateTimeFormatOptions) => string) {
  if (range === 'week') return days.map((d) => ({ label: formatDate(dayDate(d.date), { weekday: 'short' }), minutes: minutesOf(d.seconds) }))
  if (range === 'month') return days.map((d) => ({ label: formatDate(dayDate(d.date), { day: 'numeric' }), minutes: minutesOf(d.seconds) }))
  const groups = new Map<string, { label: string; seconds: number }>()
  days.forEach((d, i) => {
    const key = range === 'quarter' ? `w${Math.floor(i / 7)}` : d.date.slice(0, 7)
    const known = groups.get(key)
    if (known) known.seconds += d.seconds
    else
      groups.set(key, {
        label: range === 'quarter' ? formatDate(dayDate(d.date), { month: 'short', day: 'numeric' }) : formatDate(`${d.date.slice(0, 7)}-15T12:00:00`, { month: 'short' }),
        seconds: d.seconds,
      })
  })
  return [...groups.values()].map((g) => ({ label: g.label, minutes: minutesOf(g.seconds) }))
}

function ActivityHistoryPanel() {
  const { t, formatDate } = useT()
  const [range, setRange] = useState<ActivityRange>('year')
  const query = useProgressSummary(ACTIVITY_SOURCE[range])
  const reduced = useReducedMotion()
  const colors = useTokenColors(['border', 'text-muted', 'surface-raised', 'text', 'success'])
  const chartData = query.data ? activityBars(query.data.study.by_day, range, formatDate) : []
  const total = chartData.reduce((sum, point) => sum + point.minutes, 0)

  return (
    <section className="pr-details-panel" aria-labelledby="pr-activity-history-title">
      <div className="pr-details-panel__head">
        <div>
          <h3 id="pr-activity-history-title">{t('progressPage.details.activityTitle')}</h3>
          <p>{t('progressPage.details.activityDescription')}</p>
        </div>
        {query.data && <strong>{formatDuration(total, t)}</strong>}
      </div>
      <div className="pr-activity-filters">
        <label>
          <span>{t('progressPage.activity.filters.range')}</span>
          <select
            value={range}
            onChange={(event) => {
              const next = ACTIVITY_RANGES.find((r) => r === event.currentTarget.value)
              if (next) setRange(next)
            }}
          >
            {ACTIVITY_RANGES.map((item) => (
              <option key={item} value={item}>
                {t(`progressPage.activity.filters.ranges.${item}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {query.isPending ? (
        <Skeleton variant="card" />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : total === 0 ? (
        <p className="pr-empty">{t('progressPage.activity.empty')}</p>
      ) : (
        <>
          <div className="pr-details-chart" aria-hidden="true">
            <ResponsiveContainer width="100%" height={260} initialDimension={{ width: 760, height: 260 }}>
              <BarChart accessibilityLayer={false} data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={range === 'month' ? '35%' : '24%'}>
                <CartesianGrid stroke={colors.border} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: colors['text-muted'], fontSize: 10 }} tickLine={false} axisLine={{ stroke: colors.border }} interval="preserveStartEnd" />
                <Tooltip
                  isAnimationActive={!reduced}
                  cursor={{ fill: colors.success, fillOpacity: 0.12, stroke: colors.success, strokeOpacity: 0.2 }}
                  contentStyle={tooltipStyle(colors)}
                  formatter={(value) => [formatDuration(Number(value), t), t('progressPage.details.studyTime')]}
                />
                <Bar
                  dataKey="minutes"
                  name={t('progressPage.details.studyTime')}
                  fill={colors.success}
                  radius={[5, 5, 0, 0]}
                  maxBarSize={range === 'month' ? 8 : range === 'week' ? 24 : 18}
                  isAnimationActive={!reduced}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="visually-hidden">{t('progressPage.details.activitySummary', { total: formatDuration(total, t), count: chartData.length })}</p>
        </>
      )}
    </section>
  )
}

function SkillDetailsPanel({ skills }: { skills: SkillProgress[] }) {
  const { t, formatDate, formatNumber } = useT()
  const { user } = useAuth()
  const target = user?.learning_goals?.target_band ?? null
  const reduced = useReducedMotion()
  const colors = useTokenColors(['border', 'text-muted', 'surface-raised', 'text', 'success', 'info', 'warning', 'error'])
  const withBands = SKILLS.filter((skill) => skills.some((s) => s.skill === skill && s.trend.some((p) => p.band !== null)))
  const hasHistory = withBands.length > 0
  // Without any band estimate the chart still shows its axes and legend, with one empty (zero) group.
  const chartSkills = hasHistory ? withBands : SKILLS
  // One row per day with a band estimate, one column per skill.
  const dates = [...new Set(skills.flatMap((s) => s.trend.filter((p) => p.band !== null).map((p) => p.date)))].sort()
  const historyData: Record<string, string | number | null>[] = hasHistory
    ? dates.map((date) => {
        const row: Record<string, string | number | null> = { label: formatDate(dayDate(date), { day: 'numeric', month: 'short' }) }
        for (const s of skills) row[s.skill] = s.trend.find((p) => p.date === date)?.band ?? null
        return row
      })
    : [{ label: '–', ...Object.fromEntries(SKILLS.map((skill) => [skill, 0])) }]

  return (
    <section className="pr-details-panel" aria-labelledby="pr-skill-details-title">
      <div className="pr-details-panel__head">
        <div>
          <h3 id="pr-skill-details-title">{t('progressPage.skills.title')}</h3>
          <p>{t('progressPage.details.skillsDescription')}</p>
        </div>
      </div>
      <div className="pr-details-skills">
        {SKILLS.map((skill) => {
          const name = t(SKILL_KEY[skill])
          const { s, current, hasData, change, completion } = skillView(skills, skill, target)
          const review = hasData && target !== null && current !== null && current >= target ? 'achieved' : change !== null && change > 0 ? 'improving' : 'focus'
          const ReviewIcon = review === 'achieved' ? Trophy : review === 'improving' ? ArrowUpRight : Activity
          return (
            <article className={`pr-details-skill pr-details-skill--${skill.toLowerCase()}`} key={skill}>
              <div className="pr-details-skill__head">
                <strong>{name}</strong>
                <span>
                  {t('progressPage.skills.target')}: {target !== null ? bandText(target) : '–'}
                </span>
              </div>
              <div className="pr-details-skill__score">
                <strong>{current !== null ? bandText(current) : '–'}</strong>
                <Delta value={change} digits={1} />
              </div>
              <div
                className="pr-progress-track"
                role="progressbar"
                aria-label={t('progressPage.skills.completion', { skill: name })}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={completion}
              >
                <span style={{ width: `${completion}%` }} />
              </div>
              <span className="pr-details-skill__completion">
                {t('progressPage.skills.completionLabel')} · {completion}%
              </span>
              {hasData && s?.average_accuracy != null && (
                <span className="pr-details-skill__completion">
                  {t('progressPage.skills.accuracy', { value: formatNumber(s.average_accuracy, { style: 'percent', maximumFractionDigits: 0 }) })}
                </span>
              )}
              {hasData && (
                <div className={`pr-details-skill__review pr-details-skill__review--${review}`}>
                  <ReviewIcon size={15} aria-hidden="true" />
                  <span>{t(`progressPage.details.skillReviews.${review}`)}</span>
                </div>
              )}
            </article>
          )
        })}
      </div>
      <figure className="pr-skill-history" aria-labelledby="pr-skill-history-title">
        <figcaption id="pr-skill-history-title">{t('progressPage.skills.historyTitle')}</figcaption>
        <div className="pr-skill-history-chart" aria-hidden="true">
          <ResponsiveContainer width="100%" height={240} initialDimension={{ width: 760, height: 240 }}>
            <BarChart accessibilityLayer={false} data={historyData} margin={{ top: 8, right: 12, bottom: 0, left: -14 }} barCategoryGap="22%" barGap={3}>
              <CartesianGrid stroke={colors.border} vertical={false} />
              <XAxis dataKey="label" tick={{ fill: colors['text-muted'], fontSize: 10 }} tickLine={false} axisLine={{ stroke: colors.border }} interval="preserveStartEnd" />
              <YAxis domain={[0, 9]} ticks={[0, 3, 4, 5, 6, 7, 8, 9]} tick={{ fill: colors['text-muted'], fontSize: 10 }} tickLine={false} axisLine={false} />
              <Tooltip
                isAnimationActive={!reduced}
                contentStyle={tooltipStyle(colors)}
                formatter={(value, name) => [typeof value === 'number' ? bandText(value) : String(value), name]}
              />
              {chartSkills.map((skill) => (
                <Bar key={skill} dataKey={skill} name={t(SKILL_KEY[skill])} fill={colors[SKILL_TOKEN[skill]]} maxBarSize={12} radius={[3, 3, 0, 0]} isAnimationActive={!reduced} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="pr-skill-history-legend" aria-hidden="true">
          {chartSkills.map((skill) => (
            <span className="pr-skill-history-legend__item" key={skill}>
              <i style={{ borderColor: colors[SKILL_TOKEN[skill]] }} />
              {t(SKILL_KEY[skill])}
            </span>
          ))}
        </div>
        <p className="visually-hidden">
          {withBands
            .map((skill) => {
              const points = (skills.find((s) => s.skill === skill)?.trend ?? []).filter((p): p is typeof p & { band: number } => p.band !== null)
              return t('progressPage.performance.summaryItem', {
                topic: t(SKILL_KEY[skill]),
                start: bandText(points[0]?.band ?? 0),
                current: bandText(points[points.length - 1]?.band ?? 0),
              })
            })
            .join(' ')}
        </p>
      </figure>
      <Estimate />
    </section>
  )
}

/** Courses tab: no course API yet, so both groups show their empty state. */
function CourseDetailsPanel() {
  const { t } = useT()
  return (
    <section className="pr-details-panel" aria-labelledby="pr-course-details-title">
      <div className="pr-details-panel__head">
        <div>
          <h3 id="pr-course-details-title">{t('progressPage.courses.title')}</h3>
          <p>{t('progressPage.details.coursesDescription')}</p>
        </div>
      </div>
      <div className="pr-course-detail-group">
        <h4>{t('progressPage.courses.inProgress')}</h4>
        <p className="pr-empty">{t('progressPage.courses.empty')}</p>
      </div>
      <div className="pr-course-detail-group">
        <div className="pr-course-detail-group__head">
          <h4>{t('progressPage.courses.completedCourses')}</h4>
          <span>{t('progressPage.courses.achievements')}</span>
        </div>
        <p className="pr-empty">{t('progressPage.courses.noCompleted')}</p>
      </div>
    </section>
  )
}

/** Band text of an attempt: its band, or one per skill for a full mock. */
function attemptBand(a: AttemptSummary, t: (key: 'exam.history.skillBand', vars: Record<string, string>) => string, skillName: (s: ExamSkill) => string): string {
  if (a.score?.band != null) return bandText(a.score.band)
  const bands = (a.score?.bands ?? []).filter((b) => b.band !== null)
  return bands.length === 0 ? '–' : bands.map((b) => t('exam.history.skillBand', { skill: skillName(b.skill), band: bandText(b.band ?? 0) })).join(', ')
}

/** Every attempt, newest first, from `GET /attempts` (the summary carries only the newest ones). */
function HistoryPanel() {
  const { t, formatDate, formatNumber } = useT()
  const [page, setPage] = useState(1)
  const query = useAttemptHistory({ page, per_page: HISTORY_PER_PAGE })
  const rows = query.data?.data ?? []
  const lastPage = query.data?.meta.last_page ?? 1
  return (
    <section className="pr-details-panel pr-history pr-history--dialog" aria-labelledby="pr-history-all-title">
      <div className="pr-details-panel__head">
        <div>
          <h3 id="pr-history-all-title">{t('progressPage.history.title')}</h3>
          <p>{t('progressPage.details.historyDescription')}</p>
        </div>
      </div>
      {query.isPending ? (
        <Skeleton variant="card" />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : rows.length === 0 ? (
        <div className="pr-empty">
          <p>{t('progressPage.details.historyEmpty')}</p>
          <Button to="/dashboard/library" variant="secondary" size="sm">
            {t('progressPage.history.browse')}
          </Button>
        </div>
      ) : (
        <>
          <div className="pr-table-scroll pr-table-scroll--dialog">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('progressPage.history.assessment')}</th>
                  <th scope="col">{t('progressPage.history.date')}</th>
                  <th scope="col">{t('progressPage.history.score')}</th>
                  <th scope="col">{t('progressPage.history.band')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <div className="pr-history__assessment">
                        <ResourceThumbnail imageUrl={null} title={a.exam.title} />
                        <span>
                          {a.result_status === 'COMPLETE' && (a.status === 'SUBMITTED' || a.status === 'EXPIRED') ? (
                            <Link to={`/dashboard/attempts/${encodeURIComponent(a.id)}/result`}>
                              <strong>{a.exam.title}</strong>
                            </Link>
                          ) : (
                            <strong>{a.exam.title}</strong>
                          )}
                          <span className="pr-history__type">
                            {t(MODE_KEY[a.mode])} · {t(ATTEMPT_STATUS_KEY[a.status])}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td>{formatDate(a.submitted_at ?? a.started_at, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                    <td>{a.score ? `${formatNumber(a.score.raw_score)} / ${a.score.raw_max}` : '–'}</td>
                    <td>
                      <strong>{attemptBand(a, t, (s) => t(SKILL_KEY[s]))}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lastPage > 1 && (
            <nav className="lib-pager" aria-label={t('common.pagination')}>
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                {t('common.previous')}
              </Button>
              <span>{t('common.pageOf', { page, count: lastPage })}</span>
              <Button variant="secondary" size="sm" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>
                {t('common.next')}
              </Button>
            </nav>
          )}
          <Estimate />
        </>
      )}
    </section>
  )
}

/** Activity, Skills and History behind the "view details" links. Skills shows the range the page is on. */
function ProgressDetailsDialog({
  tab,
  skills,
  onClose,
  onTabChange,
}: {
  tab: DetailTab | null
  skills: SkillProgress[]
  onClose: () => void
  onTabChange: (tab: DetailTab) => void
}) {
  const { t } = useT()
  const selectedTabRef = useRef<HTMLButtonElement>(null)
  return (
    <Modal open={tab !== null} onClose={onClose} title={t('progressPage.details.title')} size="lg" className="pr-details-modal" initialFocusRef={selectedTabRef}>
      {tab && (
        <>
          <Tabs
            tabs={DETAIL_TABS.map((id) => ({ id, label: t(`progressPage.details.tabs.${id}`) }))}
            value={tab}
            onChange={(id) => {
              const next = DETAIL_TABS.find((item) => item === id)
              if (next) onTabChange(next)
            }}
            ariaLabel={t('progressPage.details.tabsLabel')}
            idPrefix="progress-details"
            selectedTabRef={selectedTabRef}
          />
          <TabPanel idPrefix="progress-details" id={tab}>
            {tab === 'activity' && <ActivityHistoryPanel />}
            {tab === 'skills' && <SkillDetailsPanel skills={skills} />}
            {tab === 'courses' && <CourseDetailsPanel />}
            {tab === 'history' && <HistoryPanel />}
            {tab === 'practice' && <PracticeDetailsPanel />}
          </TabPanel>
        </>
      )}
    </Modal>
  )
}

/** Learner progress from `GET /progress/summary`: overview, band trend, skills, daily activity and test history. */
export default function ProgressPage() {
  const { t } = useT()
  const [range, setRange] = useState<ProgressRange>('month')
  const query = useProgressSummary(range)
  const data = query.data
  const [detailTab, setDetailTab] = useState<DetailTab | null>(null)
  const target = useAuth().user?.learning_goals?.target_band ?? null

  return (
    <div className="pr-page">
      <Seo title={t('progressPage.seoTitle')} noindex canonicalPath={false} />
      <h1 className="visually-hidden">{t('progressPage.seoTitle')}</h1>
      <section className="pr-section" aria-labelledby="pr-overview-title">
        <div className="pr-section__head">
          <h2 id="pr-overview-title">{t('progressPage.overview.title')}</h2>
          <label className="pr-range">
            <span>{t('progressPage.overview.timeRange')}</span>
            <span className="pr-range__select">
              <select
                value={range}
                onChange={(event) => {
                  const next = RANGES.find((r) => r === event.currentTarget.value)
                  if (next) setRange(next)
                }}
              >
                {RANGES.map((item) => (
                  <option key={item} value={item}>
                    {t(`progressPage.ranges.${item}`)}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} aria-hidden="true" />
            </span>
          </label>
        </div>
        {query.isPending ? (
          <div className="pr-overview-grid" role="status">
            <span className="visually-hidden">{t('common.loading')}</span>
            <Skeleton variant="card" />
            <Skeleton variant="card" />
            <Skeleton variant="card" />
          </div>
        ) : query.isError ? (
          <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        ) : (
          data && <Overview data={data} />
        )}
      </section>
      {data && (
        <>
          <PerformanceSection key={range} skills={data.skills} target={target} />
          <SkillsSection skills={data.skills} target={target} onViewDetails={() => setDetailTab('skills')} />
          <PracticeSection onViewDetails={() => setDetailTab('practice')} />
          <div className="pr-lower-grid">
            <ActivitySection onViewDetails={() => setDetailTab('activity')} />
            <LearningSection onViewDetails={() => setDetailTab('courses')} />
          </div>
          <History data={data} onViewDetails={() => setDetailTab('history')} />
        </>
      )}
      <ProgressDetailsDialog tab={detailTab} skills={data?.skills ?? []} onClose={() => setDetailTab(null)} onTabChange={setDetailTab} />
    </div>
  )
}
