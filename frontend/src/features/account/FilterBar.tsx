import { useCallback } from 'react'
import { useSearchParams } from 'react-router'
import { Button } from '../../components/ui/Button'
import { SearchField, Select } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import './account.css'

/** URL-synced list state: filters and `page` live in the query string (replace, no history spam). */
export function useListParams() {
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)

  const get = useCallback((key: string) => params.get(key) ?? '', [params])

  const set = useCallback(
    (updates: Record<string, string | null>, keepPage = false) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(updates)) {
            if (v === null || v === '' || v === 'all') next.delete(k)
            else next.set(k, v)
          }
          if (!keepPage) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  const setPage = useCallback((p: number) => set({ page: p > 1 ? String(p) : null }, true), [set])

  return { params, page, get, set, setPage }
}

export interface FilterDef {
  key: string
  label: string
  options: { value: string; label: string }[]
}

interface FilterBarProps {
  filters: FilterDef[]
  searchKey: string
  searchLabel: string
  get: (key: string) => string
  set: (updates: Record<string, string | null>) => void
}

/** Selects (options come from the data, never invented) plus a debounced search and Clear. */
export function FilterBar({ filters, searchKey, searchLabel, get, set }: FilterBarProps) {
  const { t } = useT()
  const active = [...filters.map((f) => f.key), searchKey].some((k) => get(k) !== '')
  return (
    <div className="filters">
      {filters
        .filter((f) => f.options.length > 0)
        .map((f) => (
          <Select
            key={f.key}
            label={f.label}
            fieldClassName="filters__field"
            options={[{ value: 'all', label: t('common.all') }, ...f.options]}
            value={get(f.key) || 'all'}
            onChange={(e) => set({ [f.key]: e.target.value })}
          />
        ))}
      <div role="search" className="filters__search">
        <SearchField
          label={searchLabel}
          autoComplete="off"
          // Re-mount when the URL value is cleared elsewhere (Clear filters).
          key={get(searchKey) === '' ? 'empty' : 'set'}
          defaultValue={get(searchKey)}
          onDebouncedChange={(v) => set({ [searchKey]: v.trim() })}
        />
      </div>
      {active && (
        <Button
          variant="ghost"
          onClick={() => set({ ...Object.fromEntries(filters.map((f) => [f.key, null])), [searchKey]: null })}
        >
          {t('common.clearFilters')}
        </Button>
      )}
    </div>
  )
}

export function hasActiveFilters(get: (key: string) => string, keys: string[]): boolean {
  return keys.some((k) => get(k) !== '')
}
