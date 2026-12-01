import { useCallback, useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'
import { getPackages, queryKeys } from '../../api'
import { withAuthDialogParams } from '../auth/authDialogUrl'
import {
  activeFilterCount,
  parseFilters,
  serializeFilters,
  toApiParams,
  type PackageFilters,
} from './filters'
import { EMPTY_OPTIONS, deriveOptions, type FilterOptions } from './options'

const normalize = (f: PackageFilters) => parseFilters(serializeFilters(f))

export interface UpdateOptions {
  /** Search typing replaces the history entry; every other change pushes. */
  replace?: boolean
}

/**
 * The URL is the single source of truth. Reading sanitizes (invalid values dropped, the cleaned
 * URL replaces the dirty one); writing keeps a stable param order, omits defaults and resets
 * the page unless the update sets one.
 */
export function usePackageFilters() {
  const [params, setParams] = useSearchParams()
  const raw = params.toString()
  const filters = useMemo(() => parseFilters(new URLSearchParams(raw)), [raw])

  useEffect(() => {
    // The auth dialog's parameters (`?auth=` over the catalog) are not filters but must survive.
    const canonical = withAuthDialogParams(serializeFilters(filters), new URLSearchParams(raw)).toString()
    if (canonical !== raw) setParams(canonical, { replace: true })
  }, [filters, raw, setParams])

  const update = useCallback(
    (partial: Partial<PackageFilters>, options: UpdateOptions = {}) => {
      const next = normalize({ ...filters, ...partial, page: partial.page ?? 1 })
      setParams((prev) => withAuthDialogParams(serializeFilters(next), prev), { replace: options.replace })
    },
    [filters, setParams],
  )

  /** Clears every param, including q and sort. */
  const clear = useCallback(() => setParams((prev) => withAuthDialogParams(new URLSearchParams(), prev)), [setParams])

  /** Replaces the URL without pushing (used to clamp the page). */
  const replacePage = useCallback(
    (page: number) =>
      setParams((prev) => withAuthDialogParams(serializeFilters({ ...filters, page }), prev), { replace: true }),
    [filters, setParams],
  )

  return { filters, update, clear, replacePage, activeCount: activeFilterCount(filters) }
}

export function usePackageList(filters: PackageFilters) {
  const params = toApiParams(filters)
  return useQuery({
    queryKey: queryKeys.packages.list(params),
    queryFn: ({ signal }) => getPackages(params, signal),
    placeholderData: keepPreviousData,
  })
}

/** Distinct validity and test options derived from an unfiltered fetch (no facets endpoint exists). */
export function useFilterOptions(): FilterOptions {
  const query = useQuery({
    queryKey: ['packages', 'options'] as const,
    queryFn: ({ signal }) => getPackages({ per_page: 50 }, signal),
    staleTime: 5 * 60_000,
  })
  return useMemo(() => {
    if (query.isError) return { ...EMPTY_OPTIONS, status: 'error' as const }
    if (!query.data) return EMPTY_OPTIONS
    return deriveOptions(query.data.data)
  }, [query.data, query.isError])
}

/** Debounced `meta.total` for draft filters in the mobile sheet (per_page=1, total only). */
export function useCountPreview(draft: PackageFilters, enabled: boolean): number | undefined {
  const params = toApiParams({ ...draft, page: 1 }, { per_page: 1 })
  const key = JSON.stringify(params)
  const [debouncedKey, setDebouncedKey] = useState(key)
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedKey(key), 300)
    return () => window.clearTimeout(t)
  }, [key])
  const settled = debouncedKey === key
  const query = useQuery({
    queryKey: queryKeys.packages.list(JSON.parse(debouncedKey) as ReturnType<typeof toApiParams>),
    queryFn: ({ signal }) => getPackages(JSON.parse(debouncedKey), signal),
    enabled,
  })
  return settled && enabled ? query.data?.meta.total : undefined
}
