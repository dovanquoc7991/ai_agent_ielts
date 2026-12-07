import { CheckCircle2 } from 'lucide-react'
import type { LastResult } from '../../api'
import { cx } from '../../components/ui/cx'
import { useT } from '../../i18n/i18nContext'
import { bandText } from '../dashboard/format'
import { SKILL_KEY } from '../exams/labels'
import './last-result.css'

/**
 * "Last completed 5 Dec 2026, 10:30 · 8/10 (80%) · Band 6.5 est." for an exam completed before. The band is a practice
 * estimate (marked "est."); a full mock lists one band per skill; with no score only the date is shown. Plain text.
 */
export function LastResultNote({ result, className }: { result: LastResult; className?: string }) {
  const { t, formatDate, formatNumber } = useT()
  const parts = [t('exam.lastResult.completed', { date: formatDate(result.submitted_at, { dateStyle: 'medium', timeStyle: 'short' }) })]
  const score = result.score
  if (score) {
    parts.push(t('exam.lastResult.score', { score: formatNumber(score.raw_score), max: score.raw_max, percent: formatNumber(score.percentage, { maximumFractionDigits: 0 }) }))
    const skillBands = (score.bands ?? []).filter((b) => b.band !== null)
    if (score.band != null) parts.push(t('exam.lastResult.band', { band: bandText(score.band) }))
    else if (skillBands.length > 0)
      parts.push(
        t('exam.lastResult.bands', {
          bands: skillBands.map((b) => t('exam.lastResult.skillBand', { skill: t(SKILL_KEY[b.skill]), band: bandText(b.band ?? 0) })).join(' · '),
        }),
      )
  }
  return (
    <p className={cx('last-result', className)}>
      <CheckCircle2 size={14} aria-hidden="true" />
      <span>{parts.join(' · ')}</span>
    </p>
  )
}
