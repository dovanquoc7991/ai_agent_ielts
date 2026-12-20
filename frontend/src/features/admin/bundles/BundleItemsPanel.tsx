import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp } from 'lucide-react'
import {
  addAdminBundleItems,
  listAdminExamSets,
  removeAdminBundleItem,
  reorderAdminBundleItems,
  type AdminBundle,
  type AdminBundleItem,
  type ExamMode,
  type ExamSkill,
  type PickerExamSet,
} from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ConfirmDialog } from '../../../components/ui/Modal'
import { Checkbox, SearchField, Select } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { QueryError } from '../../../pages/QueryError'
import { MODE_KEY, PUBLICATION_STATUS_KEY, SKILL_KEY } from '../../exams/labels'
import { MODES, SKILLS } from '../../exams/families'
import { bundleErrorText, groupLabel, groupsOf, itemKindLabel } from '../../bundles/format'
import { adminKeys } from '../keys'
import { useAdminMutation } from '../useAdminMutation'
import { FormAlert } from '../ui'

const PER_PAGE = 20
const ALL_PAGE_SIZE = 50 // the admin list API allows at most 50 per page
const ADD_CHUNK = 200

/** Current items and the searchable picker of existing exam sets. */
export function BundleItemsPanel({ bundle }: { bundle: AdminBundle }) {
  const { t } = useT()
  const all = [...(bundle.items ?? [])].sort((a, b) => a.position - b.position)
  const current = all
  const inBundle = new Set(current.map((i) => i.exam_set_id))
  const [error, setError] = useState<string | null>(null)
  const [pendingRemove, setPendingRemove] = useState<AdminBundleItem | null>(null)

  const onError = (e: unknown) => {
    setPendingRemove(null)
    setError(bundleErrorText(t, e))
  }
  const remove = useAdminMutation((id: string) => removeAdminBundleItem(bundle.id, id), {
    success: t('bundles.admin.items.removedToast'),
    onSuccess: () => setPendingRemove(null),
    onError,
  })
  const reorder = useAdminMutation((ids: string[]) => reorderAdminBundleItems(bundle.id, ids), { onError })

  const move = (index: number, delta: -1 | 1) => {
    const ids = current.map((i) => i.exam_set_id)
    const target = index + delta
    if (target < 0 || target >= ids.length) return
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    setError(null)
    reorder.mutate(ids)
  }

  const summary = groupsOf(current).map((g) => groupLabel(t, g))

  return (
    <Card padding="lg" as="section" aria-labelledby="bundle-items">
      <div className="stack">
        <h2 id="bundle-items">{t('bundles.admin.items.title')}</h2>
        <p className="adm-note" role="status">
          {t('bundles.admin.items.summary', { count: current.length })}
          {summary.length > 0 && `: ${summary.join(', ')}`}
        </p>
        {(bundle.removed_count ?? 0) > 0 && <p className="adm-note">{t('bundles.admin.items.removedCount', { count: bundle.removed_count ?? 0 })}</p>}
        <FormAlert message={error} />
        {current.length === 0 ? (
          <p className="adm-note">{t('bundles.admin.items.empty')}</p>
        ) : (
          <ol className="bd-list">
            {current.map((i, index) => (
              <li key={i.exam_set_id} className="bd-list__row">
                <span className="bd-list__title">{i.title}</span>
                <span className="xs-card__badges">
                  {i.skill && <Badge variant="outline">{t(SKILL_KEY[i.skill])}</Badge>}
                  <Badge tone="accent">{itemKindLabel(t, i)}</Badge>
                  {i.sale_only && <Badge tone="info">{t('bundles.admin.picker.saleOnly')}</Badge>}
                  {i.set_status !== 'PUBLISHED' && (
                    <Badge tone="warning">
                      {t(PUBLICATION_STATUS_KEY[i.set_status])}<span className="visually-hidden"> {t('bundles.admin.items.unpublishedWarn')}</span>
                    </Badge>
                  )}
                </span>
                <span className="adm-actions">
                  <Button variant="ghost" size="sm" iconOnly aria-label={t('bundles.admin.items.moveUp', { title: i.title })} disabled={index === 0 || reorder.isPending} onClick={() => move(index, -1)}>
                    <ArrowUp size={16} aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="sm" iconOnly aria-label={t('bundles.admin.items.moveDown', { title: i.title })} disabled={index === current.length - 1 || reorder.isPending} onClick={() => move(index, 1)}>
                    <ArrowDown size={16} aria-hidden="true" />
                  </Button>
                  <Button variant="secondary" size="sm" aria-label={t('bundles.admin.items.remove', { title: i.title })} onClick={() => { setError(null); setPendingRemove(i) }}>
                    {t('bundles.admin.picker.remove')}
                  </Button>
                </span>
              </li>
            ))}
          </ol>
        )}
        <TestPicker bundle={bundle} inBundle={inBundle} onError={(e) => setError(bundleErrorText(t, e))} />
      </div>
      <ConfirmDialog
        open={pendingRemove !== null}
        title={t('bundles.admin.items.removeTitle')}
        description={pendingRemove ? t('bundles.admin.items.removeText', { title: pendingRemove.title }) : undefined}
        confirmLabel={t('bundles.admin.picker.remove')}
        destructive
        loading={remove.isPending}
        onConfirm={() => pendingRemove && remove.mutate(pendingRemove.exam_set_id)}
        onCancel={() => setPendingRemove(null)}
      />
    </Card>
  )
}

