import { useMemo, useState, type ReactNode } from 'react'
import { CalendarClock, CalendarHeart, FileCheck2, GraduationCap } from 'lucide-react'
import type { ScheduleItem } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useT } from '../../i18n/i18nContext'
import { BrowseCoursesDialog } from './BrowseCoursesDialog'
import { startOfCalendarWeek, weekRange } from './scheduleData'
import { useScheduleItems } from './useSchedule'
import './schedule.css'

const UP_NEXT_LIMIT = 3
const IMPORTANT_LIMIT = 4
const LOOKAHEAD_DAYS = 30
const KIND_ICON = { exam: FileCheck2, course: GraduationCap, event: CalendarHeart } as const

/** The next 30 days from `now` (rounded to the minute so the query key stays stable). */
function lookahead(now: number) {
  const from = new Date(now)
  from.setSeconds(0, 0)
  const to = new Date(from.getTime() + LOOKAHEAD_DAYS * 86_400_000)
  return { from: from.toISOString(), to: to.toISOString() }
}

type IconType = typeof CalendarClock

/** The one tile of the rail cards: kind mark, title, subtitle and the kind chip. */
function RailTile({ item, subtitle }: { item: ScheduleItem; subtitle: string }) {
  const { t } = useT()
  const Icon = KIND_ICON[item.kind]
  return (
    <li className="schedule-rail-tile">
      <span className={`schedule-rail-tile__mark schedule-rail-mark--${item.kind}`} aria-hidden="true">
        <Icon size={18} />
      </span>
      <span className="schedule-rail-tile__copy">
        <strong>{item.title}</strong>
        <span>{subtitle}</span>
      </span>
      <span className={`schedule-rail-chip schedule-rail-chip--${item.kind}`}>{t(`schedulePage.eventTypes.${item.kind}`)}</span>
    </li>
  )
}

/** The zero-data state of a card: a muted icon, one line and an optional action under it. */
function RailEmpty({ icon: Icon, text, children }: { icon: IconType; text: string; children?: ReactNode }) {
  return (
    <div className="schedule-rail-empty">
      <Icon size={28} strokeWidth={1.6} aria-hidden="true" />
      <p>{text}</p>
      {children}
    </div>
  )
}

const WEEK_MS = 7 * 86_400_000

/**
 * "Friday · 00:00 – 02:00" within the coming week, "Fri, Dec 18 · 19:30" further out; "· All day" for all-day items.
 * `now` is the moment the rail opened.
 */
function useWhen(now: number) {
  const { t, formatDate } = useT()
  return (item: ScheduleItem) => {
    const soon = new Date(item.starts_at).getTime() - now < WEEK_MS - 86_400_000
    const day = soon ? formatDate(item.starts_at, { weekday: 'long' }) : formatDate(item.starts_at, { weekday: 'short', month: 'short', day: 'numeric' })
    if (item.all_day) return `${day} · ${t('schedulePage.calendar.allDay')}`
    const time = (iso: string) => formatDate(iso, { hour: '2-digit', minute: '2-digit' })
    const sameDay = item.ends_at && new Date(item.ends_at).toDateString() === new Date(item.starts_at).toDateString()
    return `${day} · ${time(item.starts_at)}${sameDay && item.ends_at ? ` – ${time(item.ends_at)}` : ''}`
  }
}

function RailCard({ id, variant, title, subtitle, children }: { id: string; variant: string; title: string; subtitle?: string; children: ReactNode }) {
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

/** "Up next": the three nearest future server items of any kind. */
function UpNextCard({ items, now }: { items: ScheduleItem[]; now: number }) {
  const { t } = useT()
  const when = useWhen(now)
  return (
    <RailCard id="schedule-upnext-title" variant="upnext" title={t('schedulePage.upNext.title')} subtitle={t('schedulePage.upNext.subtitle')}>
      {items.length === 0 ? (
        <RailEmpty icon={CalendarClock} text={t('schedulePage.upNext.empty')} />
      ) : (
        <ul className="schedule-rail-list">
          {items.map((item) => (
            <RailTile key={item.id} item={item} subtitle={when(item)} />
          ))}
        </ul>
      )}
    </RailCard>
  )
}

/** "Courses this week": the course sessions of the current week, with a way to find and join courses. */
function CoursesCard({ items, now }: { items: ScheduleItem[]; now: number }) {
  const { t } = useT()
  const when = useWhen(now)
  const [browsing, setBrowsing] = useState(false)
  const explore = (
    <Button variant="secondary" size="sm" className="schedule-rail-pill" onClick={() => setBrowsing(true)}>
      {t('schedulePage.courses.browse')}
    </Button>
  )
  return (
    <RailCard id="schedule-courses-title" variant="courses" title={t('schedulePage.courses.title')}>
      {items.length === 0 ? (
        <RailEmpty icon={GraduationCap} text={t('schedulePage.courses.empty')}>
          {explore}
        </RailEmpty>
      ) : (
        <>
          <ul className="schedule-rail-list">
            {items.map((item) => (
              <RailTile key={item.id} item={item} subtitle={when(item)} />
            ))}
          </ul>
          <div className="schedule-rail-card__action">{explore}</div>
        </>
      )}
      {browsing && <BrowseCoursesDialog onClose={() => setBrowsing(false)} />}
    </RailCard>
  )
}

/** "Important days": upcoming events. */
function ImportantDaysCard({ items, now }: { items: ScheduleItem[]; now: number }) {
  const { t } = useT()
  const when = useWhen(now)
  return (
    <RailCard id="schedule-system-title" variant="system" title={t('schedulePage.system.title')}>
      {items.length === 0 ? (
        <RailEmpty icon={CalendarHeart} text={t('schedulePage.system.empty')} />
      ) : (
        <ul className="schedule-rail-list">
          {items.map((item) => (
            <RailTile key={item.id} item={item} subtitle={item.description ? `${when(item)} · ${item.description}` : when(item)} />
          ))}
        </ul>
      )}
    </RailCard>
  )
}

/**
 * Right rail of My Schedule: the next items, this week's course sessions and important days, all from the server
 * schedule. Each card has a zero-data state. Notifications live in the bell at the top of the rail.
 */
export function ScheduleRail() {
  // The moment the rail opened: ranges and "future" are measured from it.
  const [now] = useState(() => Date.now())
  const ahead = useMemo(() => lookahead(now), [now])
  const week = useMemo(() => weekRange(startOfCalendarWeek(new Date(now))), [now])
  const upcoming = useScheduleItems(ahead.from, ahead.to)
  const thisWeek = useScheduleItems(week.from, week.to)
  const future = (upcoming.data ?? []).filter((item) => new Date(item.starts_at).getTime() >= now).sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const courses = (thisWeek.data ?? []).filter((item) => item.kind === 'course').sort((a, b) => a.starts_at.localeCompare(b.starts_at))

  return (
    <div className="schedule-rail">
      <UpNextCard items={future.slice(0, UP_NEXT_LIMIT)} now={now} />
      <CoursesCard items={courses} now={now} />
      <ImportantDaysCard items={future.filter((item) => item.kind === 'event').slice(0, IMPORTANT_LIMIT)} now={now} />
    </div>
  )
}
