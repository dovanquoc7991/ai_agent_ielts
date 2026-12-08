import type { ReactNode } from 'react'
import { CalendarDays, CalendarHeart, FileCheck2, GraduationCap } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { useT } from '../../i18n/i18nContext'
import type { CalendarKind } from './scheduleData'
import './schedule.css'

const KIND_ICON = { study: CalendarDays, exam: FileCheck2, course: GraduationCap, event: CalendarHeart } as const

/** The card of the schedule rail widgets: a heading with an optional note, then the content. */
export function RailCard({ id, variant, title, subtitle, children }: { id: string; variant: string; title: string; subtitle?: string; children: ReactNode }) {
  return (
    <Card as="section" padding="md" className={`schedule-rail-card schedule-rail-card--${variant}`} aria-labelledby={id}>
      <div className="schedule-rail-card__heading">
        <h2 id={id}>{title}</h2>
        {subtitle && <span>{subtitle}</span>}
      </div>
      {children}
    </Card>
  )
}

/** The one tile of the rail cards: kind mark, title, subtitle and the kind chip. */
export function RailTile({ kind, title, subtitle }: { kind: CalendarKind; title: string; subtitle: string }) {
  const { t } = useT()
  const Icon = KIND_ICON[kind]
  return (
    <li className="schedule-rail-tile">
      <span className={`schedule-rail-tile__mark schedule-rail-mark--${kind}`} aria-hidden="true">
        <Icon size={18} />
      </span>
      <span className="schedule-rail-tile__copy">
        <strong>{title}</strong>
        <span>{subtitle}</span>
      </span>
      <span className={`schedule-rail-chip schedule-rail-chip--${kind}`}>{t(`schedulePage.eventTypes.${kind}`)}</span>
    </li>
  )
}
