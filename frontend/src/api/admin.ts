import { api, type QueryParams } from './client'
import type { OrderDetail, UserRole } from './auth'
import type { Money, PackageTier, PackageType, Paginated, ValidityUnit } from './types'

/** Typed calls for the Sprint 5 admin API (docs/api-contract.md "Admin API (Sprint 5)"). */

const A = '/api/v1/admin'
const seg = (v: string | number) => encodeURIComponent(String(v))

export type AdminParams = QueryParams

/* ---------- Overview ---------- */

export type OverviewRange = 'today' | '7d' | '30d' | '90d' | 'all'

export interface AdminPayment {
  id: string
  order_id: string
  order_number: string
  order_status: string
  user: { id: number; name: string; email: string } | null
  provider: string
  method: string
  status: string
  amount: Money
  provider_reference: string | null
  is_test: boolean
  failure_reason: string | null
  paid_at: string | null
  failed_at: string | null
  refunded_at: string | null
  created_at: string
}

export interface AdminOverview {
  range: OverviewRange
  from: string | null
  to: string
  users: { total: number; new_in_range: number }
  packages: { active: number; total: number }
  orders: { total: number; by_status: Record<string, number> }
  revenue: { gross: Money; refunded: Money; net: Money }
  pending_payments: { count: number; amount: Money }
  recent_transactions: AdminPayment[]
}

export const getAdminOverview = (range: OverviewRange, signal?: AbortSignal) =>
  api.get<{ data: AdminOverview }>(`${A}/overview`, { query: { range }, signal }).then((r) => r.data)

/* ---------- Packages ---------- */

export type PackageStatus = 'DRAFT' | 'ACTIVE' | 'INACTIVE'

export interface AdminFeature {
  id?: number
  label: string
  feature_key: string | null
  is_highlight: boolean
  sort_order?: number
}

export interface AdminPackage {
  id: number
  slug: string
  name: string
  short_description: string
  type: PackageType
  tier?: PackageTier | null
  price: Money
  original_price: Money | null
  discount_percent: number | null
  tests_total: number | null
  unlimited_tests: boolean
  validity: { value: number; unit: ValidityUnit } | null
  expires_with_duration: boolean
  is_featured: boolean
  max_quantity_per_order: number | null
  description: string | null
  usage_restrictions: string | null
  status: PackageStatus
  display_order: number
  meta_title: string | null
  meta_description: string | null
  features: AdminFeature[]
  order_items_count: number
  archived_at: string | null
  created_at: string
  updated_at: string
}

export interface AdminPackageBody {
  name?: string
  slug?: string
  short_description?: string
  description?: string | null
  usage_restrictions?: string | null
  meta_title?: string | null
  meta_description?: string | null
  type?: PackageType
  tier?: PackageTier
  price_amount?: number
  original_price_amount?: number | null
  tests_total?: number | null
  unlimited_tests?: boolean
  validity_value?: number | null
  validity_unit?: ValidityUnit | null
  expires_with_duration?: boolean
  status?: PackageStatus
  is_featured?: boolean
  display_order?: number
  max_quantity_per_order?: number
  features?: { label: string; feature_key?: string | null; is_highlight?: boolean }[]
}

