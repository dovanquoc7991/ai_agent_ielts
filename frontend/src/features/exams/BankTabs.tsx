import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  archiveAdminPassage,
  archiveAdminQuestionGroup,
  listAdminMedia,
  listAdminPassages,
  listAdminQuestionGroups,
  restoreAdminPassage,
  restoreAdminQuestionGroup,
  type AdminMedia,
  type AdminPassage,
  type AdminQuestionGroup,
} from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Checkbox } from '../../components/ui/fields'
import { DataTable, type DataColumn, type RowAction } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { ConfirmDialog } from '../../components/ui/Modal'
import { useT } from '../../i18n/i18nContext'
import { FilterBar, useListParams } from '../account/FilterBar'
import { useAdminMutation } from '../admin/useAdminMutation'
import { ResultCount, formatDateTime, useAdminList } from '../admin/ui'
import { MODULES, SKILLS, PASSAGE_SKILLS, TYPES_BY_SKILL } from './families'
import {
  CONTENT_STATUS_KEY,
  MEDIA_KIND_KEY,
  MEDIA_STATUS_KEY,
  MODULE_KEY,
  QUESTION_TYPE_KEY,
  SKILL_KEY,
  enumOptions,
} from './labels'
import { formatBytes } from './format'
import { ContentStatusBadge, RevisionBadges } from './shared'
import { MediaUploadDialog } from './MediaUploadDialog'

type ListState = ReturnType<typeof useListParams>

/** Pager props shared by the three bank lists. */
function pagerOf(lastPage: number | undefined, list: ListState) {
  const count = lastPage ?? 1
  return count > 1 ? { page: list.page, pageCount: count, onChange: list.setPage } : undefined
}

const statusOptions = (t: ReturnType<typeof useT>['t']) =>
  enumOptions(['DRAFT', 'READY', 'ARCHIVED'] as const, CONTENT_STATUS_KEY, t)

function RevisionsToggle({ list }: { list: ListState }) {
  const { t } = useT()
  return (
    <Checkbox
      label={t('bank.list.allRevisions')}
      checked={list.get('revisions') === '1'}
      onChange={(e) => list.set({ revisions: e.target.checked ? '1' : null })}
    />
  )
}

/* ---------- Passages ---------- */

export function PassagesTab() {
  const list = useListParams()
  const { get, set } = list
  const { t } = useT()
  const params = {
    page: list.page,
    q: get('q') || undefined,
    skill: get('skill') || undefined,
    module: get('module') || undefined,
    status: get('status') || undefined,
    latest_only: get('revisions') !== '1',
  }
  const query = useAdminList('passages', params, listAdminPassages)
  const rows = query.data?.data ?? []
  const total = query.data?.meta.total
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState<AdminPassage | null>(null)
  const toggle = useAdminMutation(
    (p: AdminPassage) => (p.status === 'ARCHIVED' ? restoreAdminPassage(p.id) : archiveAdminPassage(p.id)),
    {
      success: (_r, p) => (p.status === 'ARCHIVED' ? t('bank.list.restored') : t('bank.list.archived')),
      onSuccess: () => setConfirm(null),
      onError: () => setConfirm(null),
    },
  )

  const columns: DataColumn<AdminPassage>[] = [
    {
      key: 'title',
      header: t('bank.col.title'),
      priority: 1,
      isPrimary: true,
      render: (p) => (
        <>
          <Link to={`/admin/question-bank/passages/${p.id}`}>{p.title}</Link>
          <br />
          <RevisionBadges revision={p.revision} frozen={p.is_frozen} />
        </>
      ),
    },
    { key: 'skill', header: t('bank.col.skill'), priority: 2, render: (p) => t(SKILL_KEY[p.skill]) },
    { key: 'module', header: t('bank.col.module'), priority: 3, render: (p) => t(MODULE_KEY[p.module]) },
    { key: 'status', header: t('bank.col.status'), priority: 1, render: (p) => <ContentStatusBadge status={p.status} /> },
    { key: 'groups', header: t('bank.col.groups'), priority: 3, align: 'end', render: (p) => p.groups_count ?? 0 },
    { key: 'updated', header: t('bank.col.updated'), priority: 3, render: (p) => formatDateTime(p.updated_at) },
  ]
  const actions = (p: AdminPassage): RowAction[] => [
    { label: t('bank.list.edit'), onSelect: () => navigate(`/admin/question-bank/passages/${p.id}`) },
    { label: p.status === 'ARCHIVED' ? t('bank.list.restore') : t('bank.list.archive'), onSelect: () => setConfirm(p) },
  ]
  const filtering = ['q', 'skill', 'module', 'status'].some((k) => get(k) !== '')
  return (
    <div className="stack">
      <FilterBar
        filters={[
          { key: 'skill', label: t('bank.col.skill'), options: enumOptions(PASSAGE_SKILLS, SKILL_KEY, t) },
          { key: 'module', label: t('bank.col.module'), options: enumOptions(MODULES, MODULE_KEY, t) },
          { key: 'status', label: t('bank.col.status'), options: statusOptions(t) },
        ]}
        searchKey="q"
        searchLabel={t('bank.list.searchPassages')}
        get={get}
        set={set}
      />
      <RevisionsToggle list={list} />
      <ResultCount total={total} loading={query.isPending} />
      <DataTable
        caption={t('bank.tabs.passages')}
        columns={columns}
        rows={rows}
        rowKey={(p) => p.id}
        rowActions={actions}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        pagination={pagerOf(query.data?.meta.last_page, list)}
        emptyState={
          <EmptyState
            art={filtering ? 'search' : 'passages'}
            title={filtering ? t('bank.list.noResults') : t('bank.list.noPassages')}
            description={filtering ? t('bank.list.noResultsHint') : t('bank.list.noPassagesHint')}
            action={!filtering ? <Button to="/admin/question-bank/passages/new">{t('bank.list.createPassage')}</Button> : undefined}
          />
        }
      />
      <ArchiveDialog item={confirm} loading={toggle.isPending} onCancel={() => setConfirm(null)} onConfirm={() => confirm && toggle.mutate(confirm)} />
    </div>
  )
}

