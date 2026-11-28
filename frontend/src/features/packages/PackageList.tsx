import type { FormEvent, Ref } from 'react'
import { ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react'
import type { ApiPackage, PackageSort } from '../../api'
import { Button } from '../../components/ui/Button'
import { cx } from '../../components/ui/cx'
import { SearchField, Select } from '../../components/ui/fields'
import { PackageCard } from '../../components/ui/PackageCard'
import { Skeleton } from '../../components/ui/Skeleton'
import { FEATURES } from '../constants'
import { SORTS } from './filters'
import { pageWindow, resultCountText } from './listText'

const SORT_LABELS: Record<PackageSort, string> = {
  display_order: 'Recommended',
  popularity: 'Most popular',
  price_asc: 'Price: low to high',
  price_desc: 'Price: high to low',
  newest: 'Newest',
}
const SORT_OPTIONS = SORTS.map((s) => ({ value: s, label: SORT_LABELS[s] }))

/* ---------- Toolbar ---------- */

export interface PackageToolbarProps {
  /** Local, uncommitted search text. */
  searchText: string
  onSearchText: (value: string) => void
  /** Debounced (300ms) or immediate (Enter) commit. */
  onSearchCommit: (value: string) => void
  sort: PackageSort
  onSort: (sort: PackageSort) => void
  /** Mobile: opens the filter sheet. */
  onOpenFilters?: () => void
  activeCount: number
  searchRef?: Ref<HTMLInputElement>
  layout: 'mobile' | 'wide'
}

export function PackageToolbar({
  searchText,
  onSearchText,
  onSearchCommit,
  sort,
  onSort,
  onOpenFilters,
  activeCount,
  searchRef,
  layout,
}: PackageToolbarProps) {
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSearchCommit(searchText)
  }
  return (
    <div className={cx('toolbar', `toolbar--${layout}`)}>
      <form role="search" aria-label="Search packages" onSubmit={submit} className="toolbar__search">
        <SearchField
          ref={searchRef}
          label="Search packages"
          fieldClassName={layout === 'mobile' ? 'field--label-hidden' : undefined}
          placeholder="Search by name or description"
          value={searchText}
          maxLength={100}
          autoComplete="off"
          onChange={(e) => onSearchText(e.target.value)}
          onDebouncedChange={onSearchCommit}
        />
      </form>
      <div className="toolbar__row">
        {layout === 'mobile' && onOpenFilters && (
          <Button
            variant="secondary"
            leftIcon={<SlidersHorizontal size={18} />}
            aria-haspopup="dialog"
            aria-label={activeCount > 0 ? `Filters, ${activeCount} active` : 'Filters'}
            onClick={onOpenFilters}
          >
            {activeCount > 0 ? `Filters (${activeCount})` : 'Filters'}
          </Button>
        )}
        <Select
          label="Sort by"
          value={sort}
          options={SORT_OPTIONS}
          fieldClassName="toolbar__sort"
          onChange={(e) => onSort(e.target.value as PackageSort)}
        />
      </div>
    </div>
  )
}

/* ---------- Result count ---------- */

export function ResultCount({
  total,
  filtered,
  q,
  updating,
  page,
  lastPage,
}: {
  total: number | undefined
  filtered: boolean
  q: string
  updating: boolean
  page: number
  lastPage: number
}) {
  const visible = total === undefined ? '' : resultCountText({ total, filtered, q, updating })
  const announce =
    total === undefined || updating
      ? ''
      : `${total} ${total === 1 ? 'package' : 'packages'} found${lastPage > 1 ? `. Page ${page} of ${lastPage}` : ''}`
  return (
    <>
      <p className="result-count">{visible}</p>
      <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {announce}
      </p>
    </>
  )
}

/* ---------- Grid ---------- */

export function PackageGrid({
  items,
  loading,
  dimmed,
  density,
  skeletons = 6,
}: {
  items: ApiPackage[]
  loading?: boolean
  dimmed?: boolean
  density: 'comfortable' | 'compact'
  skeletons?: number
}) {
  if (loading) {
    return (
      <ul className="pkgs" aria-hidden="true">
        {Array.from({ length: skeletons }, (_, i) => (
          <li key={i}>
            <Skeleton variant="card" />
          </li>
        ))}
      </ul>
    )
  }
  return (
    <ul className={cx('pkgs', dimmed && 'is-dim')} aria-label="Packages" aria-busy={dimmed || undefined}>
      {items.map((pkg) => (
        <li key={pkg.id}>
          <PackageCard pkg={pkg} purchaseEnabled={FEATURES.cartEnabled} density={density} />
        </li>
      ))}
    </ul>
  )
}

/* ---------- Pagination ---------- */

export function Pagination({
  page,
  pageCount,
  onChange,
}: {
  page: number
  pageCount: number
  onChange: (page: number) => void
}) {
  if (pageCount <= 1) return null
  return (
    <nav className="pagination" aria-label="Pagination">
      <Button
        variant="secondary"
        size="sm"
        leftIcon={<ChevronLeft size={16} />}
        aria-disabled={page <= 1 || undefined}
        onClick={() => page > 1 && onChange(page - 1)}
      >
        Previous
      </Button>
      <ul className="pagination__pages">
        {pageWindow(page, pageCount).map((n, i) =>
          n === null ? (
            <li key={`gap-${i}`} aria-hidden="true" className="pagination__gap">
              ...
            </li>
          ) : (
            <li key={n} className={cx(n !== page && 'pagination__optional')}>
              <button
                type="button"
                className={cx('pagination__page', n === page && 'is-current')}
                aria-current={n === page ? 'page' : undefined}
                aria-label={`Page ${n}`}
                onClick={() => n !== page && onChange(n)}
              >
                {n}
              </button>
            </li>
          ),
        )}
      </ul>
      <Button
        variant="secondary"
        size="sm"
        rightIcon={<ChevronRight size={16} />}
        aria-disabled={page >= pageCount || undefined}
        onClick={() => page < pageCount && onChange(page + 1)}
      >
        Next
      </Button>
    </nav>
  )
}
