import { useId, useState } from 'react'
import {
  BookOpen,
  Clock3,
  FileCheck2,
  LockKeyhole,
  Search,
  SlidersHorizontal,
} from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { Seo } from '../../seo'
import { formatDuration } from './libraryUtils'
import {
  SAMPLE_LIBRARY_RESOURCES,
  type LibraryFilter,
  type LibraryResource,
} from './libraryData'
import './library.css'

const FILTERS: { value: LibraryFilter; labelKey: MessageKey }[] = [
  { value: 'all', labelKey: 'library.filters.all' },
  { value: 'full', labelKey: 'library.filters.full' },
  { value: 'skill', labelKey: 'library.filters.skill' },
  { value: 'part', labelKey: 'library.filters.part' },
  { value: 'course', labelKey: 'library.filters.course' },
]

function ResourceCard({ resource }: { resource: LibraryResource }) {
  const { t } = useT()
  const Icon = resource.icon

  return (
    <Card
      as="article"
      padding="none"
      className="lib-card"
      aria-labelledby={`library-resource-${resource.id}`}
    >
      <div className={`lib-card__cover lib-card__cover--${resource.coverTone}`}>
        {resource.imageUrl ? (
          <img className="lib-card__image" src={resource.imageUrl} alt="" loading="lazy" />
        ) : (
          <span className="lib-card__art" aria-hidden="true">
            <Icon size={42} strokeWidth={1.6} />
          </span>
        )}
        <div className="lib-card__cover-badges">
          {resource.isNew && (
            <span className="lib-cover-badge lib-cover-badge--new">
              {t('library.new')}
            </span>
          )}
          {resource.requiredPlan && (
            <span className={`lib-cover-badge lib-cover-badge--${resource.requiredPlan}`}>
              <LockKeyhole size={12} aria-hidden="true" />
              {t(`library.plan.${resource.requiredPlan}`)}
            </span>
          )}
        </div>
        <span className="lib-card__cover-caption" aria-hidden="true">
          {t(resource.tagKey)}
        </span>
      </div>
      <div className="lib-card__body">
        <div className="lib-card__tag-row">
          <Badge
            tone={resource.kind === 'course' ? 'info' : 'accent'}
            className="lib-card__tag"
          >
            {t(resource.tagKey)}
          </Badge>
          {resource.kind === 'course' && resource.includesTest && (
            <Badge
              tone="success"
              className="lib-card__course-flag"
            >
              {t('library.includesTest')}
            </Badge>
          )}
        </div>
        <h2 id={`library-resource-${resource.id}`} className="lib-card__title">
          {resource.title}
        </h2>
        <div className="lib-card__meta">
          {resource.kind === 'test' ? (
            <>
              <span>
                <FileCheck2 size={14} aria-hidden="true" />
                {t('library.questionCount', { count: resource.questionCount })}
              </span>
              <span>
                <Clock3 size={14} aria-hidden="true" />
                {formatDuration(resource.durationMinutes, t)}
              </span>
            </>
          ) : (
            <>
              <span>
                <BookOpen size={14} aria-hidden="true" />
                {t('library.lessonCount', { count: resource.lessonCount })}
              </span>
              <span>
                <Clock3 size={14} aria-hidden="true" />
                {formatDuration(resource.durationMinutes, t)}
              </span>
            </>
          )}
        </div>
        {resource.progressPercent !== undefined && (
          <div className="lib-card__progress">
            <div className="lib-card__progress-copy">
              <span>{t('library.inProgress')}</span>
              <span>{t('library.progressPercent', { percent: resource.progressPercent })}</span>
            </div>
            <div
              className="lib-card__progress-track"
              role="progressbar"
              aria-label={t('library.progressLabel', { percent: resource.progressPercent })}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={resource.progressPercent}
            >
              <span style={{ width: `${resource.progressPercent}%` }} />
            </div>
          </div>
        )}
      </div>
    </Card>
  )
}