function ArchiveDialog({
  item,
  loading,
  onCancel,
  onConfirm,
}: {
  item: { status: string } | null
  loading: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const { t } = useT()
  const restoring = item?.status === 'ARCHIVED'
  return (
    <ConfirmDialog
      open={item !== null}
      title={restoring ? t('bank.list.restoreTitle') : t('bank.list.archiveTitle')}
      description={restoring ? t('bank.list.restoreText') : t('bank.list.archiveText')}
      confirmLabel={restoring ? t('bank.list.restore') : t('bank.list.archive')}
      cancelLabel={t('common.cancel')}
      destructive={!restoring}
      loading={loading}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  )
}

/* ---------- Question groups ---------- */

export function GroupsTab() {
  const list = useListParams()
  const { get, set } = list
  const { t } = useT()
  const skill = get('skill')
  const params = {
    page: list.page,
    q: get('q') || undefined,
    skill: skill || undefined,
    question_type: get('question_type') || undefined,
    module: get('module') || undefined,
    status: get('status') || undefined,
    latest_only: get('revisions') !== '1',
  }
  const query = useAdminList('question-groups', params, listAdminQuestionGroups)
  const rows = query.data?.data ?? []
  const total = query.data?.meta.total
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState<AdminQuestionGroup | null>(null)
  const toggle = useAdminMutation(
    (g: AdminQuestionGroup) => (g.status === 'ARCHIVED' ? restoreAdminQuestionGroup(g.id) : archiveAdminQuestionGroup(g.id)),
    {
      success: (_r, g) => (g.status === 'ARCHIVED' ? t('bank.list.restored') : t('bank.list.archived')),
      onSuccess: () => setConfirm(null),
      onError: () => setConfirm(null),
    },
  )
  const typeChoices = useMemo(() => {
    const types = skill && skill in TYPES_BY_SKILL ? TYPES_BY_SKILL[skill as keyof typeof TYPES_BY_SKILL] : Array.from(new Set(SKILLS.flatMap((s) => TYPES_BY_SKILL[s])))
    return enumOptions(types, QUESTION_TYPE_KEY, t)
  }, [skill, t])

  const columns: DataColumn<AdminQuestionGroup>[] = [
    {
      key: 'title',
      header: t('bank.col.title'),
      priority: 1,
      isPrimary: true,
      render: (g) => (
        <>
          <Link to={`/admin/question-bank/groups/${g.id}`}>{g.title}</Link>
          <br />
          <RevisionBadges revision={g.revision} frozen={g.is_frozen} />
        </>
      ),
    },
    { key: 'type', header: t('bank.col.type'), priority: 2, render: (g) => t(QUESTION_TYPE_KEY[g.question_type]) },
    { key: 'skill', header: t('bank.col.skill'), priority: 3, render: (g) => t(SKILL_KEY[g.skill]) },
    { key: 'module', header: t('bank.col.module'), priority: 3, render: (g) => t(MODULE_KEY[g.module]) },
    { key: 'status', header: t('bank.col.status'), priority: 1, render: (g) => <ContentStatusBadge status={g.status} /> },
    { key: 'passage', header: t('bank.col.passage'), priority: 3, render: (g) => g.passage?.title ?? '' },
    { key: 'questions', header: t('bank.col.questions'), priority: 2, align: 'end', render: (g) => g.questions_count ?? 0 },
    { key: 'updated', header: t('bank.col.updated'), priority: 3, render: (g) => formatDateTime(g.updated_at) },
  ]
  const actions = (g: AdminQuestionGroup): RowAction[] => [
    { label: t('bank.list.edit'), onSelect: () => navigate(`/admin/question-bank/groups/${g.id}`) },
    { label: g.status === 'ARCHIVED' ? t('bank.list.restore') : t('bank.list.archive'), onSelect: () => setConfirm(g) },
  ]
  const filtering = ['q', 'skill', 'question_type', 'module', 'status'].some((k) => get(k) !== '')
  return (
    <div className="stack">
      <FilterBar
        filters={[
          { key: 'skill', label: t('bank.col.skill'), options: enumOptions(SKILLS, SKILL_KEY, t) },
          { key: 'question_type', label: t('bank.col.type'), options: typeChoices },
          { key: 'module', label: t('bank.col.module'), options: enumOptions(MODULES, MODULE_KEY, t) },
          { key: 'status', label: t('bank.col.status'), options: statusOptions(t) },
        ]}
        searchKey="q"
        searchLabel={t('bank.list.searchGroups')}
        get={get}
        set={set}
      />
      <RevisionsToggle list={list} />
      <ResultCount total={total} loading={query.isPending} />
      <DataTable
        caption={t('bank.tabs.groups')}
        columns={columns}
        rows={rows}
        rowKey={(g) => g.id}
        rowActions={actions}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        pagination={pagerOf(query.data?.meta.last_page, list)}
        emptyState={
          <EmptyState
            art={filtering ? 'search' : 'groups'}
            title={filtering ? t('bank.list.noResults') : t('bank.list.noGroups')}
            description={filtering ? t('bank.list.noResultsHint') : t('bank.list.noGroupsHint')}
            action={!filtering ? <Button to="/admin/question-bank/groups/new">{t('bank.list.createGroup')}</Button> : undefined}
          />
        }
      />
      <ArchiveDialog item={confirm} loading={toggle.isPending} onCancel={() => setConfirm(null)} onConfirm={() => confirm && toggle.mutate(confirm)} />
    </div>
  )
}

/* ---------- Media ---------- */

export function MediaTab() {
  const list = useListParams()
  const { get, set } = list
  const { t } = useT()
  const [uploading, setUploading] = useState(false)
  const params = {
    page: list.page,
    q: get('q') || undefined,
    kind: get('kind') || undefined,
    status: get('status') || undefined,
  }
  const query = useAdminList('media', params, listAdminMedia)
  const rows = query.data?.data ?? []
  const total = query.data?.meta.total

  const columns: DataColumn<AdminMedia>[] = [
    {
      key: 'name',
      header: t('bank.col.file'),
      priority: 1,
      isPrimary: true,
      render: (m) => <Link to={`/admin/question-bank/media/${m.id}`}>{m.original_name}</Link>,
    },
    { key: 'kind', header: t('bank.col.kind'), priority: 2, render: (m) => t(MEDIA_KIND_KEY[m.kind]) },
    {
      key: 'status',
      header: t('bank.col.status'),
      priority: 1,
      render: (m) => <Badge tone={m.status === 'READY' ? 'success' : m.status === 'REJECTED' ? 'error' : 'neutral'}>{t(MEDIA_STATUS_KEY[m.status])}</Badge>,
    },
    { key: 'size', header: t('bank.col.size'), priority: 3, align: 'end', render: (m) => formatBytes(m.size_bytes) },
    {
      key: 'confirmed',
      header: t('bank.col.confirmed'),
      priority: 3,
      render: (m) => (m.original_content_confirmed_at ? t('bank.media.confirmedYes') : t('bank.media.confirmedNo')),
    },
    { key: 'created', header: t('bank.col.uploaded'), priority: 3, render: (m) => formatDateTime(m.created_at) },
  ]
  const filtering = ['q', 'kind', 'status'].some((k) => get(k) !== '')
  return (
    <div className="stack">
      <div className="adm-actions">
        <Button onClick={() => setUploading(true)}>{t('bank.media.upload')}</Button>
      </div>
      <FilterBar
        filters={[
          { key: 'kind', label: t('bank.col.kind'), options: enumOptions(['AUDIO', 'IMAGE', 'DIAGRAM'] as const, MEDIA_KIND_KEY, t) },
          { key: 'status', label: t('bank.col.status'), options: enumOptions(['UPLOADED', 'READY', 'REJECTED'] as const, MEDIA_STATUS_KEY, t) },
        ]}
        searchKey="q"
        searchLabel={t('bank.list.searchMedia')}
        get={get}
        set={set}
      />
      <ResultCount total={total} loading={query.isPending} />
      <DataTable
        caption={t('bank.tabs.media')}
        columns={columns}
        rows={rows}
        rowKey={(m) => m.id}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        pagination={pagerOf(query.data?.meta.last_page, list)}
        emptyState={
          <EmptyState
            art={filtering ? 'search' : 'media'}
            title={filtering ? t('bank.list.noResults') : t('bank.list.noMedia')}
            description={filtering ? t('bank.list.noResultsHint') : t('bank.list.noMediaHint')}
          />
        }
      />
      <MediaUploadDialog open={uploading} onClose={() => setUploading(false)} />
    </div>
  )
}
