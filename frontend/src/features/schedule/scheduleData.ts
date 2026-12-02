import { z } from 'zod'
import type { MessageKey } from '../../i18n/types'

export type ScheduleKind = 'study' | 'course' | 'system'

export interface StudySession {
  id: string
  kind: 'study'
  title: string
  date: string
  startTime: string
  endTime: string
  notes: string
  reminder: boolean
}

export interface FixedScheduleEvent {
  id: string
  kind: 'course' | 'system'
  titleKey: MessageKey
  descriptionKey: MessageKey
  date: string
  startTime: string
  endTime: string
  allDay?: boolean
}

export type CalendarEvent = StudySession | FixedScheduleEvent

const STUDY_SESSION_SCHEMA = z.object({
  id: z.string().min(1),
  kind: z.literal('study'),
  title: z.string().trim().min(1).max(70),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  notes: z.string().max(500),
  reminder: z.boolean(),
})

const STORED_SCHEDULE_SCHEMA = z.object({
  version: z.literal(1),
  studySessions: z.array(STUDY_SESSION_SCHEMA),
})

const STORAGE_KEY = 'my-schedule.v1'

function dateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function addCalendarDays(date: Date, amount: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + amount)
  return next
}

export function startOfCalendarWeek(date: Date): Date {
  const start = new Date(date)
  start.setHours(12, 0, 0, 0)
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
  return start
}

export function calendarDateKey(date: Date): string {
  return dateKey(date)
}

export function parseCalendarDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}

export function createSampleSchedule(now = new Date()): {
  studySessions: StudySession[]
  fixedEvents: FixedScheduleEvent[]
} {
  const monday = startOfCalendarWeek(now)
  const date = (offset: number) => dateKey(addCalendarDays(monday, offset))

  return {
    studySessions: [
      {
        id: 'sample-study-writing',
        kind: 'study',
        title: 'Writing Task 2',
        date: date(0),
        startTime: '09:00',
        endTime: '10:00',
        notes: 'Practice an opinion essay.',
        reminder: true,
      },
      {
        id: 'sample-study-reading',
        kind: 'study',
        title: 'Reading: Passage 2',
        date: date(1),
        startTime: '11:00',
        endTime: '11:45',
        notes: '',
        reminder: true,
      },
      {
        id: 'sample-study-review',
        kind: 'study',
        title: 'Review feedback',
        date: date(2),
        startTime: '14:00',
        endTime: '15:00',
        notes: 'Review feedback from your last writing task.',
        reminder: true,
      },
      {
        id: 'sample-study-speaking',
        kind: 'study',
        title: 'Speaking mock prep',
        date: date(4),
        startTime: '10:00',
        endTime: '11:00',
        notes: '',
        reminder: false,
      },
      {
        id: 'sample-study-mock',
        kind: 'study',
        title: 'Full mock test',
        date: date(5),
        startTime: '09:00',
        endTime: '11:00',
        notes: 'Set aside a quiet room and bring headphones.',
        reminder: true,
      },
    ],
    fixedEvents: [
      {
        id: 'sample-course-writing',
        kind: 'course',
        titleKey: 'schedulePage.courses.items.writing',
        descriptionKey: 'schedulePage.courses.items.writingDescription',
        date: date(3),
        startTime: '17:00',
        endTime: '18:00',
      },
      {
        id: 'sample-course-speaking',
        kind: 'course',
        titleKey: 'schedulePage.courses.items.speaking',
        descriptionKey: 'schedulePage.courses.items.speakingDescription',
        date: date(6),
        startTime: '10:00',
        endTime: '11:00',
      },
      {
        id: 'sample-system-mock',
        kind: 'system',
        titleKey: 'schedulePage.system.items.mock',
        descriptionKey: 'schedulePage.system.items.mockDescription',
        date: date(4),
        startTime: '08:00',
        endTime: '08:30',
        allDay: true,
      },
      {
        id: 'sample-system-maintenance',
        kind: 'system',
        titleKey: 'schedulePage.system.items.maintenance',
        descriptionKey: 'schedulePage.system.items.maintenanceDescription',
        date: date(12),
        startTime: '00:00',
        endTime: '02:00',
        allDay: true,
      },
    ],
  }
}

export type ScheduleStorageError = 'invalid' | 'unavailable'

export interface LoadedSchedule {
  studySessions: StudySession[]
  error?: ScheduleStorageError
}

export function loadStudySessions(): LoadedSchedule {
  const sampleSessions = createSampleSchedule().studySessions
  let raw: string | null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch (error) {
    if (error instanceof DOMException) return { studySessions: sampleSessions, error: 'unavailable' }
    throw error
  }
  if (!raw) return { studySessions: sampleSessions }

  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch (error) {
    if (error instanceof SyntaxError) return { studySessions: sampleSessions, error: 'invalid' }
    throw error
  }
  const parsed = STORED_SCHEDULE_SCHEMA.safeParse(value)
  if (!parsed.success) return { studySessions: sampleSessions, error: 'invalid' }

  return { studySessions: parsed.data.studySessions }
}

export function saveStudySessions(studySessions: StudySession[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, studySessions }))
    return true
  } catch (error) {
    if (error instanceof DOMException) return false
    throw error
  }
}