export default function LibraryPage() {
  const { t } = useT()
  const filterPanelId = useId()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<LibraryFilter>('all')
  const [planFilter, setPlanFilter] = useState<'all' | 'free' | 'plus' | 'premium'>('all')
  const [newOnly, setNewOnly] = useState(false)
  const [filterPanelOpen, setFilterPanelOpen] = useState(false)
  const [sort, setSort] = useState<'newest' | 'name'>('newest')
  const activeFilterCount =
    Number(filter !== 'all') + Number(planFilter !== 'all') + Number(newOnly)
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const resources = SAMPLE_LIBRARY_RESOURCES.filter((resource) => {
    const matchesFilter = filter === 'all' || resource.category === filter
    const matchesPlan =
      planFilter === 'all' ||
      (planFilter === 'free' ? !resource.requiredPlan : resource.requiredPlan === planFilter)
    const matchesNew = !newOnly || resource.isNew
    const matchesQuery =
      !normalizedQuery ||
      resource.title.toLocaleLowerCase().includes(normalizedQuery) ||
      t(resource.tagKey).toLocaleLowerCase().includes(normalizedQuery)
    return matchesFilter && matchesPlan && matchesNew && matchesQuery
  })
  resources.sort((a, b) =>
    sort === 'name' ? a.title.localeCompare(b.title) : b.addedAt - a.addedAt,
  )
  const clearFilters = () => {
    setQuery('')
    setFilter('all')
    setPlanFilter('all')
    setNewOnly(false)
  }

  return (
    <div className="lib-page">
      <Seo title={t('library.seoTitle')} noindex canonicalPath={false} />
      <header className="lib-page__header">
        <h1 className="visually-hidden">{t('library.title')}</h1>
        <Badge className="lib-page__sample-tag">{t('library.sampleData')}</Badge>
      </header>

      <div className="lib-controls">
        <label className="lib-search">
          <Search size={18} aria-hidden="true" />
          <span className="visually-hidden">{t('library.searchLabel')}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('library.searchPlaceholder')}
          />
        </label>
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<SlidersHorizontal size={16} aria-hidden="true" />}
          className="lib-filter-toggle"
          aria-expanded={filterPanelOpen}
          aria-controls={filterPanelId}
          onClick={() => setFilterPanelOpen((open) => !open)}
        >
          {t('library.filters.button')}
          {activeFilterCount > 0 && (
            <span className="lib-filter-toggle__count">{activeFilterCount}</span>
          )}
        </Button>
      </div>

      <div
        id={filterPanelId}
        className="lib-filter-panel"
        role="region"
        aria-label={t('library.filters.advanced')}
        hidden={!filterPanelOpen}
      >
        <label className="lib-filter-panel__select">
          <span>{t('library.filters.planLabel')}</span>
          <select
            value={planFilter}
            onChange={(event) => {
              const nextPlan = event.currentTarget.value
              if (
                nextPlan === 'all' ||
                nextPlan === 'free' ||
                nextPlan === 'plus' ||
                nextPlan === 'premium'
              ) {
                setPlanFilter(nextPlan)
              }
            }}
          >
            <option value="all">{t('library.filters.allPlans')}</option>
            <option value="free">{t('library.filters.free')}</option>
            <option value="plus">{t('library.plan.plus')}</option>
            <option value="premium">{t('library.plan.premium')}</option>
          </select>
        </label>
        <label className="lib-filter-panel__check">
          <input
            type="checkbox"
            checked={newOnly}
            onChange={(event) => setNewOnly(event.target.checked)}
          />
          <span>{t('library.filters.newOnly')}</span>
        </label>
        {activeFilterCount > 0 && (
          <Button variant="link" size="sm" onClick={clearFilters}>
            {t('library.clearFilters')}
          </Button>
        )}
      </div>

      <div className="lib-filters" role="group" aria-label={t('library.filterLabel')}>
        {FILTERS.map(({ value, labelKey }) => (
          <button
            key={value}
            type="button"
            className={`lib-filter${filter === value ? ' is-active' : ''}`}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>

      <div className="lib-results-heading">
        <h2>{t('library.allResources')}</h2>
        <div className="lib-results-heading__tools">
          <span>{t('library.resultCount', { count: resources.length })}</span>
          <label className="lib-sort">
            <span>{t('library.sortLabel')}</span>
            <select
              value={sort}
              onChange={(event) => {
                const nextSort = event.currentTarget.value
                if (nextSort === 'newest' || nextSort === 'name') setSort(nextSort)
              }}
            >
              <option value="newest">{t('library.sort.newest')}</option>
              <option value="name">{t('library.sort.name')}</option>
            </select>
          </label>
        </div>
      </div>

      {resources.length > 0 ? (
        <section className="lib-grid" aria-label={t('library.resultsLabel')}>
          {resources.map((resource) => (
            <ResourceCard key={resource.id} resource={resource} />
          ))}
        </section>
      ) : (
        <Card className="lib-empty">
          <h2>{t('library.emptyTitle')}</h2>
          <p>{t('library.emptyDescription')}</p>
          <Button variant="secondary" size="sm" onClick={clearFilters}>
            {t('library.clearFilters')}
          </Button>
        </Card>
      )}
    </div>
  )
}
