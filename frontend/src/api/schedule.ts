import { api } from './client'

/** Learner schedule, notifications and courses (DRAFT ADR-019 contract). Times are ISO 8601 UTC instants. */

export type ScheduleKind = 'exam' | 'course' | 'event'

export interface ScheduleItem {
  id: string
  kind: ScheduleKind
  ref_id: string
  title: string
  description: string | null
  starts_at: string
  ends_at: string | null
  all_day: boolean
  /** In-app path (e.g. /dashboard/exams/{slug}) or null. */
  link: string | null
}

export type NotificationTrigger = 'BEFORE_30' | 'BEFORE_15' | 'START' | 'END'

/** Notifications also cover the learner's own study sessions, which are not schedule items. */
export type NotificationKind = ScheduleKind | 'study'

/** Rewards listed in the same feed: a medal or achievement, a completed quest, a new level. */
export type RewardKind = 'badge' | 'quest' | 'level'

export interface AppNotification {
  key: string
  kind: NotificationKind | RewardKind
  /** `EARNED` marks a reward; the others are reminders of a schedule item. */
  trigger: NotificationTrigger | 'EARNED'
  /** The item's title; for a reward its badge key, quest key or level. */
  item_title: string
  fired_at: string
  starts_at: string
  ends_at: string | null
  all_day: boolean
  link: string | null
  read: boolean
}

export interface NotificationFeed {
  unread_count: number
  server_now: string
  /** Next future trigger within 24 hours, or null. */
  next_trigger_at: string | null
  /** Newest first, at most 30. */
  items: AppNotification[]
}

export interface Course {
  id: string
  title: string
  description: string | null
  enrolled: boolean
  sessions_count: number
  next_session_at: string | null
}

const seg = (v: string) => encodeURIComponent(v)

/** Items overlapping [from, to). */
export const getMySchedule = (from: string, to: string, signal?: AbortSignal) =>
  api.get<{ data: ScheduleItem[] }>('/api/v1/me/schedule', { query: { from, to }, signal }).then((r) => r.data)

export const getNotifications = (signal?: AbortSignal) =>
  api.get<{ data: NotificationFeed }>('/api/v1/me/notifications', { signal }).then((r) => r.data)

export const markNotificationsRead = (body: { keys: string[] } | { all: true }) => api.post<void>('/api/v1/me/notifications/read', body)

export const listCourses = (signal?: AbortSignal) => api.get<{ data: Course[] }>('/api/v1/courses', { signal }).then((r) => r.data)

export const enrollCourse = (id: string) => api.post<void>(`/api/v1/courses/${seg(id)}/enroll`)

export const leaveCourse = (id: string) => api.delete<void>(`/api/v1/courses/${seg(id)}/enroll`)

/** A personal study session of the signed-in learner (owner-scoped on the server). */
export interface StudySessionItem {
  id: string
  title: string
  starts_at: string
  ends_at: string
  notes: string | null
}

export interface StudySessionBody {
  title: string
  starts_at: string
  ends_at: string
  notes?: string
}

/** Sessions overlapping [from, to). */
export const listStudySessions = (from: string, to: string, signal?: AbortSignal) =>
  api.get<{ data: StudySessionItem[] }>('/api/v1/me/study-sessions', { query: { from, to }, signal }).then((r) => r.data)

export const createStudySession = (body: StudySessionBody) =>
  api.post<{ data: StudySessionItem }>('/api/v1/me/study-sessions', body).then((r) => r.data)

export const updateStudySession = (id: string, body: Partial<StudySessionBody>) =>
  api.patch<{ data: StudySessionItem }>(`/api/v1/me/study-sessions/${seg(id)}`, body).then((r) => r.data)

export const deleteStudySession = (id: string) => api.delete<void>(`/api/v1/me/study-sessions/${seg(id)}`)
