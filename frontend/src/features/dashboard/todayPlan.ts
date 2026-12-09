import type { ReviewCounts, ScheduleItem, StudySessionItem } from '../../api'

export interface TodayRange {
  date: string
  from: string
  to: string
}

export type TodayTask =
  | { id: 'study'; kind: 'study'; done: boolean; minutes: number; goalMinutes: number }
  | { id: 'review'; kind: 'review'; done: boolean; due: number }
  | { id: 'learn'; kind: 'learn'; done: boolean; learned: number; goal: number; noMoreAvailable: boolean }
  | {
      id: string
      kind: 'schedule'
      scheduleKind: 'study' | 'exam' | 'course'
      title: string
      startsAt: string
      endsAt: string | null
      allDay: boolean
      link: string | null
      done: boolean
    }

function part(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): number {
  return Number(parts.find((item) => item.type === type)?.value ?? 0)
}

function dateKeyAt(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  return `${part(parts, 'year')}-${String(part(parts, 'month')).padStart(2, '0')}-${String(part(parts, 'day')).padStart(2, '0')}`
}

function nextDateKey(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

function midnightInZone(dateKey: string, timeZone: string): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  const target = Date.UTC(year, month - 1, day)
  const formatter = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  let instant = target
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const observed = formatter.formatToParts(new Date(instant))
    const represented = Date.UTC(
      part(observed, 'year'),
      part(observed, 'month') - 1,
      part(observed, 'day'),
      part(observed, 'hour'),
      part(observed, 'minute'),
      part(observed, 'second'),
    )
    const adjustment = target - represented
    instant += adjustment
    if (adjustment === 0) break
  }
  return new Date(instant).toISOString()
}

/** Returns the local day's exact UTC range using the server-provided timezone. */
export function todayRange(now: Date, timeZone: string): TodayRange {
  const date = dateKeyAt(now, timeZone)
  const next = nextDateKey(date)
  return { date, from: midnightInZone(date, timeZone), to: midnightInZone(next, timeZone) }
}

interface ScheduleTask {
  id: string
  kind: 'study' | 'exam' | 'course'
  title: string
  startsAt: string
  endsAt: string | null
  allDay: boolean
  link: string | null
}

export function buildTodayTasks({
  range,
  now,
  studySeconds,
  studyGoalMinutes,
  vocabulary,
  scheduleItems,
  studySessions,
}: {
  range: TodayRange
  now: number
  studySeconds: number
  studyGoalMinutes: number
  vocabulary: ReviewCounts
  scheduleItems: ScheduleItem[]
  studySessions: StudySessionItem[]
}): TodayTask[] {
  const tasks: TodayTask[] = [
    {
      id: 'study',
      kind: 'study',
      done: studySeconds >= studyGoalMinutes * 60,
      minutes: Math.floor(studySeconds / 60),
      goalMinutes: studyGoalMinutes,
    },
  ]

  const completedDueReviews = vocabulary.reviewed_today > vocabulary.new_today
  if (vocabulary.due > 0 || (vocabulary.due === 0 && completedDueReviews)) {
    tasks.push({ id: 'review', kind: 'review', done: vocabulary.due === 0, due: vocabulary.due })
  }

  const dayStart = Date.parse(range.from)
  const dayEnd = Date.parse(range.to)
  const scheduleTasks: ScheduleTask[] = [
    ...scheduleItems
      .filter((item): item is ScheduleItem & { kind: 'exam' | 'course' } => item.kind !== 'event')
      .map((item) => ({
        id: item.id,
        kind: item.kind,
        title: item.title,
        startsAt: item.starts_at,
        endsAt: item.ends_at,
        allDay: item.all_day,
        link: item.link,
      })),
    ...studySessions.map((session) => ({
      id: `study:${session.id}`,
      kind: 'study' as const,
      title: session.title,
      startsAt: session.starts_at,
      endsAt: session.ends_at,
      allDay: false,
      link: null,
    })),
  ]

  const eligible = scheduleTasks
    .map((item) => {
      const start = Date.parse(item.startsAt)
      const end = item.endsAt ? Date.parse(item.endsAt) : item.allDay ? dayEnd : null
      return { item, start, end }
    })
    .filter(({ start, end }) => {
      if (!Number.isFinite(start) || (end !== null && !Number.isFinite(end))) return false
      if (end !== null && end <= start) return false
      return (start >= dayStart && start < dayEnd) || (end !== null && start < dayStart && end > dayStart)
    })
    .sort((a, b) => a.start - b.start)

  for (const { item, end } of eligible) {
    if (tasks.length >= 3) break
    tasks.push({
      id: `schedule:${item.id}`,
      kind: 'schedule',
      scheduleKind: item.kind,
      title: item.title,
      startsAt: item.startsAt,
      endsAt: end === null ? null : new Date(end).toISOString(),
      allDay: item.allDay,
      link: item.link,
      done: end !== null && end <= now,
    })
  }

  const newVocabularyGoalMet =
    vocabulary.new_today >= vocabulary.goal ||
    (vocabulary.new_available === 0 && vocabulary.reviewed_today > 0)
  if (tasks.length < 3 && (vocabulary.new_available > 0 || vocabulary.new_today > 0)) {
    tasks.push({
      id: 'learn',
      kind: 'learn',
      done: newVocabularyGoalMet,
      learned: vocabulary.new_today,
      goal: vocabulary.goal,
      noMoreAvailable: vocabulary.new_available === 0 && vocabulary.new_today < vocabulary.goal,
    })
  }

  return tasks.slice(0, 3)
}
