import { api, type QueryParams } from './client'
import type { UserRole } from './auth'
import type { Paginated } from './types'

const A = '/api/v1/admin'
const seg = (v: string | number) => encodeURIComponent(String(v))

export type AdminParams = QueryParams

export type OverviewRange = 'today' | '7d' | '30d' | '90d' | 'all'

export interface AdminOverview {
  range: OverviewRange
  from: string | null
  to: string
  users: { total: number; new_in_range: number }
}

export const getAdminOverview = (range: OverviewRange, signal?: AbortSignal) =>
  api.get<{ data: AdminOverview }>(`${A}/overview`, { query: { range }, signal }).then((r) => r.data)

export type UserStatus = 'ACTIVE' | 'SUSPENDED'

export interface AdminUser {
  id: number
  name: string
  email: string
  phone: string | null
  role: UserRole
  status: UserStatus
  email_verified: boolean
  last_login_at: string | null
  created_at: string
  is_self?: boolean
}

export const listAdminUsers = (params: AdminParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminUser>>(`${A}/users`, { query: params, signal })
export const getAdminUser = (id: number | string, signal?: AbortSignal) =>
  api.get<{ data: AdminUser }>(`${A}/users/${seg(id)}`, { signal }).then((r) => r.data)
export const setUserStatus = (id: number, body: { status: UserStatus; reason?: string }) =>
  api.patch<{ data: AdminUser }>(`${A}/users/${seg(id)}/status`, body)
export const setUserRole = (id: number, body: { role: UserRole; current_password: string }) =>
  api.patch<{ data: AdminUser }>(`${A}/users/${seg(id)}/role`, body)

export interface AdminSetting {
  key: string
  group: string
  value: unknown
  is_public: boolean
  type: string
  editable: boolean
  updated_at: string | null
}

export interface AdminSettingsResponse {
  data: AdminSetting[]
  meta: { logo_url: string | null }
}

export const getAdminSettings = (signal?: AbortSignal) => api.get<AdminSettingsResponse>(`${A}/settings`, { signal })
export const patchAdminSettings = (settings: Record<string, unknown>) =>
  api.patch<{ data: { changed: string[] } }>(`${A}/settings`, { settings })
export const uploadLogo = (file: File) => {
  const form = new FormData()
  form.append('logo', file)
  return api.post<{ data: { logo_path: string; logo_url: string } }>(`${A}/settings/logo`, form)
}
export const removeLogo = () => api.delete<void>(`${A}/settings/logo`)

export type AdminFaqScope = 'home' | 'packages'

export interface AdminFaq {
  id: number
  question: string
  answer: string
  scope: AdminFaqScope
  sort_order: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface AdminFaqBody {
  question?: string
  answer?: string
  scope?: AdminFaqScope
  is_active?: boolean
}

export async function listAdminFaqs(params: AdminParams, signal?: AbortSignal): Promise<{ data: AdminFaq[] }> {
  const get = (page: number) => api.get<Paginated<AdminFaq>>(`${A}/faqs`, { query: { ...params, per_page: 50, page }, signal })
  const first = await get(1)
  const data = [...first.data]
  for (let page = 2; page <= (first.meta?.last_page ?? 1); page++) data.push(...(await get(page)).data)
  return { data }
}
export const createAdminFaq = (body: AdminFaqBody) => api.post<{ data: AdminFaq }>(`${A}/faqs`, body)
export const updateAdminFaq = (id: number, body: AdminFaqBody) => api.patch<{ data: AdminFaq }>(`${A}/faqs/${seg(id)}`, body)
export const deleteAdminFaq = (id: number) => api.delete<void>(`${A}/faqs/${id}`)
export const reorderAdminFaqs = (ids: number[], scope?: AdminFaqScope) =>
  api.post<unknown>(`${A}/faqs/reorder`, scope ? { ids, scope } : { ids })

export type MessageStatus = 'NEW' | 'READ' | 'REPLIED' | 'SPAM'

export interface AdminMessage {
  id: number
  name: string
  email: string
  subject: string | null
  message: string
  status: MessageStatus
  handled: boolean
  user: { id: number; name: string } | null
  ip_address: string | null
  created_at: string
  updated_at: string
}

export const listAdminMessages = (params: AdminParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminMessage>>(`${A}/contact-messages`, { query: params, signal })
export const setMessageStatus = (id: number, status: MessageStatus) =>
  api.patch<{ data: AdminMessage }>(`${A}/contact-messages/${seg(id)}`, { status })

export interface AdminAuditLog {
  id: number
  action: string
  actor: { id: number; name: string; email: string } | null
  actor_role: string | null
  subject: { type: string | null; id: string | number | null }
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  ip_address: string | null
  user_agent: string | null
  request_id: string | null
  created_at: string
}

export const listAuditLogs = (params: AdminParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminAuditLog>>(`${A}/audit-logs`, { query: params, signal })

export type AdminScheduleType = 'EXAM' | 'COURSE' | 'EVENT'

export interface AdminScheduleRow {
  type: AdminScheduleType
  id: string
  title: string
  starts_at: string | null
  ends_at: string | null
  status: string
  extra: { skill?: string | null; kind?: string; sessions_count?: number; enrolled_count?: number }
}

export type AdminEventStatus = 'ACTIVE' | 'CANCELLED'

export interface AdminEvent {
  id: string
  title: string
  description: string | null
  starts_at: string
  ends_at: string | null
  all_day: boolean
  status: AdminEventStatus
  created_at: string
  updated_at: string
}

export interface AdminEventBody {
  title: string
  description: string | null
  starts_at: string
  ends_at: string | null
  all_day: boolean
  status: AdminEventStatus
}

export type AdminCourseStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'

export interface AdminCourseSession {
  id: number
  title: string
  starts_at: string
  ends_at: string
}

export interface AdminCourse {
  id: string
  title: string
  description: string | null
  status: AdminCourseStatus
  enrolled_count: number
  sessions_count: number
  sessions: AdminCourseSession[]
  created_at: string
  updated_at: string
}

export interface AdminCourseBody {
  title: string
  description: string | null
  status: AdminCourseStatus
  sessions: { id?: number; title: string; starts_at: string; ends_at: string }[]
}

export const listAdminSchedule = (params: AdminParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminScheduleRow>>(`${A}/schedule`, { query: params, signal })
export const getAdminEvent = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminEvent }>(`${A}/events/${seg(id)}`, { signal }).then((r) => r.data)
export const createAdminEvent = (body: AdminEventBody) => api.post<{ data: AdminEvent }>(`${A}/events`, body).then((r) => r.data)
export const updateAdminEvent = (id: string, body: AdminEventBody) =>
  api.patch<{ data: AdminEvent }>(`${A}/events/${seg(id)}`, body).then((r) => r.data)
export const deleteAdminEvent = (id: string) => api.delete<void>(`${A}/events/${id}`)
export const getAdminCourse = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminCourse }>(`${A}/courses/${seg(id)}`, { signal }).then((r) => r.data)
export const createAdminCourse = (body: AdminCourseBody) =>
  api.post<{ data: AdminCourse }>(`${A}/courses`, body).then((r) => r.data)
export const updateAdminCourse = (id: string, body: AdminCourseBody) =>
  api.patch<{ data: AdminCourse }>(`${A}/courses/${seg(id)}`, body).then((r) => r.data)
export const deleteAdminCourse = (id: string) => api.delete<void>(`${A}/courses/${id}`)
