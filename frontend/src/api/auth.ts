import { api, buildUrl } from './client'
import type { MyPlan } from './plan'
import type { Money, Paginated, ValidityUnit } from './types'

/** Types and calls for the Sprint 3 auth and account endpoints (docs/api-contract.md). */

export type UserRole = 'CUSTOMER' | 'ADMIN'

export interface User {
  id: number
  /** Full name (sign-up, Edit profile). */
  name: string
  /** What the user wants to be called (onboarding, Edit profile); null until set. Use `displayName`. */
  nickname: string | null
  email: string
  phone: string | null
  locale: string | null
  role: UserRole
  email_verified: boolean
  email_verified_at: string | null
  created_at: string
  /** Profile fields collected by the onboarding survey (ADR-014). */
  avatar_emoji: AvatarEmoji | null
  /** One of the ten bundled portrait illustrations. */
  avatar_id: AvatarPreset | null
  /** Authenticated, owner-only endpoint; no storage path is exposed. */
  avatar_image_url: string | null
  /** YYYY-MM-DD. */
  date_of_birth: string | null
  gender: Gender | null
  learning_goals: LearningGoals
  /** False for new customer accounts until POST /me/onboarding succeeds. */
  onboarding_completed: boolean
}

/** Server allow-list (config/onboarding.php). */
export const AVATAR_EMOJIS = [
  'cat',
  'dog',
  'fox',
  'panda',
  'koala',
  'tiger',
  'owl',
  'penguin',
  'unicorn',
  'frog',
  'rabbit',
  'hamster',
] as const
export type AvatarEmoji = (typeof AVATAR_EMOJIS)[number]

export const AVATAR_PRESETS = [
  'portrait-01',
  'portrait-02',
  'portrait-03',
  'portrait-04',
  'portrait-05',
  'portrait-06',
  'portrait-07',
  'portrait-08',
  'portrait-09',
  'portrait-10',
] as const
export type AvatarPreset = (typeof AVATAR_PRESETS)[number]

export const GENDERS = ['male', 'female', 'other', 'prefer_not_to_say'] as const
export type Gender = (typeof GENDERS)[number]

export const STUDY_PURPOSES = ['study_abroad', 'immigration', 'work', 'school', 'other'] as const
export type StudyPurpose = (typeof STUDY_PURPOSES)[number]

export const CURRENT_LEVELS = ['beginner', 'band_4_5', 'band_5_6', 'band_7_plus'] as const
export type CurrentLevel = (typeof CURRENT_LEVELS)[number]

export interface LearningGoals {
  /** 4.0-9.0 in 0.5 steps. */
  target_band: number | null
  /** YYYY-MM-DD. */
  exam_date: string | null
  study_purpose: StudyPurpose | null
  current_level: CurrentLevel | null
  /** Study time goals in minutes; null = never set (the app uses its defaults). Absent in older responses. */
  daily_study_minutes?: number | null
  weekly_study_minutes?: number | null
  monthly_study_minutes?: number | null
}

/**
 * Body of POST /me/onboarding; the same keys are optional on PATCH /me. The "What should we call you?"
 * answer is sent as `nickname`; the full name from sign-up stays as it is.
 */
export interface OnboardingPayload {
  nickname: string
  date_of_birth: string
  gender: Gender | null
  avatar_id?: AvatarPreset | null
  /** Legacy field accepted for accounts that already have an emoji avatar. */
  avatar_emoji?: AvatarEmoji | null
  /** Optional custom image; multipart requests are used only when this is present. */
  avatar_image?: File
  target_band: number
  exam_date: string | null
  study_purpose: StudyPurpose
  current_level: CurrentLevel
}

export interface MessageResponse {
  message: string
}

