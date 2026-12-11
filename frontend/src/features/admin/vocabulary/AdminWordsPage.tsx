import { useMemo } from 'react'
import { Download } from 'lucide-react'
import { Link } from 'react-router'
import { ADMIN_VOCAB_EXPORT_PATH, buildUrl, CEFR_LEVELS, listAdminVocabWords, WORD_STATUSES, type AdminWord } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { DataTable, type DataColumn } from '../../../components/ui/DataTable'
import { EmptyState } from '../../../components/ui/EmptyState'
import { useT } from '../../../i18n/i18nContext'
import { FilterBar, hasActiveFilters, useListParams } from '../../account/FilterBar'
import { AdminPageHeader, AdminSeo, ResultCount, useAdminList } from '../ui'
import { VocabAdminNav, VocabStatusBadge } from './VocabAdminShared'
import '../../../pages/pages.css'

export default function AdminWordsPage() {
  const { t, formatDate } = useT()
  const { page, get, set, setPage } = useListParams()
  const params = { page, per_page: 20, status: get('status') || undefined, cefr: get('cefr') || undefined, q: get('q').trim() || undefined }
  const query = useAdminList('vocab-words', params, listAdminVocabWords)
  const rows = useMemo(() => query.data?.data ?? [], [query.data])
  const meta = query.data?.meta
  const filtering = hasActiveFilters(get, ['status', 'cefr', 'q'])
  const exportHref = buildUrl(ADMIN_VOCAB_EXPORT_PATH, { status: params.status })

  const columns: DataColumn<AdminWord>[] = [
    {
      key: 'headword',
      header: t('admin.vocabulary.words.columns.headword'),
      priority: 1,
      isPrimary: true,
      render: (w) => <Link to={`/admin/vocabulary/words/${w.id}`}>{w.headword}</Link>,
    },
    { key: 'pos', header: t('admin.vocabulary.words.columns.pos'), priority: 1 },
    { key: 'cefr', header: t('admin.vocabulary.words.columns.cefr'), priority: 2, render: (w) => w.cefr ?? '' },
    { key: 'topics', header: t('admin.vocabulary.words.columns.topics'), priority: 3, render: (w) => w.topics.map((x) => x.name_en).join(', ') },
    { key: 'status', header: t('admin.vocabulary.words.columns.status'), priority: 1, render: (w) => <VocabStatusBadge status={w.status} /> },
    { key: 'updated', header: t('admin.vocabulary.words.columns.updated'), priority: 3, render: (w) => formatDate(w.updated_at) },
  ]

  return (
    <div className="stack">
      <AdminSeo title={t('admin.vocabulary.title')} />
      <AdminPageHeader
        title={t('admin.vocabulary.title')}
        description={t('admin.vocabulary.description')}
        actions={
          <>
            <Button variant="secondary" href={exportHref} leftIcon={<Download size={18} aria-hidden="true" />}>
              {t('admin.vocabulary.export')}
            </Button>
            <Button to="/admin/vocabulary/words/new">{t('admin.vocabulary.words.new')}</Button>
          </>
        }
      />
      <VocabAdminNav />
      <FilterBar
        filters={[
          { key: 'status', label: t('admin.vocabulary.words.filters.status'), options: WORD_STATUSES.map((s) => ({ value: s, label: t(`admin.vocabulary.status.${s}` as const) })) },
          { key: 'cefr', label: t('admin.vocabulary.words.filters.cefr'), options: CEFR_LEVELS.map((l) => ({ value: l, label: l })) },
        ]}
        searchKey="q"
        searchLabel={t('admin.vocabulary.words.search')}
        get={get}
        set={set}
      />
      <ResultCount total={meta?.total} loading={query.isPending} />
      <DataTable
        caption={t('admin.vocabulary.words.caption')}
        columns={columns}
        rows={rows}
        rowKey={(w) => w.id}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        pagination={(meta?.last_page ?? 1) > 1 ? { page, pageCount: meta?.last_page ?? 1, onChange: setPage } : undefined}
        emptyState={
          filtering ? (
            <EmptyState
              art="search"
              title={t('admin.vocabulary.words.emptyFiltered.title')}
              description={t('admin.vocabulary.words.emptyFiltered.text')}
              action={<Button onClick={() => set({ q: null, status: null, cefr: null })}>{t('common.clearFilters')}</Button>}
            />
          ) : (
            <EmptyState
              art="words"
              title={t('admin.vocabulary.words.empty.title')}
              description={t('admin.vocabulary.words.empty.text')}
              action={<Button to="/admin/vocabulary/words/new">{t('admin.vocabulary.words.new')}</Button>}
            />
          )
        }
      />
    </div>
  )
}
