import { api } from './client'
import type { Money, Paginated, ValidityUnit } from './types'

/** Types and calls for the Sprint 3 auth and account endpoints (docs/api-contract.md). */

export type UserRole = 'CUSTOMER' | 'ADMIN'

export interface User {
  id: number
  name: string
  email: string
  phone: string | null
  locale: string | null
  role: UserRole
  email_verified: boolean
  email_verified_at: string | null
  created_at: string
}

export interface MessageResponse {
  message: string
}

export interface LoginPayload {
  email: string
  password: string
}

export interface RegisterPayload {
  name: string
  email: string
  password: string
  password_confirmation: string
}

export interface ResetPasswordPayload {
  token: string
  email: string
  password: string
  password_confirmation: string
}

export interface VerifyEmailParams {
  id: string
  hash: string
  expires: string
  signature: string
}

export interface ProfilePayload {
  name?: string
  phone?: string | null
  locale?: string | null
}

export interface ChangePasswordPayload {
  current_password: string
  password: string
  password_confirmation: string
}

export interface SessionInfo {
  id: string
  current: boolean
  ip_address: string | null
  user_agent: string | null
  last_active_at: string | null
}

export type EntitlementState = 'ACTIVE' | 'SCHEDULED' | 'SUSPENDED' | 'EXPIRED' | 'EXHAUSTED' | 'REVOKED'

export interface Entitlement {
  id: number
  package_name: string
  package_slug: string | null
  kind: string
  source: string
  state: EntitlementState
  tests_total: number | null
  tests_used: number
  tests_remaining: number | null
  unlimited_tests: boolean
  starts_at: string | null
  expires_at: string | null
}

export interface Payment {
  id: string
  order_id: string
  provider: string
  method: string
  status: string
  amount: Money
  is_test: boolean
  paid_at: string | null
  created_at: string
}

export interface OrderItem {
  package_name: string
  package_type: string
  quantity: number
  unit_price: Money
  original_unit_price: Money | null
  line_total: Money
  tests_total: number | null
  unlimited_tests: boolean
  validity: { value: number; unit: ValidityUnit } | null
}

export interface Order {
  id: string
  status: string
  payment_status: string
  subtotal: Money
  discount: Money
  total: Money
  coupon_code: string | null
  created_at: string
  fulfilled_at: string | null
  cancelled_at: string | null
  items: OrderItem[]
}

export interface AccountOverview {
  active_packages_count: number
  active_package: Entitlement | null
  tests_remaining: { limited: number; has_unlimited: boolean }
  nearest_expiry: string | null
  total_orders: number
  recent_transactions: Payment[]
}

export interface PageParams {
  page?: number
  per_page?: number
}

/* ---------- auth ---------- */

// Login and register must not trigger the global session-expired flow on a 401.
export const register = (body: RegisterPayload, signal?: AbortSignal) =>
  api.post<{ data: User }>('/api/v1/auth/register', body, { signal, skipAuthHandler: true })

export const login = (body: LoginPayload, signal?: AbortSignal) =>
  api.post<{ data: User }>('/api/v1/auth/login', body, { signal, skipAuthHandler: true })

export const logout = (signal?: AbortSignal) =>
  api.post<void>('/api/v1/auth/logout', undefined, { signal, skipAuthHandler: true })

export const forgotPassword = (email: string, signal?: AbortSignal) =>
  api.post<MessageResponse>('/api/v1/auth/forgot-password', { email }, { signal })

export const resetPassword = (body: ResetPasswordPayload, signal?: AbortSignal) =>
  api.post<MessageResponse>('/api/v1/auth/reset-password', body, { signal })

/** The emailed link carries these four values; they are forwarded as the contract describes. */
export const verifyEmail = (p: VerifyEmailParams, signal?: AbortSignal) =>
  api.post<{ message: string; data: { email_verified: boolean } }>(
    `/api/v1/auth/email/verify/${encodeURIComponent(p.id)}/${encodeURIComponent(p.hash)}`,
    undefined,
    { signal, query: { expires: p.expires, signature: p.signature }, skipAuthHandler: true },
  )

export const resendVerification = (signal?: AbortSignal) =>
  api.post<MessageResponse>('/api/v1/auth/email/resend', undefined, { signal })

/* ---------- me ---------- */

/** Bootstrap call: a 401 here just means "guest", not an expired session. */
export const getMe = (signal?: AbortSignal) =>
  api.get<{ data: User }>('/api/v1/me', { signal, skipAuthHandler: true })

export const updateMe = (body: ProfilePayload, signal?: AbortSignal) =>
  api.patch<{ data: User }>('/api/v1/me', body, { signal })

export const changePassword = (body: ChangePasswordPayload, signal?: AbortSignal) =>
  api.put<MessageResponse>('/api/v1/me/password', body, { signal })

export const getSessions = (signal?: AbortSignal) =>
  api.get<{ data: SessionInfo[] }>('/api/v1/me/sessions', { signal })

export const revokeSession = (id: string, signal?: AbortSignal) =>
  api.delete<void>(`/api/v1/me/sessions/${encodeURIComponent(id)}`, { signal })

export const revokeOtherSessions = (signal?: AbortSignal) =>
  api.delete<{ data: { revoked: number } }>('/api/v1/me/sessions', { signal })

/* ---------- account (dashboard) ---------- */

export const getOverview = (signal?: AbortSignal) =>
  api.get<{ data: AccountOverview }>('/api/v1/account/overview', { signal })

export const getAccountPackages = (status?: 'active' | 'expired', signal?: AbortSignal) =>
  api.get<Paginated<Entitlement>>('/api/v1/account/packages', { signal, query: { status, per_page: 50 } })

export const getAccountOrders = (params: PageParams = {}, signal?: AbortSignal) =>
  api.get<Paginated<Order>>('/api/v1/account/orders', { signal, query: { ...params } })

export const getAccountPayments = (params: PageParams = {}, signal?: AbortSignal) =>
  api.get<Paginated<Payment>>('/api/v1/account/payments', { signal, query: { ...params } })
