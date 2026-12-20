import { api, type QueryParams } from './client'
import type { ExamMode, ExamModule, ExamSkill, PublicationStatus } from './questionBank'
import type { Paginated } from './types'

/** Sellable exam bundles (ADR-023). Shapes follow docs/api/API_CONTRACT.md "Exam bundles". */

const seg = (v: string | number) => encodeURIComponent(String(v))
const ADMIN = '/api/v1/admin'

export type BundleStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
export type GrantSource = 'PURCHASE' | 'TRIAL' | 'ADMIN'
export type GrantStatus = 'ACTIVE' | 'EXPIRED' | 'REVOKED'
export type BundleCurrency = 'USD' | 'VND'

/** Counts of the current tests. `part_tests` = PART_TEST, `full_tests` = SKILL_TEST or FULL_MOCK. */
export interface BundleCounts {
  total?: number
  reading: number
  listening: number
  part_tests: number
  full_tests: number
}

/** One group of the "20 Reading Part 1 tests" breakdown (computed from item lists). */
export interface BundleCountGroup {
  skill: ExamSkill | null
  kind: ExamMode
  part_number: number | null
  count: number
}

/** A test inside a bundle (admin detail and the student detail share these fields). */
export interface BundleItem {
  exam_set_id: string
  slug: string
  title: string
  kind: ExamMode
  skill: ExamSkill | null
  part_number: number | null
}

/* ---------- Admin ---------- */

export interface AdminBundleItem extends BundleItem {
  module: ExamModule
  set_status: PublicationStatus
  sale_only: boolean
  position: number
  added_at: string
}

export interface AdminBundle {
  id: string
  slug: string
  title_en: string
  title_vi: string
  description_en: string | null
  description_vi: string | null
  thumbnail_url: string | null
  /** Integer minor units (ADR-004); 0 = free trial. */
  price_amount: number
  currency: BundleCurrency
  validity_days: number
  is_trial: boolean
  status: BundleStatus
  position: number
  counts: Required<BundleCounts>
  /** Distinct users with a usable grant. */
  learners_active: number
  /** Detail only: the CURRENT items, in order. */
  items?: AdminBundleItem[]
  /** Detail only: soft-removed rows (not listed; add the set again from the picker). */
  removed_count?: number
  created_at: string
  updated_at: string
}

export interface BundleBody {
  title_en?: string
  title_vi?: string
  description_en?: string | null
  description_vi?: string | null
  price_amount?: number
  currency?: BundleCurrency
  validity_days?: number
}

export interface BundleGrant {
  /** Numeric id. */
  id: number
  user: { id: number | string; name: string; email: string }
  source: GrantSource
  status: GrantStatus
  starts_at: string
  expires_at: string
  revoked_at: string | null
  created_at: string
}

/** Exam set row of the picker (`GET /admin/exam-sets` with `bundle_id`). */
export interface PickerExamSet {
  id: string
  slug: string
  title: string
  kind: ExamMode
  skill: ExamSkill | null
  status: PublicationStatus
  part_number?: number | null
  sale_only?: boolean
  in_bundle?: boolean
}

export const listAdminBundles = (params: QueryParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminBundle>>(`${ADMIN}/exam-bundles`, { query: params, signal })
export const getAdminBundle = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminBundle }>(`${ADMIN}/exam-bundles/${seg(id)}`, { signal }).then((r) => r.data)
export const createAdminBundle = (body: BundleBody) =>
  api.post<{ data: AdminBundle }>(`${ADMIN}/exam-bundles`, body).then((r) => r.data)
export const updateAdminBundle = (id: string, body: BundleBody) =>
  api.patch<{ data: AdminBundle }>(`${ADMIN}/exam-bundles/${seg(id)}`, body).then((r) => r.data)
export const publishAdminBundle = (id: string) =>
  api.post<{ data: AdminBundle }>(`${ADMIN}/exam-bundles/${seg(id)}/publish`).then((r) => r.data)
export const archiveAdminBundle = (id: string) =>
  api.post<{ data: AdminBundle }>(`${ADMIN}/exam-bundles/${seg(id)}/archive`).then((r) => r.data)
/** Cover image: multipart field `thumbnail`, PNG or JPEG up to 2 MB. */
export const uploadAdminBundleThumbnail = (id: string, file: File) => {
  const form = new FormData()
  form.append('thumbnail', file)
  return api.post<{ data: AdminBundle }>(`${ADMIN}/exam-bundles/${seg(id)}/thumbnail`, form).then((r) => r.data)
}
export const removeAdminBundleThumbnail = (id: string) =>
  api.delete<{ data: AdminBundle }>(`${ADMIN}/exam-bundles/${seg(id)}/thumbnail`).then((r) => r?.data)
