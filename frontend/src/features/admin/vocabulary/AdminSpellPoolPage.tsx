import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { SPELL_POOL_KINDS, listAdminSpellPool, updateAdminSpellPoolEntry, type AdminSpellPoolEntry } from '../../../api'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { DataTable, type DataColumn } from '../../../components/ui/DataTable'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ConfirmDialog } from '../../../components/ui/Modal'
import { useT } from '../../../i18n/i18nContext'
import { FilterBar, hasActiveFilters, useListParams } from '../../account/FilterBar'
import { useAdminMutation } from '../useAdminMutation'
import { AdminPageHeader, AdminSeo, useAdminList } from '../ui'
import { SpellPoolModal } from './SpellPoolModal'
import '../../../pages/pages.css'
import './adminVocab.css'

const PER_PAGE = 25

/** The items behind the Spelling lab: names, streets, towns, postcode and phone formats, e-mail hosts. Disable instead of delete. */
export default function AdminSpellPoolPage() {
  const { t } = useT()
  const { page, get, set, setPage } = useListParams()
  const [editing, setEditing] = useState<AdminSpellPoolEntry | 'new' | null>(null)
  const [toggling, setToggling] = useState<AdminSpellPoolEntry | null>(null)
  const category = get('category')
  const state = get('state')
  const q = get('q')
  const query = useAdminList('spell-pool', { page, per_page: PER_PAGE, category: category || undefined, enabled: state ? state === 'enabled' : undefined, q: q || undefined }, listAdminSpellPool)
  const rows = useMemo(() => query.data?.data ?? [], [query.data])
  const meta = query.data?.meta
  const toggle = useAdminMutation((e: AdminSpellPoolEntry) => updateAdminSpellPoolEntry(e.id, { enabled: !e.enabled }), {
    success: (e) => t(e.enabled ? 'admin.spelling.enabled' : 'admin.spelling.disabled'),
    onSuccess: () => setToggling(null),
    onError: () => setToggling(null),
  })

  const columns: DataColumn<AdminSpellPoolEntry>[] = [
    { key: 'value', header: t('admin.spelling.columns.value'), priority: 1, isPrimary: true },
    { key: 'category', header: t('admin.spelling.columns.category'), priority: 1, render: (x) => t(`admin.spelling.kind.${x.category}`) },
    { key: 'locale_tags', header: t('admin.spelling.columns.tags'), priority: 2, render: (x) => x.locale_tags.join(', ') },
    { key: 'difficulty', header: t('admin.spelling.columns.difficulty'), priority: 2, align: 'end' },
    {
      key: 'enabled',
      header: t('admin.spelling.columns.status'),
      priority: 1,
      render: (x) => <Badge tone={x.enabled ? 'success' : 'neutral'} size="md">{t(x.enabled ? 'admin.spelling.status.on' : 'admin.spelling.status.off')}</Badge>,
    },
  ]
  const filtered = hasActiveFilters(get, ['category', 'state', 'q'])

  return (
    <div className="stack">
      <AdminSeo title={t('admin.spelling.title')} />
      <AdminPageHeader
        title={t('admin.spelling.title')}
        description={t('admin.spelling.description')}
        actions={
          <Button leftIcon={<Plus size={16} aria-hidden="true" />} onClick={() => setEditing('new')}>
            {t('admin.spelling.add')}
          </Button>
        }
      />
      <FilterBar
        get={get}
        set={set}
        searchKey="q"
        searchLabel={t('admin.spelling.search')}
        filters={[
          { key: 'category', label: t('admin.spelling.columns.category'), options: SPELL_POOL_KINDS.map((k) => ({ value: k, label: t(`admin.spelling.kind.${k}`) })) },
          { key: 'state', label: t('admin.spelling.columns.status'), options: [{ value: 'enabled', label: t('admin.spelling.status.on') }, { value: 'disabled', label: t('admin.spelling.status.off') }] },
        ]}
      />
      <p className="visually-hidden" role="status" aria-live="polite">
        {query.isPending || !meta ? '' : t('admin.spelling.results', { n: meta.total })}
      </p>
      <DataTable
        caption={t('admin.spelling.caption')}
        columns={columns}
        rows={rows}
        rowKey={(x) => x.id}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        rowActions={(x) => [
          { label: t('admin.spelling.edit'), onSelect: () => setEditing(x) },
          { label: t(x.enabled ? 'admin.spelling.disable' : 'admin.spelling.enable'), onSelect: () => setToggling(x), destructive: x.enabled },
        ]}
        pagination={(meta?.last_page ?? 1) > 1 ? { page, pageCount: meta?.last_page ?? 1, onChange: setPage } : undefined}
        emptyState={<EmptyState art="topics" title={t(filtered ? 'admin.spelling.empty.filtered' : 'admin.spelling.empty.title')} description={t(filtered ? 'admin.spelling.empty.filteredText' : 'admin.spelling.empty.text')} />}
      />
      {editing && <SpellPoolModal entry={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={toggling !== null}
        title={t(toggling?.enabled ? 'admin.spelling.disableTitle' : 'admin.spelling.enableTitle')}
        description={toggling ? t(toggling.enabled ? 'admin.spelling.disableText' : 'admin.spelling.enableText', { value: toggling.value }) : undefined}
        confirmLabel={t(toggling?.enabled ? 'admin.spelling.disable' : 'admin.spelling.enable')}
        destructive={toggling?.enabled}
        loading={toggle.isPending}
        onCancel={() => setToggling(null)}
        onConfirm={() => toggling && toggle.mutate(toggling)}
      />
    </div>
  )
}