export const listAdminPackages = (params: AdminParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminPackage>>(`${A}/packages`, { query: params, signal })
export const getAdminPackage = (id: number | string, signal?: AbortSignal) =>
  api.get<{ data: AdminPackage }>(`${A}/packages/${seg(id)}`, { signal }).then((r) => r.data)
export const createAdminPackage = (body: AdminPackageBody) =>
  api.post<{ data: AdminPackage }>(`${A}/packages`, body).then((r) => r.data)
export const updateAdminPackage = (id: number, body: AdminPackageBody) =>
  api.patch<{ data: AdminPackage }>(`${A}/packages/${seg(id)}`, body).then((r) => r.data)
export const archiveAdminPackage = (id: number) => api.delete<{ data: AdminPackage }>(`${A}/packages/${seg(id)}`)
export const restoreAdminPackage = (id: number) => api.post<{ data: AdminPackage }>(`${A}/packages/${seg(id)}/restore`)

/* ---------- Users ---------- */

export type UserStatus = 'ACTIVE' | 'SUSPENDED'

export interface AdminUser {
  id: number
  name: string
  email: string
  phone: string | null
  role: UserRole
  status: UserStatus
  email_verified: boolean
  orders_count: number
  last_login_at: string | null
  created_at: string
}

export interface AdminEntitlement {
  id: number
  package_name: string
  state: string
  tests_total: number | null
  tests_used: number
  tests_remaining: number | null
  unlimited_tests: boolean
  starts_at: string | null
  expires_at: string | null
}

export interface AdminUserDetail extends AdminUser {
  locale: string | null
  orders_summary: { count: number; by_status: Record<string, number>; total_paid: Money }
  entitlements: AdminEntitlement[]
  recent_orders: AdminOrder[]
}

export const listAdminUsers = (params: AdminParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminUser>>(`${A}/users`, { query: params, signal })
export const getAdminUser = (id: number | string, signal?: AbortSignal) =>
  api.get<{ data: AdminUserDetail }>(`${A}/users/${seg(id)}`, { signal }).then((r) => r.data)
export const setUserStatus = (id: number, body: { status: UserStatus; reason?: string }) =>
  api.patch<{ data: AdminUser }>(`${A}/users/${seg(id)}/status`, body)
export const setUserRole = (id: number, body: { role: UserRole; current_password: string }) =>
  api.patch<{ data: AdminUser }>(`${A}/users/${seg(id)}/role`, body)

/* ---------- Orders ---------- */

export interface AdminOrder extends Omit<OrderDetail, 'payments' | 'timeline'> {
  user?: { id: number; name: string; email: string } | null
  billing_email?: string | null
  cancel_reason?: string | null
  payments?: OrderDetail['payments']
  timeline?: OrderDetail['timeline']
}

export interface AdminOrderDetail extends AdminOrder {
  payments: OrderDetail['payments']
  timeline: OrderDetail['timeline']
  ip_address: string | null
  entitlements: AdminEntitlement[]
  refund: { refundable: boolean; tests_consumed: boolean; amount: Money | null }
}

export interface RefundBody {
  reason?: string
  amount?: number
  allow_consumed?: boolean
}

export const listAdminOrders = (params: AdminParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminOrder>>(`${A}/orders`, { query: params, signal })
export const getAdminOrder = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminOrderDetail }>(`${A}/orders/${seg(id)}`, { signal }).then((r) => r.data)
export const cancelAdminOrder = (id: string, reason?: string) =>
  api.post<{ data: AdminOrder }>(`${A}/orders/${seg(id)}/cancel`, reason ? { reason } : {})
export const refundAdminOrder = (id: string, body: RefundBody) =>
  api.post<{ data: AdminOrder; meta: { outcome: string; entitlements_revoked?: number } }>(
    `${A}/orders/${seg(id)}/refund`,
    body,
  )

/* ---------- Payments ---------- */

export interface AdminPaymentDetail extends AdminPayment {
  confirmed_by: { id: number; name: string } | null
  events: { type: string; result: string; signature_valid: boolean | null; processed_at: string | null; created_at: string }[]
}

export const listAdminPayments = (params: AdminParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminPayment>>(`${A}/payments`, { query: params, signal })
export const getAdminPayment = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminPaymentDetail }>(`${A}/payments/${seg(id)}`, { signal }).then((r) => r.data)
export const confirmAdminPayment = (id: string, body: { provider_reference?: string; note?: string }) =>
  api.post<{ data: AdminOrder; meta: { outcome: string; already_confirmed: boolean; entitlements_granted: number } }>(
    `${A}/payments/${seg(id)}/confirm`,
    body,
  )
export const failAdminPayment = (id: string, reason: string) =>
  api.post<{ data: AdminOrder; meta: { outcome: string } }>(`${A}/payments/${seg(id)}/fail`, { reason })

/* ---------- Coupons ---------- */

export type CouponState = 'active' | 'disabled' | 'scheduled' | 'expired' | 'exhausted'

export interface AdminCoupon {
  id: number
  code: string
  description: string | null
  discount_type: 'PERCENT' | 'FIXED'
  discount_value: number
  max_discount_amount: number | null
  min_order_amount: number | null
  starts_at: string | null
  ends_at: string | null
  usage_limit_total: number | null
  usage_limit_per_user: number | null
  is_active: boolean
  applies_to_package_ids: number[] | null
  state: CouponState
  usage: {
    times_redeemed: number
    remaining: number | null
    unique_users: number
    total_discount_amount: number
    redemptions_total: number
  }
  created_at: string | null
  updated_at: string | null
}

export interface AdminCouponBody {
  code?: string
  description?: string | null
  discount_type?: 'PERCENT' | 'FIXED'
  discount_value?: number
  starts_at?: string | null
  ends_at?: string | null
  usage_limit_total?: number | null
  usage_limit_per_user?: number | null
  is_active?: boolean
}

export const listAdminCoupons = (params: AdminParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminCoupon>>(`${A}/coupons`, { query: params, signal })
export const getAdminCoupon = (id: number | string, signal?: AbortSignal) =>
  api.get<{ data: AdminCoupon }>(`${A}/coupons/${seg(id)}`, { signal }).then((r) => r.data)
export const createAdminCoupon = (body: AdminCouponBody) =>
  api.post<{ data: AdminCoupon }>(`${A}/coupons`, body).then((r) => r.data)
export const updateAdminCoupon = (id: number, body: AdminCouponBody) =>
  api.patch<{ data: AdminCoupon }>(`${A}/coupons/${seg(id)}`, body).then((r) => r.data)
export const deleteAdminCoupon = (id: number) => api.delete<void>(`${A}/coupons/${seg(id)}`)

/* ---------- Website settings ---------- */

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

/* ---------- FAQs ---------- */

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

/** Every FAQ matching `params` (all pages at the server max of 50), so reordering sees the whole scope. */
export async function listAdminFaqs(params: AdminParams, signal?: AbortSignal): Promise<{ data: AdminFaq[] }> {
  const get = (page: number) => api.get<Paginated<AdminFaq>>(`${A}/faqs`, { query: { ...params, per_page: 50, page }, signal })
  const first = await get(1)
  const data = [...first.data]
  for (let page = 2; page <= (first.meta?.last_page ?? 1); page++) data.push(...(await get(page)).data)
  return { data }
}
export const createAdminFaq = (body: AdminFaqBody) => api.post<{ data: AdminFaq }>(`${A}/faqs`, body)
export const updateAdminFaq = (id: number, body: AdminFaqBody) => api.patch<{ data: AdminFaq }>(`${A}/faqs/${seg(id)}`, body)
export const deleteAdminFaq = (id: number) => api.delete<void>(`${A}/faqs/${seg(id)}`)
export const reorderAdminFaqs = (ids: number[], scope?: AdminFaqScope) =>
  api.post<unknown>(`${A}/faqs/reorder`, scope ? { ids, scope } : { ids })

/* ---------- Contact messages ---------- */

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

/* ---------- Audit log ---------- */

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

/* ---------- Schedule: events, courses and the combined list (DRAFT ADR-019) ---------- */

export type AdminScheduleType = 'EXAM' | 'COURSE' | 'EVENT'

/** A row of GET /admin/schedule; `extra` is {skill, kind} for exams, {sessions_count, enrolled_count} for courses. */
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

/** `sessions` replaces the list when present: a row with `id` is updated, without is created, unlisted rows are removed. */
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
export const deleteAdminEvent = (id: string) => api.delete<void>(`${A}/events/${seg(id)}`)

export const getAdminCourse = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminCourse }>(`${A}/courses/${seg(id)}`, { signal }).then((r) => r.data)
export const createAdminCourse = (body: AdminCourseBody) => api.post<{ data: AdminCourse }>(`${A}/courses`, body).then((r) => r.data)
export const updateAdminCourse = (id: string, body: AdminCourseBody) =>
  api.patch<{ data: AdminCourse }>(`${A}/courses/${seg(id)}`, body).then((r) => r.data)
export const deleteAdminCourse = (id: string) => api.delete<void>(`${A}/courses/${seg(id)}`)