/** Appends sets (1..200 per request); a soft-removed set is re-activated on its old row. */
export const addAdminBundleItems = (id: string, examSetIds: string[]) =>
  api.post<{ data: AdminBundle }>(`${ADMIN}/exam-bundles/${seg(id)}/items`, { exam_set_ids: examSetIds }).then((r) => r.data)
/** Soft removal: learners who already hold the bundle keep access. 409 `bundle_needs_items` on the last item of a published bundle. */
export const removeAdminBundleItem = (id: string, examSetId: string) =>
  api.delete<{ data: AdminBundle }>(`${ADMIN}/exam-bundles/${seg(id)}/items/${seg(examSetId)}`).then((r) => r?.data)
export const reorderAdminBundleItems = (id: string, examSetIds: string[]) =>
  api.put<{ data: AdminBundle }>(`${ADMIN}/exam-bundles/${seg(id)}/items/order`, { exam_set_ids: examSetIds }).then((r) => r.data)
export const listAdminBundleGrants = (id: string, signal?: AbortSignal) =>
  api.get<{ data: BundleGrant[] }>(`${ADMIN}/exam-bundles/${seg(id)}/grants`, { signal }).then((r) => r.data)
export const grantAdminBundle = (id: string, body: { email: string; expires_at?: string | null }) =>
  api.post<{ data: BundleGrant }>(`${ADMIN}/exam-bundles/${seg(id)}/grants`, body).then((r) => r.data)
export const revokeAdminBundleGrant = (grantId: number) =>
  api.post<{ data: BundleGrant }>(`${ADMIN}/exam-bundle-grants/${seg(grantId)}/revoke`).then((r) => r.data)

/* ---------- Student ---------- */

export interface StudentBundle {
  id: string
  slug: string
  title_en: string
  title_vi: string
  description_en: string | null
  description_vi: string | null
  thumbnail_url: string | null
  price_amount: number
  currency: BundleCurrency
  validity_days: number
  is_trial: boolean
  tests_count: number
  counts: BundleCounts
  /** First 5 test titles. */
  sample_titles: string[]
  /** The learner has a usable grant now. */
  owned: boolean
  /** End of the usable grant, else null. */
  expires_at: string | null
  /** A trial bundle never claimed by this learner and not owned now. */
  can_claim_trial: boolean
  /** Detail endpoint only. */
  items?: BundleItem[]
}

export type StudentBundleSummary = Pick<
  StudentBundle,
  'id' | 'slug' | 'title_en' | 'title_vi' | 'thumbnail_url' | 'price_amount' | 'currency' | 'validity_days' | 'is_trial'
>

export interface MyBundle {
  grant_id: number
  source: GrantSource
  status: GrantStatus
  starts_at: string
  expires_at: string
  revoked_at: string | null
  tests_count: number
  bundle: StudentBundleSummary
}

/** A bundle a locked (sale-only) test can be opened with, as `bundle_required` lists it. */
export interface BundleRef {
  id: string
  slug: string
  title_en: string
  title_vi: string
  price_amount: number
  currency: string
  is_trial: boolean
}

export const listBundles = (signal?: AbortSignal) =>
  api.get<{ data: StudentBundle[] }>('/api/v1/bundles', { signal }).then((r) => r.data)
export const getBundle = (slug: string, signal?: AbortSignal) =>
  api.get<{ data: StudentBundle }>(`/api/v1/bundles/${seg(slug)}`, { signal }).then((r) => r.data)
/** Free trial: no payment (409 `trial_already_claimed` after a first claim). */
export const claimBundle = (slug: string) =>
  api.post<{ data: MyBundle }>(`/api/v1/bundles/${seg(slug)}/claim`).then((r) => r.data)
/** Paid: the backend answers 503 `payment_provider_unavailable` until a provider exists. */
export const purchaseBundle = (slug: string, idempotencyKey: string) =>
  api.post<unknown>(`/api/v1/bundles/${seg(slug)}/purchase`, undefined, { headers: { 'Idempotency-Key': idempotencyKey } })
export const listMyBundles = (signal?: AbortSignal) =>
  api.get<{ data: MyBundle[] }>('/api/v1/me/bundles', { signal }).then((r) => r.data)
