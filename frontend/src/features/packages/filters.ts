import type { PackageListParams, PackageSort, PackageType, ValidityUnit } from '../../api'
import { PAGE_SIZE } from '../constants'

export const PACKAGE_TYPES: PackageType[] = ['TEST_QUANTITY', 'MONTHLY', 'YEARLY', 'HYBRID']
export const VALIDITY_UNITS: ValidityUnit[] = ['DAY', 'MONTH', 'YEAR']
export const SORTS: PackageSort[] = ['display_order', 'popularity', 'price_asc', 'price_desc', 'newest']
export const DEFAULT_SORT: PackageSort = 'display_order'
export const MAX_QUERY_LENGTH = 100

export interface PackageFilters {
  q: string
  type?: PackageType
  validityUnit?: ValidityUnit
  validityValue?: number
  /** true: unlimited only, false: limited only. */
  unlimited?: boolean
  testsMin?: number
  testsMax?: number
  featured: boolean
  sort: PackageSort
  page: number
}

export const EMPTY_FILTERS: PackageFilters = { q: '', featured: false, sort: DEFAULT_SORT, page: 1 }

/** URL param order is stable so shared URLs are stable. */
export const PARAM_ORDER = [
  'q',
  'type',
  'validity_unit',
  'validity_value',
  'unlimited',
  'tests_min',
  'tests_max',
  'featured',
  'sort',
  'page',
] as const

const INT = /^\d{1,9}$/

function parseInt10(raw: string | null): number | undefined {
  if (raw == null || !INT.test(raw.trim())) return undefined
  return Number.parseInt(raw.trim(), 10)
}

/** Reads and sanitizes URL params. Invalid values are dropped silently (the API would 422 on them). */
export function parseFilters(params: URLSearchParams): PackageFilters {
  const f: PackageFilters = { ...EMPTY_FILTERS }

  f.q = (params.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH).trim()

  const type = params.get('type')
  if (type && (PACKAGE_TYPES as string[]).includes(type)) f.type = type as PackageType

  const unit = params.get('validity_unit')
  const value = parseInt10(params.get('validity_value'))
  if (unit && (VALIDITY_UNITS as string[]).includes(unit) && value !== undefined && value >= 1 && value <= 65535) {
    f.validityUnit = unit as ValidityUnit
    f.validityValue = value
  }

  const unlimited = params.get('unlimited')
  if (unlimited === '1') f.unlimited = true
  else if (unlimited === '0') f.unlimited = false

  let min = parseInt10(params.get('tests_min'))
  let max = parseInt10(params.get('tests_max'))
  if (f.unlimited === true) {
    min = undefined
    max = undefined
  }
  if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min]
  f.testsMin = min
  f.testsMax = max

  if (params.get('featured') === '1') f.featured = true

  const sort = params.get('sort')
  if (sort && (SORTS as string[]).includes(sort)) f.sort = sort as PackageSort

  const page = parseInt10(params.get('page'))
  if (page !== undefined && page >= 1) f.page = page

  return f
}

/** Canonical query string: stable order, defaults and empties omitted. */
export function serializeFilters(f: PackageFilters): URLSearchParams {
  const p = new URLSearchParams()
  if (f.q) p.set('q', f.q)
  if (f.type) p.set('type', f.type)
  if (f.validityUnit && f.validityValue !== undefined) {
    p.set('validity_unit', f.validityUnit)
    p.set('validity_value', String(f.validityValue))
  }
  if (f.unlimited !== undefined) p.set('unlimited', f.unlimited ? '1' : '0')
  if (f.testsMin !== undefined) p.set('tests_min', String(f.testsMin))
  if (f.testsMax !== undefined) p.set('tests_max', String(f.testsMax))
  if (f.featured) p.set('featured', '1')
  if (f.sort !== DEFAULT_SORT) p.set('sort', f.sort)
  if (f.page > 1) p.set('page', String(f.page))
  return p
}

/** Request params for GET /api/v1/packages. per_page is fixed and never in the URL. */
export function toApiParams(f: PackageFilters, overrides: Partial<PackageListParams> = {}): PackageListParams {
  const params: PackageListParams = { per_page: PAGE_SIZE }
  if (f.q) params.q = f.q
  if (f.type) params.type = f.type
  if (f.validityUnit && f.validityValue !== undefined) {
    params.validity_unit = f.validityUnit
    params.validity_value = f.validityValue
  }
  if (f.unlimited !== undefined) params.unlimited = f.unlimited
  if (f.testsMin !== undefined) params.tests_min = f.testsMin
  if (f.testsMax !== undefined) params.tests_max = f.testsMax
  if (f.featured) params.featured = true
  if (f.sort !== DEFAULT_SORT) params.sort = f.sort
  if (f.page > 1) params.page = f.page
  return { ...params, ...overrides }
}

/** Number of active filter groups (type, validity, tests, recommended). Search and sort are not counted. */
export function activeFilterCount(f: PackageFilters): number {
  let n = 0
  if (f.type) n++
  if (f.validityUnit) n++
  if (f.unlimited !== undefined || f.testsMin !== undefined || f.testsMax !== undefined) n++
  if (f.featured) n++
  return n
}

export function hasActiveFilters(f: PackageFilters): boolean {
  return activeFilterCount(f) > 0 || f.q !== ''
}

/** Filter fields only (search and sort live outside the sheet). */
export type FilterFields = Pick<
  PackageFilters,
  'type' | 'validityUnit' | 'validityValue' | 'unlimited' | 'testsMin' | 'testsMax' | 'featured'
>

export function pickFilterFields(f: PackageFilters): FilterFields {
  return {
    type: f.type,
    validityUnit: f.validityUnit,
    validityValue: f.validityValue,
    unlimited: f.unlimited,
    testsMin: f.testsMin,
    testsMax: f.testsMax,
    featured: f.featured,
  }
}
