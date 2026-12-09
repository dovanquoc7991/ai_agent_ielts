import { describe, expect, it } from 'vitest'
import type { ReviewCounts, ScheduleItem, StudySessionItem } from '../../api'
import { buildTodayTasks, todayRange } from './todayPlan'

const range = {
  date: '2026-12-09',
  from: '2026-12-08T17:00:00.000Z',
  to: '2026-12-09T17:00:00.000Z',
}
const emptyVocabulary: ReviewCounts = {
  due: 0,
  new_available: 0,
  new_today: 0,
  reviewed_today: 0,
  goal: 10,
}

function exam(id: string, kind: 'exam' | 'course' | 'event', startsAt: string, endsAt: string | null): ScheduleItem {
  return {
    id,
    kind,
    ref_id: id,
    title: id,
    description: null,
    starts_at: startsAt,
    ends_at: endsAt,
    all_day: false,
    link: null,
  }
}

function build(overrides: {
  now?: number
  studySeconds?: number
  vocabulary?: ReviewCounts
  scheduleItems?: ScheduleItem[]
  studySessions?: StudySessionItem[]
} = {}) {
  return buildTodayTasks({
    range,
    now: Date.parse('2026-12-09T12:00:00.000Z'),
    studySeconds: 0,
    studyGoalMinutes: 30,
    vocabulary: emptyVocabulary,
    scheduleItems: [],
    studySessions: [],
    ...overrides,
  })
}

describe('today plan selection', () => {
  it('uses the learner timezone for day boundaries across daylight-saving changes', () => {
    expect(todayRange(new Date('2026-03-08T16:00:00.000Z'), 'America/Los_Angeles')).toEqual({
      date: '2026-03-08',
      from: '2026-03-08T08:00:00.000Z',
      to: '2026-03-09T07:00:00.000Z',
    })
  })

  it('caps the plan at three and excludes system events while prioritizing scheduled work', () => {
    const tasks = build({
      scheduleItems: [
        exam('exam', 'exam', '2026-12-09T09:00:00Z', '2026-12-09T10:00:00Z'),
        exam('course', 'course', '2026-12-09T11:00:00Z', '2026-12-09T12:00:00Z'),
        exam('event', 'event', '2026-12-09T13:00:00Z', '2026-12-09T14:00:00Z'),
      ],
      vocabulary: { ...emptyVocabulary, new_available: 4 },
    })
    expect(tasks).toHaveLength(3)
    expect(tasks.map((task) => task.id)).toEqual(['study', 'schedule:exam', 'schedule:course'])
  })

  it('marks a scheduled item complete after its end time', () => {
    const tasks = build({
      now: Date.parse('2026-12-09T12:00:00Z'),
      scheduleItems: [exam('course', 'course', '2026-12-09T09:00:00Z', '2026-12-09T11:00:00Z')],
    })
    expect(tasks.find((task) => task.id === 'schedule:course')).toMatchObject({ done: true })
  })

  it('adds due reviews before scheduled work and uses personal study sessions', () => {
    const personalSession: StudySessionItem = {
      id: 'personal',
      title: 'Writing practice',
      starts_at: '2026-12-09T09:00:00Z',
      ends_at: '2026-12-09T10:00:00Z',
      notes: null,
    }
    const tasks = build({
      vocabulary: { ...emptyVocabulary, due: 2 },
      studySessions: [personalSession],
    })
    expect(tasks.map((task) => task.id)).toEqual(['study', 'review', 'schedule:study:personal'])
  })

  it('marks vocabulary review complete when today’s due queue has been cleared', () => {
    const tasks = build({
      vocabulary: { ...emptyVocabulary, reviewed_today: 1 },
    })
    expect(tasks.find((task) => task.id === 'review')).toMatchObject({ done: true, due: 0 })
  })

  it('adds new vocabulary only when there is room after higher-priority tasks', () => {
    const tasks = build({ vocabulary: { ...emptyVocabulary, new_available: 3 } })
    expect(tasks.map((task) => task.id)).toEqual(['study', 'learn'])
    expect(tasks[1]).toMatchObject({ done: false, noMoreAvailable: false })
  })
})