export interface LoginPayload {
  email: string
  password: string
  /** Keep the user signed in beyond the session lifetime (30-day cookie). */
  remember?: boolean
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

export interface ProfilePayload extends Partial<Omit<OnboardingPayload, 'nickname' | 'target_band'>> {
  name?: string
  /** Trimmed, at most 60 characters; null (or empty) clears it. */
  nickname?: string | null
  phone?: string | null
  locale?: string | null
  /** 4.0-9.0 in 0.5 steps; null clears it (study goals dialog). */
  target_band?: number | null
  /** Study time goals in minutes (daily 5-720, weekly 5-5040, monthly 5-21600; weekly >= daily, monthly >= weekly). */
  daily_study_minutes?: number | null
  weekly_study_minutes?: number | null
  monthly_study_minutes?: number | null
}

/** The name the app greets the user by: the nickname when set, otherwise the full name. */
export function displayName(user: Pick<User, 'name' | 'nickname'>): string {
  return user.nickname?.trim() || user.name
}

/** Short name for greetings ("Hi Ann"): the whole nickname when set, otherwise the first word of the full name. */
export function greetingName(user: Pick<User, 'name' | 'nickname'>): string {
  return user.nickname?.trim() || (user.name.trim().split(/\s+/)[0] ?? '')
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

/** Google / Facebook sign-in (ADR-012). */
export type SocialProvider = 'google' | 'facebook'

export const SOCIAL_PROVIDERS: readonly SocialProvider[] = ['google', 'facebook']

/** Brand names (not translated). */
export const SOCIAL_PROVIDER_NAMES: Record<SocialProvider, string> = { google: 'Google', facebook: 'Facebook' }

export interface SocialAccount {
  provider: SocialProvider
  email: string | null
  linked_at: string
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

export interface OrderPayment {
  id: string
  provider: string
  method: string
  status: string
  is_test: boolean
  reference: string | null
  amount: Money
  paid_at: string | null
  refunded_at: string | null
  created_at: string
  /** Detailed payloads only. */
  failure_reason?: string | null
  /** Detailed payloads only; non-null while PENDING when configured. Plain text, never HTML. */
  instructions?: { text?: string | null; fields?: { label: string; value: string }[] | null } | null
}

export interface Order {
  id: string
  number: string
  status: string
  payment_status: string
  subtotal: Money
  discount: Money
  total: Money
  coupon_code: string | null
  created_at: string
  fulfilled_at: string | null
  cancelled_at: string | null
  refunded_at: string | null
  items: OrderItem[]
  payment?: OrderPayment | null
}

export interface OrderDetail extends Order {
  payments: OrderPayment[]
  timeline: { event: string; at: string }[]
}

export type OrderStatusFilter = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'REFUNDED'

export interface AccountOverview {
  active_packages_count: number
  active_package: Entitlement | null
  tests_remaining: { limited: number; has_unlimited: boolean }
  nearest_expiry: string | null
  total_orders: number
  recent_transactions: Payment[]
  /** The learner's plan and monthly quotas (ADR-018); absent in older responses. */
  plan?: MyPlan
  /** Vocabulary word counts by state (VT-2); absent in older responses. */
  vocabulary?: { due_today: number; new: number; learning: number; reviewing: number; mastered: number; total: number }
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

/* ---------- session / me ---------- */

/**
 * Startup probe (GET /api/v1/auth/session): always 200 with `{ data: User | null }`. A guest gets
 * `data: null` instead of a 401, so the browser logs no failing request for visitors. Kept
 * isolated here so the bootstrap depends on no other endpoint. A failure (429, 5xx, network) is
 * NOT "guest": callers must keep their previous state; only `data: null` means guest.
 */
export const getSession = (signal?: AbortSignal) =>
  api.get<{ data: User | null }>('/api/v1/auth/session', { signal, skipAuthHandler: true })

/** Authenticated refresh: a 401 here means the session ended. */
export const getMe = (signal?: AbortSignal) =>
  api.get<{ data: User }>('/api/v1/me', { signal, skipAuthHandler: true })

export const updateMe = (body: ProfilePayload, signal?: AbortSignal) =>
  body.avatar_image
    ? api.post<{ data: User }>('/api/v1/me', payloadBody({ ...body, _method: 'PATCH' }), { signal })
    : api.patch<{ data: User }>('/api/v1/me', body, { signal })

export const completeOnboarding = (body: OnboardingPayload, signal?: AbortSignal) =>
  api.post<{ data: User }>('/api/v1/me/onboarding', payloadBody(body), { signal })

function payloadBody<T extends object>(body: T): T | FormData {
  const image = (body as { avatar_image?: File }).avatar_image
  if (!image) return body
  const form = new FormData()
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined) continue
    if (value instanceof File) form.append(key, value)
    else form.append(key, value === null ? '' : String(value))
  }
  return form
}

export const changePassword = (body: ChangePasswordPayload, signal?: AbortSignal) =>
  api.put<MessageResponse>('/api/v1/me/password', body, { signal })

export const getSessions = (signal?: AbortSignal) =>
  api.get<{ data: SessionInfo[] }>('/api/v1/me/sessions', { signal })

export const revokeSession = (id: string, signal?: AbortSignal) =>
  api.delete<void>(`/api/v1/me/sessions/${encodeURIComponent(id)}`, { signal })

export const revokeOtherSessions = (signal?: AbortSignal) =>
  api.delete<{ data: { revoked: number } }>('/api/v1/me/sessions', { signal })

/**
 * Full-page navigation target (never fetch) that starts the provider round trip. `next` must
 * already be a safe relative path; the server validates it again.
 */
export const socialRedirectUrl = (provider: SocialProvider, next?: string | null) =>
  buildUrl(`/api/v1/auth/${provider}/redirect`, { next })

export const getSocialAccounts = (signal?: AbortSignal) =>
  api.get<{ data: SocialAccount[] }>('/api/v1/me/social-accounts', { signal })

export const unlinkSocialAccount = (provider: SocialProvider, signal?: AbortSignal) =>
  api.delete<void>(`/api/v1/me/social-accounts/${provider}`, { signal })

/* ---------- account (dashboard) ---------- */

export const getOverview = (signal?: AbortSignal) =>
  api.get<{ data: AccountOverview }>('/api/v1/account/overview', { signal })

export const getAccountPackages = (status?: 'active' | 'expired', signal?: AbortSignal) =>
  api.get<Paginated<Entitlement>>('/api/v1/account/packages', { signal, query: { status, per_page: 50 } })

export const getAccountOrders = (
  params: PageParams & { status?: OrderStatusFilter } = {},
  signal?: AbortSignal,
) => api.get<Paginated<Order>>('/api/v1/account/orders', { signal, query: { ...params } })

export const getAccountOrder = (id: string, signal?: AbortSignal) =>
  api.get<{ data: OrderDetail }>(`/api/v1/account/orders/${encodeURIComponent(id)}`, { signal })

export const getAccountPayments = (params: PageParams = {}, signal?: AbortSignal) =>
  api.get<Paginated<Payment>>('/api/v1/account/payments', { signal, query: { ...params } })
