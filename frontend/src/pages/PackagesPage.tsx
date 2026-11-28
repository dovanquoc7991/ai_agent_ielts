import { useEffect, useRef, useState } from 'react'
import { PageTransition } from '../components/motion/PageTransition'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { SkeletonRegion } from '../components/ui/Skeleton'
import { useBreakpoint } from '../components/ui/useMediaQuery'
import { FaqSection } from '../features/faq/FaqSection'
import { removalPatch, type ChipKey } from '../features/packages/chips'
import { FilterChips, FilterPanel } from '../features/packages/FilterControls'
import { FilterSheet } from '../features/packages/FilterSheet'
import type { FilterFields } from '../features/packages/filters'
import { DEFAULT_SORT, MAX_QUERY_LENGTH, hasActiveFilters } from '../features/packages/filters'
import { useFilterOptions, usePackageFilters, usePackageList } from '../features/packages/hooks'
import { PackageGrid, PackageToolbar, Pagination, ResultCount } from '../features/packages/PackageList'
import { useReducedMotion } from '../theme/useReducedMotion'
import { QueryError } from './QueryError'
import { Seo, breadcrumbLd, itemListLd } from '../seo'
import '../features/packages/packages.css'
import './pages.css'

export default function PackagesPage() {
  const bp = useBreakpoint()
  const reduced = useReducedMotion()
  const { filters, update, clear, replacePage, activeCount } = usePackageFilters()

  const options = useFilterOptions()
  const query = usePackageList(filters)
  const meta = query.data?.meta
  const items = query.data?.data ?? []
  const updating = query.isPlaceholderData

  /* search text: local input, committed to the URL (replace) after the debounce */
  const [text, setText] = useState(filters.q)
  const committed = useRef(filters.q)
  const latest = useRef({ update, q: filters.q })
  useEffect(() => {
    latest.current = { update, q: filters.q }
  })
  useEffect(() => {
    if (filters.q !== committed.current) {
      committed.current = filters.q
      setText(filters.q)
    }
  }, [filters.q])
  const commitSearch = (value: string) => {
    const q = value.trim().slice(0, MAX_QUERY_LENGTH)
    if (q === latest.current.q) return
    committed.current = q
    latest.current.update({ q }, { replace: true })
  }

  /* clamp an out-of-range page once a real (not placeholder) response arrives */
  useEffect(() => {
    if (!meta || updating) return
    if (meta.last_page <= 1 && filters.page > 1) replacePage(1)
    else if (meta.last_page > 1 && filters.page > meta.last_page) replacePage(meta.last_page)
  }, [meta, updating, filters.page, replacePage])

  const searchRef = useRef<HTMLInputElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [removed, setRemoved] = useState('')

  const filtered = activeCount > 0
  const anyActive = hasActiveFilters(filters)
  const catalogEmpty = !!meta && meta.total === 0 && !anyActive && !updating
  const noMatches = !!meta && meta.total === 0 && anyActive && !updating

  const goToPage = (page: number) => {
    update({ page })
    headingRef.current?.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
    headingRef.current?.focus({ preventScroll: true })
  }
  const clearAll = () => {
    clear()
    setRemoved('')
    searchRef.current?.focus()
  }
  const removeChip = (key: ChipKey, label: string) => {
    update(removalPatch(key))
    setRemoved(`Filter removed: ${label}`)
    headingRef.current?.focus({ preventScroll: true })
  }
  const applySheet = (fields: FilterFields) => {
    update(fields)
    setSheetOpen(false)
  }

  const toolbar = (
    <PackageToolbar
      layout={bp === 'mobile' ? 'mobile' : 'wide'}
      searchText={text}
      onSearchText={setText}
      onSearchCommit={commitSearch}
      sort={filters.sort}
      onSort={(sort) => update({ sort })}
      onOpenFilters={() => setSheetOpen(true)}
      activeCount={activeCount}
      searchRef={searchRef}
    />
  )

  const chips = (
    <FilterChips filters={filters} options={options} onRemove={removeChip} onClear={clearAll} />
  )

  const results = query.isError ? (
    <div>
      <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      {anyActive && (
        <div className="pkgs-page__retry">
          <Button variant="secondary" onClick={clearAll}>
            Clear filters
          </Button>
        </div>
      )}
    </div>
  ) : noMatches ? (
    <EmptyState
      title="No packages match your filters"
      description={
        filters.q && !filtered
          ? `No packages match "${filters.q}". Try a different term.`
          : 'Try removing a filter or searching a different term.'
      }
      action={
        <Button variant="secondary" onClick={clearAll}>
          Clear filters
        </Button>
      }
      headingLevel={3}
    />
  ) : (
    <>
      <SkeletonRegion
        loading={query.isPending}
        label="Loading packages"
        skeleton={<PackageGrid items={[]} loading density="comfortable" skeletons={bp === 'mobile' ? 3 : 6} />}
      >
        <PackageGrid items={items} dimmed={updating} density={bp === 'mobile' ? 'compact' : 'comfortable'} />
      </SkeletonRegion>
      {meta && <Pagination page={meta.current_page} pageCount={meta.last_page} onChange={goToPage} />}
    </>
  )

  return (
    <PageTransition>
      <Seo
        title={filters.page > 1 ? `IELTS Packages, page ${filters.page}` : 'IELTS Packages'}
        description="Compare IELTS mock test packages by number of tests, monthly or yearly access, and price."
        canonicalPath="/packages"
        noindex={hasActiveFilters(filters) || filters.sort !== DEFAULT_SORT || filters.page > 1}
        jsonLd={[
          itemListLd(items),
          breadcrumbLd([
            { name: 'Home', path: '/' },
            { name: 'IELTS Packages', path: '/packages' },
          ]),
        ]}
      />
      <div className="page pkgs-page">
        <header className="pkgs-page__head">
          <h1>IELTS Packages</h1>
          <p className="pkgs-page__lead">Compare mock test packages by number of tests, time, or both.</p>
        </header>

        {catalogEmpty ? (
          <EmptyState title="No packages available yet" description="Check back soon." headingLevel={2} />
        ) : (
          <div className={`pkgs-page__layout pkgs-page__layout--${bp}`}>
            {bp === 'desktop' && (
              <div className="pkgs-page__aside">
                <FilterPanel
                  variant="aside"
                  filters={filters}
                  options={options}
                  onChange={(partial) => update(partial)}
                  showClear={anyActive}
                  onClear={clearAll}
                />
              </div>
            )}
            <div className="pkgs-page__main">
              {toolbar}
              {bp === 'tablet' && (
                <FilterPanel variant="row" filters={filters} options={options} onChange={(partial) => update(partial)} />
              )}
              {chips}
              <div className="visually-hidden" role="status" aria-live="polite">
                {removed}
              </div>
              <ResultCount
                total={meta?.total}
                filtered={filtered}
                q={filters.q}
                updating={updating}
                page={meta?.current_page ?? filters.page}
                lastPage={meta?.last_page ?? 1}
              />
              <h2 ref={headingRef} tabIndex={-1} className="visually-hidden">
                Results
              </h2>
              {results}
            </div>
          </div>
        )}

        {sheetOpen && bp === 'mobile' && (
          <FilterSheet
            filters={filters}
            options={options}
            onApply={applySheet}
            onClose={() => setSheetOpen(false)}
          />
        )}
        <FaqSection scope="packages" variant="detail" />
      </div>
    </PageTransition>
  )
}
