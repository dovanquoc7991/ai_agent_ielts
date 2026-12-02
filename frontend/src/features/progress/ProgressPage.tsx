import { useMemo, useRef, useState } from 'react'
import { Activity, ArrowDownRight, ArrowUpRight, BookOpen, ChevronDown, Headphones, Mic2, PenLine, Trophy } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { cx } from '../../components/ui/cx'
import { Emoji } from '../../components/ui/Emoji'
import { Modal } from '../../components/ui/Modal'
import { TabPanel, Tabs } from '../../components/ui/Tabs'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { Seo } from '../../seo'
import { useReducedMotion } from '../../theme/useReducedMotion'
import { useTokenColors } from '../dashboard/charts/useTokenColors'
import { bandText, daysFromNow } from '../dashboard/format'
import { formatDuration } from '../library/libraryUtils'
import { ResourceThumbnail } from '../library/ResourceThumbnail'
import {
  ACTIVITY_HISTORY_BY_MONTH,
  ACTIVITY_HISTORY_BY_WEEK,
  ACTIVITY_BY_DAY,
  ACTIVITY_RANGES,
  COURSE_PROGRESS,
  DAILY_STUDY_GOAL_MINUTES,
  OVERVIEW_BY_RANGE,
  PERFORMANCE_HISTORY,
  PROGRESS_RANGES,
  SKILL_PROGRESS,
  TEST_HISTORY,
  WEEKLY_STUDY_GOAL_MINUTES,
  type ActivityRange,
  type PerformanceTopic,
  type ProgressRange,
  type SkillTopic,
} from './progressData'
import './progress.css'

type PerformanceColorToken = 'accent' | 'success' | 'info' | 'warning' | 'error'
type PerformanceChartSeries = {
  key: PerformanceTopic | 'target'
  name: string
  token: PerformanceColorToken | 'text-faint'
}

const SERIES: readonly { key: PerformanceTopic; labelKey: MessageKey; token: PerformanceColorToken }[] = [
  { key: 'overall', labelKey: 'progressPage.topics.overall', token: 'accent' },
  { key: 'listening', labelKey: 'progressPage.topics.listening', token: 'success' },
  { key: 'reading', labelKey: 'progressPage.topics.reading', token: 'info' },
  { key: 'writing', labelKey: 'progressPage.topics.writing', token: 'warning' },
  { key: 'speaking', labelKey: 'progressPage.topics.speaking', token: 'error' },
]

const SKILL_ICONS: Record<SkillTopic, typeof Headphones> = {
  listening: Headphones,
  reading: BookOpen,
  writing: PenLine,
  speaking: Mic2,
}

function ProgressDelta({ value }: { value: number | null }) {
  const { t } = useT()
  if (value === null) return <span className="pr-delta pr-delta--muted">{t('progressPage.overview.noComparison')}</span>
  const up = value > 0
  const down = value < 0
  const Icon = up ? ArrowUpRight : ArrowDownRight
  const formattedValue = Number.isInteger(Math.abs(value)) ? String(Math.abs(value)) : Math.abs(value).toFixed(1)
  const label =
    value === 0
      ? t('progressPage.skills.noChange')
      : t(up ? 'progressPage.overview.increase' : 'progressPage.overview.decrease', { value: formattedValue })
  return (
    <span className={cx('pr-delta', up && 'pr-delta--up', down && 'pr-delta--down')}>
      {value !== 0 && <Icon size={14} aria-hidden="true" />}
      {label}
    </span>
  )
}

