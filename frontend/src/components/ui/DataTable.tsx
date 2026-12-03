import { useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ChevronsUpDown, MoreVertical } from 'lucide-react'
import { useT } from '../../i18n/i18nContext'
import { Button } from './Button'
import { Card } from './Card'
import { cx } from './cx'
import { ErrorState } from './ErrorState'
import { Menu, MenuItem } from './Menu'
import { Skeleton } from './Skeleton'
import { useMediaQuery } from './useMediaQuery'
import './table.css'

export interface DataColumn<T> {
  key: string
  header: string
  /** 1 always shown, 2 hidden below 640px table layout (cards show all), 3 hidden below 1024px. */
  priority: 1 | 2 | 3
  render?: (row: T) => ReactNode
  align?: 'start' | 'end'
  sortable?: boolean
  mobileLabel?: string
  isPrimary?: boolean
  nowrap?: boolean
}

export interface RowAction {
  label: string
  onSelect: () => void
  destructive?: boolean
  disabled?: boolean
}

export type SortState = { key: string; dir: 'asc' | 'desc' } | null

export interface DataTableProps<T> {
  columns: DataColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string | number
  caption: string
  sort?: SortState
  onSortChange?: (sort: SortState) => void
  loading?: boolean
  error?: boolean
  onRetry?: () => void
  emptyState: ReactNode
  rowActions?: (row: T) => RowAction[]
  pagination?: { page: number; pageCount: number; onChange: (page: number) => void }
  mobileMode?: 'cards' | 'scroll'
}

const cell = <T,>(c: DataColumn<T>, row: T): ReactNode =>
  c.render ? c.render(row) : (((row as Record<string, unknown>)[c.key] as ReactNode) ?? '')

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  sort = null,
  onSortChange,
  loading,
  error,
  onRetry,
  emptyState,
  rowActions,
  pagination,
  mobileMode = 'cards',
}: DataTableProps<T>) {
  const { t } = useT()
  const isMobile = useMediaQuery('(max-width: 639px)')
  const asCards = isMobile && mobileMode === 'cards'
  const [announce, setAnnounce] = useState('')

  const cycleSort = (key: string) => {
    if (!onSortChange) return
    if (!sort || sort.key !== key) onSortChange({ key, dir: 'asc' })
    else if (sort.dir === 'asc') onSortChange({ key, dir: 'desc' })
    else onSortChange(null)
  }

  const actionsMenu = (row: T) => {
    const actions = rowActions?.(row)
    if (!actions || actions.length === 0) return null
    return (
      <Menu
        placement="bottom-end"
        trigger={
          <Button variant="ghost" size="sm" iconOnly aria-label={t('common.rowActions')}>
            <MoreVertical size={18} aria-hidden="true" />
          </Button>
        }
      >
        {actions.map((a) => (
          <MenuItem key={a.label} onSelect={a.onSelect} destructive={a.destructive} disabled={a.disabled}>
            {a.label}
          </MenuItem>
        ))}
      </Menu>
    )
  }

  const goTo = (p: number) => {
    if (!pagination || p < 1 || p > pagination.pageCount) return
    pagination.onChange(p)
    setAnnounce(t('common.pageOf', { page: p, count: pagination.pageCount }))
  }

  const primary = columns.find((c) => c.isPrimary) ?? columns[0]
  const colCount = columns.length + (rowActions ? 1 : 0)

  let body: ReactNode
  if (error) {
    body = null
  } else if (asCards) {
    if (loading) {
      body = (
        <div className="dt-cards" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} variant="stat" />
          ))}
        </div>
      )
    } else if (rows.length === 0) {
      body = emptyState
    } else {
      body = (
        <ul className="dt-cards" role="list" aria-label={caption}>
          {rows.map((row) => (
            <Card as="li" key={rowKey(row)} padding="md" className="dt-card">
              <div className="dt-card__head">
                <div className="dt-card__title">{cell(primary, row)}</div>
                {actionsMenu(row)}
              </div>
              <dl className="dt-card__list">
                {columns
                  .filter((c) => c !== primary)
                  .map((c) => (
                    <div key={c.key} className={cx('dt-card__pair', c.align === 'end' && 'is-end')}>
                      <dt>{c.mobileLabel ?? c.header}</dt>
                      <dd>{cell(c, row)}</dd>
                    </div>
                  ))}
              </dl>
            </Card>
          ))}
        </ul>
      )
    }
  } else {
    body = (
      <div
        className={cx('dt-wrap', mobileMode === 'scroll' && 'is-scroll')}
        {...(mobileMode === 'scroll' ? { role: 'region', 'aria-label': caption, tabIndex: 0 } : {})}
      >
        <table className="dt">
          <caption className="visually-hidden">{caption}</caption>
          <thead>
            <tr>
              {columns.map((c) => {
                const active = sort?.key === c.key
                const ariaSort = c.sortable ? (active ? (sort?.dir === 'asc' ? 'ascending' : 'descending') : 'none') : undefined
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={ariaSort}
                    className={cx(`dt-p${c.priority}`, c.align === 'end' && 'is-end')}
                  >
                    {c.sortable ? (
                      <button type="button" className="dt__sort" onClick={() => cycleSort(c.key)}>
                        {c.header}
                        {active ? (
                          sort?.dir === 'asc' ? <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" />
                        ) : (
                          <ChevronsUpDown size={14} aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                )
              })}
              {rowActions && (
                <th scope="col" className="dt__actions-h">
                  <span className="visually-hidden">{t('common.actions')}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody aria-busy={loading || undefined}>
            {loading ? (
              [0, 1, 2, 3, 4].map((i) => (
                <tr key={i}>
                  <td colSpan={colCount}>
                    <Skeleton variant="table-row" />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={colCount}>{emptyState}</td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={rowKey(row)}>
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={cx(`dt-p${c.priority}`, c.align === 'end' && 'is-end', c.nowrap && 'is-nowrap')}
                    >
                      {cell(c, row)}
                    </td>
                  ))}
                  {rowActions && <td className="dt__actions">{actionsMenu(row)}</td>}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <div className="dt-root">
      {error ? (
        <>
          <ErrorState variant="inline" onRetry={onRetry} />
        </>
      ) : (
        body
      )}
      {pagination && pagination.pageCount > 1 && !error && (
        <nav className="dt-pager" aria-label={t('common.pagination')}>
          <Button variant="secondary" size="sm" disabled={pagination.page <= 1} onClick={() => goTo(pagination.page - 1)}>
            {t('common.previous')}
          </Button>
          {!isMobile &&
            Array.from({ length: pagination.pageCount }, (_, i) => i + 1).map((p) => (
              <Button
                key={p}
                variant={p === pagination.page ? 'primary' : 'ghost'}
                size="sm"
                aria-current={p === pagination.page ? 'page' : undefined}
                aria-label={t('common.pageN', { n: p })}
                onClick={() => goTo(p)}
              >
                {p}
              </Button>
            ))}
          {isMobile && (
            <span className="dt-pager__text">
              {t('common.pageOf', { page: pagination.page, count: pagination.pageCount })}
            </span>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={pagination.page >= pagination.pageCount}
            onClick={() => goTo(pagination.page + 1)}
          >
            {t('common.next')}
          </Button>
        </nav>
      )}
      <span className="visually-hidden" role="status" aria-live="polite">
        {announce}
      </span>
    </div>
  )
}