function TestPicker({ bundle, inBundle, onError }: { bundle: AdminBundle; inBundle: Set<string>; onError: (e: unknown) => void }) {
  const { t } = useT()
  const [q, setQ] = useState('')
  const [skill, setSkill] = useState('')
  const [kind, setKind] = useState('')
  const [part, setPart] = useState('')
  const [status, setStatus] = useState('PUBLISHED')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [confirmAll, setConfirmAll] = useState(false)

  const filters = {
    q: q || undefined,
    skill: (skill || undefined) as ExamSkill | undefined,
    kind: (kind || undefined) as ExamMode | undefined,
    part_number: part || undefined,
    bundle_id: bundle.id,
    status: status || undefined,
  }
  const params = { ...filters, page, per_page: PER_PAGE }
  const query = useQuery({
    queryKey: adminKeys.list('bundle-picker', params),
    queryFn: ({ signal }) => listAdminExamSets(params, signal),
    placeholderData: keepPreviousData,
  })
  const rows = (query.data?.data ?? []) as PickerExamSet[]
  const total = query.data?.meta.total ?? 0
  const lastPage = query.data?.meta.last_page ?? 1
  const isIn = (r: PickerExamSet) => r.in_bundle ?? inBundle.has(r.id)
  const addable = rows.filter((r) => !isIn(r))

  const add = useAdminMutation((ids: string[]) => addAdminBundleItems(bundle.id, ids), {
    success: t('bundles.admin.picker.added'),
    onSuccess: () => {
      setSelected(new Set())
      setConfirmAll(false)
    },
    onError: (e) => {
      setConfirmAll(false)
      onError(e)
    },
  })

  /** Every id matching the filters (all pages) that is not in the bundle yet. */
  const addAllMatching = useAdminMutation(
    async () => {
      const ids: string[] = []
      let next = 1
      let last = 1
      do {
        const res = await listAdminExamSets({ ...filters, page: next, per_page: ALL_PAGE_SIZE })
        const found = res.data as PickerExamSet[]
        for (const r of found) if (!isIn(r)) ids.push(r.id)
        last = res.meta.last_page
        next += 1
      } while (next <= last)
      // The API takes at most 200 ids per request.
      let result: AdminBundle | undefined
      for (let i = 0; i < ids.length; i += ADD_CHUNK) result = await addAdminBundleItems(bundle.id, ids.slice(i, i + ADD_CHUNK))
      return result
    },
    {
      success: t('bundles.admin.picker.added'),
      onSuccess: () => setConfirmAll(false),
      onError: (e) => {
        setConfirmAll(false)
        onError(e)
      },
    },
  )

  const reset = (fn: () => void) => {
    fn()
    setPage(1)
  }
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const allOnPage = addable.length > 0 && addable.every((r) => selected.has(r.id))

  return (
    <section aria-labelledby="bundle-picker" className="stack">
      <h3 id="bundle-picker">{t('bundles.admin.picker.title')}</h3>
      <div className="filters">
        <div role="search" className="filters__search">
          <SearchField label={t('bundles.admin.picker.search')} autoComplete="off" onDebouncedChange={(v) => reset(() => setQ(v.trim()))} />
        </div>
        <Select label={t('bundles.admin.picker.skill')} fieldClassName="filters__field" options={[{ value: 'all', label: t('common.all') }, ...SKILLS.map((s) => ({ value: s, label: t(SKILL_KEY[s]) }))]} value={skill || 'all'} onChange={(e) => reset(() => setSkill(e.target.value === 'all' ? '' : e.target.value))} />
        <Select label={t('bundles.admin.picker.kind')} fieldClassName="filters__field" options={[{ value: 'all', label: t('common.all') }, ...MODES.map((m) => ({ value: m, label: t(MODE_KEY[m]) }))]} value={kind || 'all'} onChange={(e) => reset(() => setKind(e.target.value === 'all' ? '' : e.target.value))} />
        <Select label={t('bundles.admin.picker.part')} fieldClassName="filters__field" options={[{ value: 'all', label: t('bundles.admin.picker.partAny') }, ...[1, 2, 3, 4].map((n) => ({ value: String(n), label: t('bundles.itemKind.part', { part: n }) }))]} value={part || 'all'} onChange={(e) => reset(() => setPart(e.target.value === 'all' ? '' : e.target.value))} />
        <Select label={t('bundles.admin.picker.status')} fieldClassName="filters__field" options={[{ value: 'all', label: t('common.all') }, ...(['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const).map((s) => ({ value: s, label: t(PUBLICATION_STATUS_KEY[s]) }))]} value={status || 'all'} onChange={(e) => reset(() => setStatus(e.target.value === 'all' ? '' : e.target.value))} />
      </div>
      <p className="adm-note">{t('bundles.admin.picker.onlyPublishedHint')}</p>
      <div className="adm-actions">
        <Button disabled={selected.size === 0 || add.isPending} loading={add.isPending} onClick={() => add.mutate([...selected])}>
          {t('bundles.admin.picker.addSelected', { count: selected.size })}
        </Button>
        <Button variant="secondary" disabled={total === 0 || addAllMatching.isPending} onClick={() => setConfirmAll(true)}>
          {t('bundles.admin.picker.addAll', { count: total })}
        </Button>
      </div>
      {query.isPending ? (
        <p role="status">{t('bundles.admin.picker.loading')}</p>
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : rows.length === 0 ? (
        <Alert tone="info">{t('bundles.admin.picker.empty')}</Alert>
      ) : (
        <>
          <Checkbox
            label={t('bundles.admin.picker.selectAll')}
            checked={allOnPage}
            onChange={(e) => setSelected((prev) => {
              const next = new Set(prev)
              for (const r of addable) {
                if (e.target.checked) next.add(r.id)
                else next.delete(r.id)
              }
              return next
            })}
          />
          <ul className="bd-list" aria-busy={query.isFetching || undefined}>
            {rows.map((r) => {
              const owned = isIn(r)
              return (
                <li key={r.id} className="bd-list__row">
                  <Checkbox label={t('bundles.admin.picker.select', { title: r.title })} checked={owned || selected.has(r.id)} disabled={owned} onChange={() => toggle(r.id)} />
                  <span className="xs-card__badges">
                    {r.skill && <Badge variant="outline">{t(SKILL_KEY[r.skill])}</Badge>}
                    {r.sale_only && <Badge tone="info">{t('bundles.admin.picker.saleOnly')}</Badge>}
                    <Badge tone="accent">{itemKindLabel(t, { kind: r.kind, part_number: r.part_number ?? null })}</Badge>
                    <Badge tone={r.status === 'PUBLISHED' ? 'success' : 'neutral'}>{t(PUBLICATION_STATUS_KEY[r.status])}</Badge>
                    {owned && <Badge tone="info">{t('bundles.admin.picker.inBundle')}</Badge>}
                  </span>
                </li>
              )
            })}
          </ul>
          {lastPage > 1 && (
            <nav className="xs-pager" aria-label={t('common.pagination')}>
              <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                {t('common.previous')}
              </Button>
              <span>{t('common.pageOf', { page, count: lastPage })}</span>
              <Button variant="secondary" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>
                {t('common.next')}
              </Button>
            </nav>
          )}
        </>
      )}
      <ConfirmDialog
        open={confirmAll}
        title={t('bundles.admin.picker.addAllTitle')}
        description={t('bundles.admin.picker.addAllText', { count: total })}
        confirmLabel={t('bundles.admin.picker.addAll', { count: total })}
        loading={addAllMatching.isPending}
        onConfirm={() => addAllMatching.mutate()}
        onCancel={() => setConfirmAll(false)}
      />
    </section>
  )
}
