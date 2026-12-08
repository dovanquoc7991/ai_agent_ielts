import { useId, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { useT } from '../../i18n/i18nContext'
import { RailDockItem } from '../../layouts/RailDockItem'
import { RailCard, RailTile } from './RailCard'
import { startOfCalendarWeek, weekRange, type CalendarKind } from './scheduleData'
import { useMinuteNow, useScheduleItems, useStudySessions } from './useSchedule'

/** Items shown before the "+N more" toggle. */
const VISIBLE_LIMIT = 3

interface Running {
  key: string
  kind: CalendarKind
  title: string
  startsAt: number
  endsAt: string
}

/**
 * "Happening now", at the top of every learner page's rail: the timed schedule items and own study sessions running at
 * this minute, most recently started first (three, the rest behind "+N more"). Hidden while loading and when nothing is
 * running; all-day items and items without an end never count. In the collapsed rail it becomes a dock entry.
 */
export function OngoingCard({ collapsed = false }: { collapsed?: boolean }) {
  const { t, formatDate } = useT()
  const now = useMinuteNow()
  const [expanded, setExpanded] = useState(false)
  const listId = useId()
  // The current Monday-Sunday week: the same queries as the schedule page, so they share the cache there.
  const week = weekRange(startOfCalendarWeek(new Date(now)))
  const items = useScheduleItems(week.from, week.to)
  const sessions = useStudySessions(week.from, week.to)
  if (items.isPending || sessions.isPending) return null

  const candidates: Running[] = [
    ...(items.data ?? []).flatMap((item) =>
      !item.all_day && item.ends_at
        ? [{ key: item.id, kind: item.kind, title: item.title, startsAt: Date.parse(item.starts_at), endsAt: item.ends_at }]
        : [],
    ),
    ...(sessions.data ?? []).map((session) => ({
      key: `study:${session.id}`,
      kind: 'study' as const,
      title: session.title,
      startsAt: Date.parse(session.starts_at),
      endsAt: session.ends_at,
    })),
  ]
  const running = candidates.filter((entry) => entry.startsAt <= now && now < Date.parse(entry.endsAt)).sort((a, b) => b.startsAt - a.startsAt)
  if (running.length === 0) return null

  // "Until 18:30", with the date when the item runs into a later day.
  const today = new Date(now).toDateString()
  const untilFormat = (iso: string): Intl.DateTimeFormatOptions =>
    new Date(iso).toDateString() === today
      ? { hour: '2-digit', minute: '2-digit' }
      : { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
  const hidden = running.length - VISIBLE_LIMIT
  const shown = expanded ? running : running.slice(0, VISIBLE_LIMIT)
  const title = t('schedulePage.ongoing.title')
  const card = (
    <RailCard id="schedule-ongoing-title" variant="ongoing" title={title}>
      <ul id={listId} className="schedule-rail-list">
        {shown.map((entry) => (
          <RailTile
            key={entry.key}
            kind={entry.kind}
            title={entry.title}
            subtitle={t('schedulePage.ongoing.until', { time: formatDate(entry.endsAt, untilFormat(entry.endsAt)) })}
          />
        ))}
      </ul>
      {hidden > 0 && (
        <button type="button" className="schedule-rail-more" aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded(!expanded)}>
          {expanded ? t('schedulePage.ongoing.less') : t('schedulePage.ongoing.more', { count: hidden })}
        </button>
      )}
    </RailCard>
  )
  if (!collapsed) return card
  return (
    <RailDockItem label={title} icon={<CalendarDays size={20} />} count={running.length}>
      {card}
    </RailDockItem>
  )
}
