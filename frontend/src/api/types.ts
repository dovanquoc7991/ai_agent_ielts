/** Types mirroring the shared API envelopes. */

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

/** Flat map of public settings. Empty string/null/[] means "not configured". */
export type PublicSettings = Record<string, unknown>

export interface PublicSettingsResponse {
  data: PublicSettings
}
