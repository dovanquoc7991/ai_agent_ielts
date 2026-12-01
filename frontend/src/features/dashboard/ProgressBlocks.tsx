import { useId, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { Emoji } from '../../components/ui/Emoji'
import { useT } from '../../i18n/i18nContext'
import { RadialGauge } from './charts/RadialGauge'
import { SkillRadar } from './charts/SkillRadar'
import { TrendLine, type TrendSeries } from './charts/TrendLine'
import { DashboardCard } from './DashboardCard'
import { bandText, daysFromNow } from './format'
import {
  BAND_HISTORY,
  GOAL,
  LATEST_BANDS,
  MONTH_AGO_BANDS,
  SERIES_TOKEN,
  SKILL_EMOJI,
  SKILLS,
  type Skill,
} from './sampleData'

const MAX_BAND = 9

export function GoalBlock() {
  const { t, formatDate } = useT()
  const current = LATEST_BANDS.overall
  const target = GOAL.target
  const gap = target - current
  const days = GOAL.examInDays

  return (
    <DashboardCard id="goal" emoji="bullseye" title={t('dashboardHome.goal.title')} status="sample">
      <div className="dh-split">
        <RadialGauge
          value={current}
          target={target}
          max={MAX_BAND}
          center={
            <>
              <span className="dh-gauge__value">{bandText(current)}</span>
              <span className="dh-gauge__label">{t('dashboardHome.goal.currentLabel')}</span>
            </>
          }
          summary={t('dashboardHome.goal.summary', { current: bandText(current), target: bandText(target) })}
        />
        <div className="dh-split__info">
          <p className="dh-strong">{t('dashboardHome.goal.target', { band: bandText(target) })}</p>
          <p className="dh-muted">
            {gap > 0 ? t('dashboardHome.goal.toGo', { gap: bandText(gap) }) : t('dashboardHome.goal.reached')}
          </p>
          <p className="dh-countdown">
            {days === 1 ? t('dashboardHome.goal.dayLeft') : t('dashboardHome.goal.daysLeft', { count: days })}
          </p>
          <p className="dh-muted">
            {t('dashboardHome.goal.examDate', { date: formatDate(daysFromNow(days), { dateStyle: 'long' }) })}
          </p>
        </div>
      </div>
    </DashboardCard>
  )
}

function Delta({ value }: { value: number }) {
  const { t } = useT()
  const delta = bandText(Math.abs(value))
  const [visible, sr, tone] =
    value > 0
      ? [t('dashboardHome.skills.up', { delta }), t('dashboardHome.skills.upSr', { delta }), 'up']
      : value < 0
        ? [t('dashboardHome.skills.down', { delta }), t('dashboardHome.skills.downSr', { delta }), 'down']
        : [t('dashboardHome.skills.same'), t('dashboardHome.skills.sameSr'), 'same']
  return (
    <span className={cx('dh-delta', `dh-delta--${tone}`)}>
      <span aria-hidden="true">{visible}</span>
      <span className="visually-hidden">{sr}</span>
    </span>
  )
}

export function SkillsBlock() {
  const { t, locale } = useT()
  const skillName = (s: Skill) => t(`dashboardHome.skill.${s}`)
  const list = new Intl.ListFormat(locale, { type: 'unit' }).format(
    SKILLS.map((s) => t('dashboardHome.skills.summaryItem', { skill: skillName(s), band: bandText(LATEST_BANDS[s]) })),
  )

  return (
    <DashboardCard id="skills" emoji="trophy" title={t('dashboardHome.skills.title')} status="sample">
      <div className="dh-skills">
        <SkillRadar
          data={SKILLS.map((s) => ({ label: skillName(s), band: LATEST_BANDS[s] }))}
          max={MAX_BAND}
          summary={t('dashboardHome.skills.summary', { list })}
        />
        <ul className="dh-list dh-skills__rows">
          {SKILLS.map((s) => (
            <li key={s} className="dh-row">
              <Emoji name={SKILL_EMOJI[s]} size={20} />
              <span className="dh-row__name">{skillName(s)}</span>
              <span className="dh-band">{t('dashboardHome.band', { band: bandText(LATEST_BANDS[s]) })}</span>
              <Delta value={LATEST_BANDS[s] - MONTH_AGO_BANDS[s]} />
            </li>
          ))}
        </ul>
      </div>
    </DashboardCard>
  )
}

export function BandProgressBlock() {
  const { t, formatDate, locale } = useT()
  const uid = useId()
  const [compare, setCompare] = useState<Skill | 'none'>('none')
  const skillName = (s: Skill | 'overall') => t(`dashboardHome.skill.${s}`)
  const dateLabel = (daysAgo: number) => formatDate(daysFromNow(-daysAgo), { day: 'numeric', month: 'short' })

  const data = BAND_HISTORY.map((p) => ({ ...p, label: dateLabel(p.daysAgo) }))
  const keys: (Skill | 'overall')[] = compare === 'none' ? ['overall'] : ['overall', compare]
  const series: TrendSeries[] = keys.map((key) => ({
    key,
    name: skillName(key),
    token: SERIES_TOKEN[key],
    dashed: key !== 'overall',
  }))
  // Every point as text: the chart itself is hidden from assistive technology.
  const list = new Intl.ListFormat(locale, { type: 'unit' })
  const summary = keys
    .map((key) =>
      t('dashboardHome.progress.summary', {
        series: skillName(key),
        points: list.format(
          BAND_HISTORY.map((p) =>
            t('dashboardHome.progress.point', { date: dateLabel(p.daysAgo), band: bandText(p[key]) }),
          ),
        ),
      }),
    )
    .join(' ')
  const options: (Skill | 'none')[] = ['none', ...SKILLS]

  return (
    <DashboardCard id="progress" emoji="bar-chart" title={t('dashboardHome.progress.title')} status="sample">
      <p className="dh-muted dh-sub">{t('dashboardHome.progress.period')}</p>
      <fieldset className="dh-segmented">
        <legend className="dh-segmented__legend">{t('dashboardHome.progress.compare')}</legend>
        <div className="dh-segmented__options">
          {options.map((o) => (
            <label key={o} className="dh-segmented__option">
              <input
                type="radio"
                name={`${uid}-compare`}
                value={o}
                checked={compare === o}
                onChange={() => setCompare(o)}
              />
              <span>{o === 'none' ? t('dashboardHome.progress.none') : skillName(o)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <TrendLine data={data} series={series} domain={[4, MAX_BAND]} formatValue={bandText} summary={summary} />
      <ul className="dh-legend" aria-hidden="true">
        {series.map((s) => (
          <li key={s.key} className="dh-legend__item">
            <span
              className={cx('dh-legend__swatch', s.dashed && 'dh-legend__swatch--dashed')}
              style={{ color: `var(--${s.token})` }}
            />
            {s.name}
          </li>
        ))}
      </ul>
    </DashboardCard>
  )
}
