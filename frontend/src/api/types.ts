/** Types mirroring docs/api-contract.md. */

export interface Money {
  /** Integer minor units (cents). */
  amount: number
  currency: string
}

export type PackageType = 'TEST_QUANTITY' | 'MONTHLY' | 'YEARLY' | 'HYBRID'
export type ValidityUnit = 'DAY' | 'MONTH' | 'YEAR'
export type PackageSort = 'display_order' | 'price_asc' | 'price_desc' | 'popularity' | 'newest'

export interface PackageFeature {
  label: string
  feature_key: string | null
  is_highlight: boolean
}

export interface ApiPackage {
  id: number
  slug: string
  name: string
  short_description: string
  type: PackageType
  price: Money
  original_price: Money | null
  discount_percent: number | null
  tests_total: number | null
  unlimited_tests: boolean
  validity: { value: number; unit: ValidityUnit } | null
  expires_with_duration: boolean
  is_featured: boolean
  max_quantity_per_order: number | null
  features: PackageFeature[]
}

export interface ApiPackageDetail extends ApiPackage {
  description: string | null
  usage_restrictions: string | null
  meta_title: string | null
  meta_description: string | null
  updated_at: string
}

export interface PaginationMeta {
  current_page: number
  per_page: number
  total: number
  last_page: number
  from?: number | null
  to?: number | null
}

export interface Paginated<T> {
  data: T[]
  links?: Record<string, string | null>
  meta: PaginationMeta
}

export interface PackageListParams {
  type?: PackageType
  validity_unit?: ValidityUnit
  validity_value?: number
  unlimited?: boolean
  tests_min?: number
  tests_max?: number
  featured?: boolean
  q?: string
  sort?: PackageSort
  page?: number
  per_page?: number
}

export interface PackageDetailResponse {
  data: ApiPackageDetail
  related: ApiPackage[]
}

/** Flat map of public settings. Empty string/null/[] means "not configured". */
export type PublicSettings = Record<string, unknown>

export interface PublicSettingsResponse {
  data: PublicSettings
}