function OverviewSection() {
  const { t } = useT()
  const [range, setRange] = useState<ProgressRange>('month')
  const data = OVERVIEW_BY_RANGE[range]
  const latest = TEST_HISTORY[0].overall
  const previous = TEST_HISTORY[1].overall
  const studyChangeText =
    data.studyChange === null
      ? t('progressPage.overview.noComparison')
      : t('progressPage.overview.percentChange', { value: data.studyChange })

  return (
    <section className="pr-section" aria-labelledby="pr-overview-title">
      <div className="pr-section__head">
        <h2 id="pr-overview-title">{t('progressPage.overview.title')}</h2>
        <label className="pr-range">
          <span>{t('progressPage.overview.timeRange')}</span>
          <span className="pr-range__select">
            <select
              aria-label={t('progressPage.overview.timeRange')}
              value={range}
              onChange={(event) => setRange(event.currentTarget.value as ProgressRange)}
            >
              {PROGRESS_RANGES.map((item) => (
                <option key={item} value={item}>
                  {t(`progressPage.ranges.${item}`)}
                </option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </span>
        </label>
      </div>
      <div className="pr-overview-grid">
        <Card className="pr-card pr-stat pr-stat--tests">
          <span className="pr-stat__icon" aria-hidden="true"><Emoji name="scroll" size={40} /></span>
          <span className="pr-stat__label">{t('progressPage.overview.tests')}</span>
          <strong className="pr-stat__value">{data.tests}</strong>
          <span className="pr-stat__foot">
            <ProgressDelta value={data.testsChange} />
            <span>{t('progressPage.overview.vsPreviousPeriod')}</span>
          </span>
        </Card>
        <Card className="pr-card pr-stat pr-stat--band">
          <span className="pr-stat__icon" aria-hidden="true"><Emoji name="trophy" size={40} /></span>
          <span className="pr-stat__label">{t('progressPage.overview.latestBand')}</span>
          <strong className="pr-stat__value">{bandText(latest)}</strong>
          <span className="pr-stat__foot">
            <ProgressDelta value={latest - previous} />
            <span>{t('progressPage.overview.vsPreviousTest', { band: bandText(previous) })}</span>
          </span>
        </Card>
        <Card className="pr-card pr-stat pr-stat--study">
          <span className="pr-stat__icon" aria-hidden="true"><Emoji name="stopwatch" size={40} /></span>
          <span className="pr-stat__label">{t('progressPage.overview.studyTime')}</span>
          <strong className="pr-stat__value">{formatDuration(data.studyMinutes, t)}</strong>
          <span className="pr-stat__foot">
            <span className={cx('pr-delta', data.studyChange !== null && data.studyChange > 0 && 'pr-delta--up')}>
              {studyChangeText}
            </span>
            <span>{t('progressPage.overview.vsPreviousPeriod')}</span>
          </span>
        </Card>
      </div>
    </section>
  )
}

function PerformanceSection({
  selected,
  setSelected,
  showTarget,
  setShowTarget,
}: {
  selected: PerformanceTopic
  setSelected: (topic: PerformanceTopic) => void
  showTarget: boolean
  setShowTarget: (show: boolean) => void
}) {
  const { t, formatDate } = useT()
  const chartData = useMemo(
    () =>
      PERFORMANCE_HISTORY.map((point, index) => ({
        ...point,
        label: formatDate(daysFromNow(-(PERFORMANCE_HISTORY.length - index - 1) * 30), { month: 'short' }),
      })),
    [formatDate],
  )
  const activeTopic = SERIES.find((item) => item.key === selected) ?? SERIES[0]
  const chartSeries: PerformanceChartSeries[] = [
    { key: activeTopic.key, name: t(activeTopic.labelKey), token: activeTopic.token },
  ]
  if (showTarget) chartSeries.push({ key: 'target', name: t('progressPage.topics.target'), token: 'text-faint' })
  const start = PERFORMANCE_HISTORY[0]
  const latest = PERFORMANCE_HISTORY[PERFORMANCE_HISTORY.length - 1]
  const summary = chartSeries
    .map((item) =>
      t('progressPage.performance.summaryItem', {
        topic: item.name,
        start: bandText(start[item.key]),
        current: bandText(latest[item.key]),
      }),
    )
    .join(' ')

  return (
    <Card as="section" className="pr-card pr-performance" aria-labelledby="pr-performance-title">
      <div className="pr-card__head">
        <div>
          <h2 id="pr-performance-title">{t('progressPage.performance.title')}</h2>
          <p>{t('progressPage.performance.subtitle')}</p>
        </div>
        <Badge tone="neutral">{t('progressPage.sampleData')}</Badge>
      </div>
      <div className="pr-performance__layout">
        <div className="pr-performance__chart">
          <label className="pr-target-switch">
            <span>{t('progressPage.topics.target')}</span>
            <input
              type="checkbox"
              role="switch"
              aria-label={t('progressPage.topics.target')}
              checked={showTarget}
              onChange={(event) => setShowTarget(event.currentTarget.checked)}
            />
            <span className="pr-target-switch__track" aria-hidden="true"><span /></span>
          </label>
          <div className="pr-chart-wrap">
            <PerformanceChart data={chartData} series={chartSeries} summary={summary} />
          </div>
        </div>
        <div className="pr-performance__sidebar">
          <div className="pr-topic-options" role="radiogroup" aria-label={t('progressPage.performance.selectTopics')}>
            {SERIES.map((item) => {
              const checked = selected === item.key
              const current = latest[item.key]
              const change = current - start[item.key]
              return (
                <label
                  key={item.key}
                  className={cx('pr-topic-option', checked && 'is-selected', `pr-topic-option--${item.key}`)}
                >
                  <input
                    type="radio"
                    name="progress-performance-topic"
                    value={item.key}
                    checked={checked}
                    onChange={() => setSelected(item.key)}
                  />
                  <span className="pr-topic-option__label">{t(item.labelKey)}</span>
                  <strong>{bandText(current)}</strong>
                  <ProgressDelta value={change} />
                </label>
              )
            })}
          </div>
        </div>
      </div>
    </Card>
  )
}

function PerformanceChart({
  data,
  series,
  summary,
}: {
  data: ({ label: string } & Record<string, number | string>)[]
  series: PerformanceChartSeries[]
  summary: string
}) {
  const { t } = useT()
  const reduced = useReducedMotion()
  const colors = useTokenColors([
    'border',
    'text-muted',
    'surface-raised',
    'text',
    ...series.map((item) => item.token),
  ])
  const ticks = [3, 4, 5, 6, 7, 8, 9]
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
            <XAxis
              dataKey="label"
              tick={{ fill: colors['text-muted'], fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: colors.border }}
              interval="preserveStartEnd"
            />
            <YAxis
              domain={[3, 9]}
              ticks={ticks}
              tick={{ fill: colors['text-muted'], fontSize: 12 }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              isAnimationActive={!reduced}
              contentStyle={{
                background: colors['surface-raised'],
                border: `1px solid ${colors.border}`,
                borderRadius: 8,
                color: colors.text,
              }}
              labelStyle={{ color: colors.text }}
              formatter={(value, name) => [typeof value === 'number' ? bandText(value) : value, name]}
            />
            {series.map((item) =>
              item.key === 'target' ? (
                <Line
                  key={item.key}
                  type="monotone"
                  dataKey={item.key}
                  name={item.name}
                  stroke={colors[item.token]}
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  dot={false}
                  activeDot={false}
                  isAnimationActive={!reduced}
                />
              ) : (
                <Area
                  key={item.key}
                  type="monotone"
                  dataKey={item.key}
                  name={item.name}
                  stroke={colors[item.token]}
                  strokeWidth={item.key === 'overall' ? 3 : 2}
                  fill={`url(#pr-fill-${item.key})`}
                  dot={false}
                  activeDot={false}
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

function SkillsSection({ onViewDetails }: { onViewDetails: () => void }) {
  const { t } = useT()
  return (
    <section className="pr-section" aria-labelledby="pr-skills-title">
      <div className="pr-section__head">
        <h2 id="pr-skills-title">{t('progressPage.skills.title')}</h2>
        <Button variant="link" size="sm" className="pr-action-link" onClick={onViewDetails}>
          {t('progressPage.skills.viewDetails')}
        </Button>
      </div>
      <div className="pr-skills-grid">
        {SKILL_PROGRESS.map(({ skill, current, change, target }) => {
          const Icon = SKILL_ICONS[skill]
          const completion = Math.min(100, Math.round((current / target) * 100))
          return (
            <Card className={`pr-card pr-skill-card pr-skill-card--${skill}`} key={skill}>
              <div className="pr-skill-card__head">
                <span className="pr-skill-card__icon" aria-hidden="true"><Icon size={18} /></span>
                <h3>{t(`progressPage.topics.${skill}`)}</h3>
              </div>
              <div className="pr-skill-card__score">
                <strong>{bandText(current)}</strong>
                <ProgressDelta value={change} />
              </div>
              <div className="pr-skill-card__meta">
                <span>{t('progressPage.skills.target')}</span>
                <strong>{bandText(target)}</strong>
              </div>
              <div
                className="pr-progress-track"
                role="progressbar"
                aria-label={t('progressPage.skills.completion', { skill: t(`progressPage.topics.${skill}`) })}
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
    </section>
  )
}

function ActivitySection({ onViewDetails }: { onViewDetails: () => void }) {
  const { t } = useT()
  const reduced = useReducedMotion()
  const colors = useTokenColors(['border', 'text-muted', 'surface-raised', 'text', 'success', 'success-soft'])
  const data = ACTIVITY_BY_DAY.map(({ dayKey, minutes }) => ({ day: t(dayKey), minutes }))
  const total = ACTIVITY_BY_DAY.reduce((sum, item) => sum + item.minutes, 0)
  const goalPercent = Math.min(100, Math.round((total / WEEKLY_STUDY_GOAL_MINUTES) * 100))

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
            <XAxis
              dataKey="day"
              tick={{ fill: colors['text-muted'], fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: colors.border }}
            />
            <Tooltip
              isAnimationActive={!reduced}
              contentStyle={{
                background: colors['surface-raised'],
                border: `1px solid ${colors.border}`,
                borderRadius: 8,
                color: colors.text,
              }}
              formatter={(value) => formatDuration(Number(value), t)}
            />
            <ReferenceLine
              y={DAILY_STUDY_GOAL_MINUTES}
              stroke={colors.success}
              strokeDasharray="5 5"
            />
            <Bar dataKey="minutes" fill={colors.success} background={{ fill: colors['success-soft'], radius: 5 }} radius={[5, 5, 0, 0]} isAnimationActive={!reduced} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="visually-hidden">
        {t('progressPage.activity.chartSummary', {
          total: formatDuration(total, t),
          goal: formatDuration(WEEKLY_STUDY_GOAL_MINUTES, t),
        })}
      </p>
      <div className="pr-activity__goal">
        <div>
          <strong>{t('progressPage.activity.weeklyGoal')}</strong>
          <span>
            {formatDuration(total, t)} / {formatDuration(WEEKLY_STUDY_GOAL_MINUTES, t)}
          </span>
        </div>
        <div
          className="pr-progress-track"
          role="progressbar"
          aria-label={t('progressPage.activity.weeklyGoal')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={goalPercent}
        >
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
        {COURSE_PROGRESS.slice(0, 3).map(({ nameKey, resourceId, completedLessons, lessonCount, status }) => {
          const percent = Math.round((completedLessons / lessonCount) * 100)
          return (
            <article className="pr-course" key={nameKey}>
              <ResourceThumbnail resourceId={resourceId} />
              <div className="pr-course__content">
                <div className="pr-course__heading">
                  <h3>{t(nameKey)}</h3>
                  <span>{t('progressPage.courses.lessonCount', { completed: completedLessons, total: lessonCount })}</span>
                </div>
                <div
                  className="pr-progress-track"
                  role="progressbar"
                  aria-label={t('progressPage.courses.courseProgress', { course: t(nameKey) })}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                >
                  <span style={{ width: `${percent}%` }} />
                </div>
                <span className="pr-course__percent">
                  {t(status === 'completed' ? 'progressPage.courses.completed' : 'progressPage.courses.complete', {
                    percent,
                  })}
                </span>
              </div>
            </article>
          )
        })}
      </div>
    </Card>
  )
}

function TestHistorySection({
  onViewDetails,
  showAll = false,
}: {
  onViewDetails?: () => void
  showAll?: boolean
}) {
  const { t, formatDate } = useT()
  const history = showAll ? TEST_HISTORY : TEST_HISTORY.slice(0, 3)
  return (
    <Card
      as="section"
      className={cx('pr-card pr-history', showAll && 'pr-history--dialog')}
      aria-labelledby="pr-history-title"
    >
      <div className="pr-card__head">
        <div>
          <h2 id="pr-history-title">{t('progressPage.history.title')}</h2>
          <p>{t('progressPage.history.subtitle')}</p>
        </div>
        {!showAll && onViewDetails && (
          <Button variant="link" size="sm" className="pr-action-link" onClick={onViewDetails}>
            {t('progressPage.history.viewDetails')}
          </Button>
        )}
      </div>
      <div className={cx('pr-table-scroll', showAll && 'pr-table-scroll--dialog')}>
        <table>
          <thead>
            <tr>
              <th scope="col">{t('progressPage.history.assessment')}</th>
              <th scope="col">{t('progressPage.history.date')}</th>
              <th scope="col">{t('progressPage.history.overallBand')}</th>
            </tr>
          </thead>
          <tbody>
            {history.map(({ title, typeKey, resourceId, daysAgo, overall, change }) => (
              <tr key={title}>
                <td>
                  <div className="pr-history__assessment">
                    <ResourceThumbnail resourceId={resourceId} />
                    <span>
                      <strong>{title}</strong>
                      <span className="pr-history__type">{t(typeKey)}</span>
                    </span>
                  </div>
                </td>
                <td>{formatDate(daysFromNow(-daysAgo), { day: 'numeric', month: 'short' })}</td>
                <td>
                  <strong>{bandText(overall)}</strong>
                  {change !== null && (
                    <span className="pr-history__change">
                      {t(
                        change > 0
                          ? 'progressPage.history.improved'
                          : change < 0
                            ? 'progressPage.history.declined'
                            : 'progressPage.history.same',
                        { value: Math.abs(change) },
                      )}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

type DetailTab = 'activity' | 'skills' | 'courses' | 'history'

const DETAIL_TABS: readonly { id: DetailTab; labelKey: MessageKey }[] = [
  { id: 'activity', labelKey: 'progressPage.details.tabs.activity' },
  { id: 'skills', labelKey: 'progressPage.details.tabs.skills' },
  { id: 'courses', labelKey: 'progressPage.details.tabs.courses' },
  { id: 'history', labelKey: 'progressPage.details.tabs.history' },
]

function ActivityHistoryPanel() {
  const [range, setRange] = useState<ActivityRange>('year')
  const { t, formatDate } = useT()
  const reduced = useReducedMotion()
  const colors = useTokenColors(['border', 'text-muted', 'surface-raised', 'text', 'success'])
  const chartData = (() => {
    if (range === 'week') {
      return ACTIVITY_BY_DAY.map(({ dayKey, minutes }) => ({ label: t(dayKey), minutes }))
    }

    if (range === 'month') {
      return Array.from({ length: 30 }, (_, index) => {
        const minutes = Math.round(ACTIVITY_BY_DAY[(index + 2) % ACTIVITY_BY_DAY.length].minutes * 0.83)
        return {
          label: formatDate(daysFromNow(index - 29), { day: 'numeric' }),
          minutes,
        }
      })
    }

    if (range === 'quarter') {
      return ACTIVITY_HISTORY_BY_WEEK.map((minutes, index) => {
        return {
          label: formatDate(daysFromNow((index - (ACTIVITY_HISTORY_BY_WEEK.length - 1)) * 7), {
            month: 'short',
            day: 'numeric',
          }),
          minutes,
        }
      })
    }

    return ACTIVITY_HISTORY_BY_MONTH.map((minutes, index) => {
      return {
        label: formatDate(daysFromNow((index - (ACTIVITY_HISTORY_BY_MONTH.length - 1)) * 30), { month: 'short' }),
        minutes,
      }
    })
  })()
  const total = chartData.reduce((sum, point) => sum + point.minutes, 0)

  return (
    <section className="pr-details-panel" aria-labelledby="pr-activity-history-title">
      <div className="pr-details-panel__head">
        <div>
          <h3 id="pr-activity-history-title">{t('progressPage.details.activityTitle')}</h3>
          <p>{t('progressPage.details.activityDescription')}</p>
        </div>
        <strong>{formatDuration(total, t)}</strong>
      </div>
      <div className="pr-activity-filters">
        <label>
          <span>{t('progressPage.activity.filters.range')}</span>
          <select
            aria-label={t('progressPage.activity.filters.range')}
            value={range}
            onChange={(event) => setRange(event.currentTarget.value as ActivityRange)}
          >
            {ACTIVITY_RANGES.map((item) => (
              <option key={item} value={item}>{t(`progressPage.activity.filters.ranges.${item}`)}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="pr-details-chart" aria-hidden="true">
        <ResponsiveContainer width="100%" height={260} initialDimension={{ width: 760, height: 260 }}>
          <BarChart
            accessibilityLayer={false}
            data={chartData}
            margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
            barCategoryGap={range === 'month' ? '35%' : '24%'}
          >
            <CartesianGrid stroke={colors.border} vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: colors['text-muted'], fontSize: 10 }}
              tickLine={false}
              axisLine={{ stroke: colors.border }}
              interval="preserveStartEnd"
            />
            <Tooltip
              isAnimationActive={!reduced}
              cursor={{
                fill: colors.success,
                fillOpacity: 0.12,
                stroke: colors.success,
                strokeOpacity: 0.2,
              }}
              contentStyle={{
                background: colors['surface-raised'],
                border: `1px solid ${colors.border}`,
                borderRadius: 8,
                color: colors.text,
              }}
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
      <p className="visually-hidden">
        {t('progressPage.details.activitySummary', { total: formatDuration(total, t), count: chartData.length })}
      </p>
    </section>
  )
}

function SkillDetailsPanel() {
  const { t, formatDate } = useT()
  const reduced = useReducedMotion()
  const colors = useTokenColors(['border', 'text-muted', 'surface-raised', 'text', 'accent', 'success', 'info', 'warning', 'error'])
  const first = PERFORMANCE_HISTORY[0]
  const latest = PERFORMANCE_HISTORY[PERFORMANCE_HISTORY.length - 1]
  const historyData = PERFORMANCE_HISTORY.map((point, index) => ({
    ...point,
    label: formatDate(daysFromNow((index - (PERFORMANCE_HISTORY.length - 1)) * 30), { month: 'short' }),
  }))
  const summary = SKILL_PROGRESS.map(({ skill }) =>
    t('progressPage.performance.summaryItem', {
      topic: t(`progressPage.topics.${skill}`),
      start: bandText(first[skill]),
      current: bandText(latest[skill]),
    }),
  ).join(' ')

  return (
    <section className="pr-details-panel" aria-labelledby="pr-skill-details-title">
      <div className="pr-details-panel__head">
        <div>
          <h3 id="pr-skill-details-title">{t('progressPage.skills.title')}</h3>
          <p>{t('progressPage.details.skillsDescription')}</p>
        </div>
      </div>
      <div className="pr-details-skills">
        {SKILL_PROGRESS.map(({ skill, current, change, target }) => {
          const completion = Math.min(100, Math.round((current / target) * 100))
          const review = current >= target ? 'achieved' : change > 0 ? 'improving' : 'focus'
          const ReviewIcon = review === 'achieved' ? Trophy : review === 'improving' ? ArrowUpRight : Activity
          return (
            <article className={`pr-details-skill pr-details-skill--${skill}`} key={skill}>
              <div className="pr-details-skill__head">
                <strong>{t(`progressPage.topics.${skill}`)}</strong>
                <span>{t('progressPage.skills.target')}: {bandText(target)}</span>
              </div>
              <div className="pr-details-skill__score">
                <strong>{bandText(current)}</strong>
                <ProgressDelta value={change} />
              </div>
              <div
                className="pr-progress-track"
                role="progressbar"
                aria-label={t('progressPage.skills.completion', { skill: t(`progressPage.topics.${skill}`) })}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={completion}
              >
                <span style={{ width: `${completion}%` }} />
              </div>
              <span className="pr-details-skill__completion">{t('progressPage.skills.completionLabel')} · {completion}%</span>
              <div className={`pr-details-skill__review pr-details-skill__review--${review}`}>
                <ReviewIcon size={15} aria-hidden="true" />
                <span>{t(`progressPage.details.skillReviews.${review}`)}</span>
              </div>
            </article>
          )
        })}
      </div>
      <figure className="pr-skill-history" aria-labelledby="pr-skill-history-title">
        <figcaption id="pr-skill-history-title">{t('progressPage.skills.historyTitle')}</figcaption>
        <div className="pr-skill-history-chart" aria-hidden="true">
          <ResponsiveContainer width="100%" height={240} initialDimension={{ width: 760, height: 240 }}>
            <BarChart
              accessibilityLayer={false}
              data={historyData}
              margin={{ top: 8, right: 12, bottom: 0, left: -14 }}
              barCategoryGap="22%"
              barGap={3}
            >
              <CartesianGrid stroke={colors.border} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: colors['text-muted'], fontSize: 10 }}
                tickLine={false}
                axisLine={{ stroke: colors.border }}
                interval="preserveStartEnd"
              />
              <YAxis
                domain={[3, 9]}
                ticks={[3, 4, 5, 6, 7, 8, 9]}
                tick={{ fill: colors['text-muted'], fontSize: 10 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                isAnimationActive={!reduced}
                contentStyle={{
                  background: colors['surface-raised'],
                  border: `1px solid ${colors.border}`,
                  borderRadius: 8,
                  color: colors.text,
                }}
                formatter={(value, name) => [typeof value === 'number' ? bandText(value) : value, name]}
              />
              {SKILL_PROGRESS.map(({ skill }) => {
                const token = SERIES.find((item) => item.key === skill)?.token ?? 'accent'
                return (
                  <Bar
                    key={skill}
                    dataKey={skill}
                    name={t(`progressPage.topics.${skill}`)}
                    fill={colors[token]}
                    maxBarSize={12}
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={!reduced}
                  />
                )
              })}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="pr-skill-history-legend" aria-hidden="true">
          {SKILL_PROGRESS.map(({ skill }) => {
            const token = SERIES.find((item) => item.key === skill)?.token ?? 'accent'
            return (
              <span className="pr-skill-history-legend__item" key={skill}>
                <i style={{ borderColor: colors[token] }} />
                {t(`progressPage.topics.${skill}`)}
              </span>
            )
          })}
        </div>
        <p className="visually-hidden">{summary}</p>
      </figure>
    </section>
  )
}

function CourseDetailsPanel() {
  const { t, formatDate } = useT()
  const inProgress = COURSE_PROGRESS.filter((course) => course.status === 'in-progress')
  const completed = COURSE_PROGRESS.filter((course) => course.status === 'completed')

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
        <div className="pr-details-list">
          {inProgress.map(({ nameKey, resourceId, completedLessons, lessonCount, durationMinutes }) => {
            const percent = Math.round((completedLessons / lessonCount) * 100)
            return (
              <article className="pr-details-list__item" key={nameKey}>
                <ResourceThumbnail resourceId={resourceId} />
                <div className="pr-details-list__content">
                  <strong>{t(nameKey)}</strong>
                  <span>{t('progressPage.courses.lessonCount', { completed: completedLessons, total: lessonCount })}</span>
                  <div
                    className="pr-progress-track"
                    role="progressbar"
                    aria-label={t('progressPage.courses.courseProgress', { course: t(nameKey) })}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={percent}
                  >
                    <span style={{ width: `${percent}%` }} />
                  </div>
                </div>
                <span className="pr-details-list__meta">
                  <span>{t('progressPage.courses.estimatedTime')}</span>
                  <strong>{formatDuration(durationMinutes, t)}</strong>
                </span>
              </article>
            )
          })}
        </div>
      </div>
      <div className="pr-course-detail-group">
        <div className="pr-course-detail-group__head">
          <h4>{t('progressPage.courses.completedCourses')}</h4>
          <span>{t('progressPage.courses.achievements')}</span>
        </div>
        <div className="pr-achievement-list">
          {completed.map(({ nameKey, resourceId, completedAtDaysAgo = 0, assessmentScore }) => (
            <article className="pr-course-achievement" key={nameKey}>
              <ResourceThumbnail resourceId={resourceId} />
              <div className="pr-course-achievement__content">
                <strong>{t(nameKey)}</strong>
                <span>{t('progressPage.courses.completedOn', {
                  date: formatDate(daysFromNow(-completedAtDaysAgo), { day: 'numeric', month: 'short' }),
                })}</span>
              </div>
              <div className="pr-course-achievement__badge">
                <Trophy size={18} aria-hidden="true" />
                <strong>{t('progressPage.courses.courseAchievement')}</strong>
                {assessmentScore !== undefined && (
                  <span>{t('progressPage.courses.assessmentScore', { score: assessmentScore })}</span>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

function ProgressDetailsDialog({
  tab,
  onClose,
  onTabChange,
}: {
  tab: DetailTab | null
  onClose: () => void
  onTabChange: (tab: DetailTab) => void
}) {
  const { t } = useT()
  const selectedTabRef = useRef<HTMLButtonElement>(null)
  const tabs = DETAIL_TABS.map(({ id, labelKey }) => ({ id, label: t(labelKey) }))

  return (
    <Modal
      open={tab !== null}
      onClose={onClose}
      title={t('progressPage.details.title')}
      size="lg"
      className="pr-details-modal"
      initialFocusRef={selectedTabRef}
    >
      {tab && (
        <>
          <Tabs
            tabs={tabs}
            value={tab}
            onChange={(id) => {
              const nextTab = DETAIL_TABS.find((item) => item.id === id)?.id
              if (nextTab) onTabChange(nextTab)
            }}
            ariaLabel={t('progressPage.details.tabsLabel')}
            idPrefix="progress-details"
            selectedTabRef={selectedTabRef}
          />
          <TabPanel idPrefix="progress-details" id={tab}>
            {tab === 'activity' && <ActivityHistoryPanel />}
            {tab === 'skills' && <SkillDetailsPanel />}
            {tab === 'courses' && <CourseDetailsPanel />}
            {tab === 'history' && <TestHistorySection showAll />}
          </TabPanel>
        </>
      )}
    </Modal>
  )
}

export default function ProgressPage() {
  const { t } = useT()
  const [selectedTopic, setSelectedTopic] = useState<PerformanceTopic>('overall')
  const [showTarget, setShowTarget] = useState(false)
  const [detailTab, setDetailTab] = useState<DetailTab | null>(null)

  const viewSkillDetails = () => {
    setDetailTab('skills')
  }

  return (
    <div className="pr-page">
      <Seo title={t('progressPage.seoTitle')} noindex canonicalPath={false} />
      <h1 className="visually-hidden">{t('progressPage.seoTitle')}</h1>
      <OverviewSection />
      <PerformanceSection
        selected={selectedTopic}
        setSelected={setSelectedTopic}
        showTarget={showTarget}
        setShowTarget={setShowTarget}
      />
      <SkillsSection onViewDetails={viewSkillDetails} />
      <div className="pr-lower-grid">
        <ActivitySection onViewDetails={() => setDetailTab('activity')} />
        <LearningSection onViewDetails={() => setDetailTab('courses')} />
      </div>
      <TestHistorySection onViewDetails={() => setDetailTab('history')} />
      <ProgressDetailsDialog tab={detailTab} onClose={() => setDetailTab(null)} onTabChange={setDetailTab} />
    </div>
  )
}
