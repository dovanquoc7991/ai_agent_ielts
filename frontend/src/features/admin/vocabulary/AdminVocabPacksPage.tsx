import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Plus } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { archiveAdminVocabPack, listAdminVocabPacks, listAdminVocabTypes, orderAdminVocabPacks, updateAdminVocabPack, type AdminPack } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { DataTable, type DataColumn, type RowAction } from '../../../components/ui/DataTable'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ConfirmDialog } from '../../../components/ui/Modal'
import { Select } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { adminKeys } from '../keys'
import { moveItem } from '../reorder'
import { useAdminMutation } from '../useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert } from '../ui'
import { PackFormModal } from './PackFormModal'
import { Difficulty, PackStatusBadge, VocabAdminNav, useErrorText, useLocalName } from './packShared'
import '../../../pages/pages.css'
import './adminVocab.css'

type Filter = 'active' | 'all' | AdminPack['status']

/** The packs of one type with their status and learners; publish, archive and order them. */
export default function AdminVocabPacksPage() {
  const { type = '' } = useParams()
  const { t } = useT()
  const nameOf = useLocalName()
  const navigate = useNavigate()
  const errorText = useErrorText()
  const [filter, setFilter] = useState<Filter>('active')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<AdminPack | null>(null)
  const [confirming, setConfirming] = useState<{ pack: AdminPack; action: 'unpublish' | 'archive' } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const types = useQuery({ queryKey: adminKeys.list('vocab-types', {}), queryFn: ({ signal }) => listAdminVocabTypes(signal) })
  const query = useQuery({ queryKey: adminKeys.list('vocab-packs', { type }), queryFn: ({ signal }) => listAdminVocabPacks(type, undefined, signal) })
  const typeName = (() => {
    const row = types.data?.find((x) => x.id === type)
    return row ? nameOf(row.name_en, row.name_vi) : type
  })()

  const all = query.data ?? []
  const rows = all.filter((p) => (filter === 'all' ? true : filter === 'active' ? p.status !== 'ARCHIVED' : p.status === filter))

  const change = useAdminMutation(
    async (v: { pack: AdminPack; action: 'publish' | 'unpublish' | 'restore' | 'archive' }) => {
      if (v.action === 'archive') await archiveAdminVocabPack(v.pack.id)
      else await updateAdminVocabPack(v.pack.id, { status: v.action === 'publish' ? 'PUBLISHED' : 'DRAFT' })
    },
    {
      onSuccess: () => setConfirming(null),
      onError: (e) => {
        setConfirming(null)
        setError(errorText(e))
      },
    },
  )
  const order = useAdminMutation((ids: string[]) => orderAdminVocabPacks(type, ids), { onError: (e) => setError(errorText(e)) })
  const run = (pack: AdminPack, action: 'publish' | 'unpublish' | 'restore' | 'archive') => {
    setError(null)
    change.mutate({ pack, action })
  }
  const move = (pack: AdminPack, dir: -1 | 1) => {
    setError(null)
    const i = all.indexOf(pack)
    order.mutate(moveItem(all, i, i + dir).map((p) => p.id))
  }
  /** Packs move only among those of the same difficulty (the learner order is difficulty, then position). */
  const canMove = (pack: AdminPack, dir: -1 | 1) => {
    const other = all[all.indexOf(pack) + dir]
    return other !== undefined && other.difficulty === pack.difficulty
  }

  const columns: DataColumn<AdminPack>[] = [
    {
      key: 'name_en',
      header: t('admin.vocabulary.packs.name'),
      priority: 1,
      isPrimary: true,
      render: (p) => <Link to={`/admin/vocabulary/packs/${p.id}`}>{nameOf(p.name_en, p.name_vi)}</Link>,
    },
    { key: 'range_label', header: t('admin.vocabulary.packs.rangeLabel'), priority: 2, render: (p) => p.range_label ?? '' },
    { key: 'difficulty', header: t('admin.vocabulary.packs.difficultyLabel'), priority: 2, render: (p) => <Difficulty value={p.difficulty} /> },
    { key: 'stations_count', header: t('admin.vocabulary.packs.stations'), priority: 2, align: 'end' },
    {
      key: 'words_count',
      header: t('admin.vocabulary.packs.words'),
      priority: 1,
      align: 'end',
      render: (p) => (
        <>
          {p.words_count}
          {p.target_words !== null && (
            <span className="adm-note">
              {' '}
              {t('admin.vocabulary.packs.ofTarget', { target: p.target_words })}
              {p.words_count < p.target_words && (
                <>
                  {' '}
                  <AlertTriangle size={14} aria-hidden="true" /> {t('admin.vocabulary.packs.belowTarget')}
                </>
              )}
            </span>
          )}
        </>
      ),
    },
    { key: 'status', header: t('admin.vocabulary.packs.statusLabel'), priority: 1, render: (p) => <PackStatusBadge status={p.status} /> },
    { key: 'learners_started', header: t('admin.vocabulary.packs.learners'), priority: 2, align: 'end', render: (p) => (p.status === 'DRAFT' ? '-' : p.learners_started) },
  ]
  const actions = (p: AdminPack): RowAction[] => [
    { label: t('admin.vocabulary.packs.open'), onSelect: () => void navigate(`/admin/vocabulary/packs/${p.id}`) },
    { label: t('admin.vocabulary.packs.edit'), onSelect: () => setEditing(p) },
    ...(p.status === 'ARCHIVED'
      ? [{ label: t('admin.vocabulary.packs.restore'), onSelect: () => run(p, 'restore') }]
      : [
          p.status === 'PUBLISHED'
            ? { label: t('admin.vocabulary.pack.unpublish'), onSelect: () => setConfirming({ pack: p, action: 'unpublish' }) }
            : { label: t('admin.vocabulary.pack.publish'), onSelect: () => run(p, 'publish') },
          { label: t('admin.vocabulary.packs.archive'), destructive: true, onSelect: () => setConfirming({ pack: p, action: 'archive' }) },
        ]),
    { label: t('admin.vocabulary.types.moveUp'), disabled: !canMove(p, -1), onSelect: () => move(p, -1) },
    { label: t('admin.vocabulary.types.moveDown'), disabled: !canMove(p, 1), onSelect: () => move(p, 1) },
  ]
  const add = (
    <Button leftIcon={<Plus size={16} aria-hidden="true" />} onClick={() => setCreating(true)}>
      {t('admin.vocabulary.packs.new')}
    </Button>
  )

  if (types.isSuccess && !types.data.some((x) => x.id === type)) {
    return <ErrorState variant="404" title={t('admin.vocabulary.packs.typeNotFound')} actions={<Link to="/admin/vocabulary/types">{t('admin.vocabulary.packs.backToTypes')}</Link>} />
  }
  return (
    <div className="stack">
      <AdminSeo title={t('admin.vocabulary.packs.title')} />
      <AdminPageHeader
        title={`${t('admin.vocabulary.packs.title')}: ${typeName}`}
        actions={add}
        breadcrumb={[
          { label: t('admin.vocabulary.title'), to: '/admin/vocabulary' },
          { label: t('admin.vocabulary.types.title'), to: '/admin/vocabulary/types' },
          { label: typeName },
        ]}
      />
      <VocabAdminNav />
      <FormAlert message={error} />
      <Select
        label={t('admin.vocabulary.packs.filter')}
        value={filter}
        options={[
          { value: 'active', label: t('admin.vocabulary.packs.filterActive') },
          { value: 'all', label: t('admin.vocabulary.packs.filterAll') },
          { value: 'DRAFT', label: t('admin.vocabulary.packs.status.DRAFT') },
          { value: 'PUBLISHED', label: t('admin.vocabulary.packs.status.PUBLISHED') },
          { value: 'ARCHIVED', label: t('admin.vocabulary.packs.status.ARCHIVED') },
        ]}
        onChange={(e) => setFilter(e.target.value as Filter)}
      />
      <DataTable
        caption={t('admin.vocabulary.packs.caption', { type: typeName })}
        columns={columns}
        rows={rows}
        rowKey={(p) => p.id}
        rowActions={actions}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        emptyState={<EmptyState art="topics" title={t('admin.vocabulary.packs.empty')} action={add} />}
      />
      <p className="adm-note">{t('admin.vocabulary.packs.orderHelp')}</p>
      {creating && <PackFormModal typeSlug={type} pack={null} onClose={() => setCreating(false)} onSaved={(p) => void navigate(`/admin/vocabulary/packs/${p.id}`)} />}
      {editing && <PackFormModal typeSlug={type} pack={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={confirming !== null}
        title={t(confirming?.action === 'archive' ? 'admin.vocabulary.packs.archiveTitle' : 'admin.vocabulary.pack.unpublishTitle', { name: confirming ? nameOf(confirming.pack.name_en, confirming.pack.name_vi) : '' })}
        description={t(confirming?.action === 'archive' ? 'admin.vocabulary.packs.archiveText' : 'admin.vocabulary.pack.unpublishText')}
        confirmLabel={t(confirming?.action === 'archive' ? 'admin.vocabulary.packs.archive' : 'admin.vocabulary.pack.unpublish')}
        destructive={confirming?.action === 'archive'}
        loading={change.isPending}
        onCancel={() => setConfirming(null)}
        onConfirm={() => confirming && run(confirming.pack, confirming.action)}
      >
        {confirming && <p>{t('admin.vocabulary.packs.learnersStarted', { count: confirming.pack.learners_started })}</p>}
      </ConfirmDialog>
    </div>
  )
}
