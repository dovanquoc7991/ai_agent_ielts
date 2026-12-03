import { useState } from 'react'
import {
  listAdminPassages,
  listAdminQuestionGroups,
  type ContentStatus,
  type ExamSkill,
  type VersionGroupRef,
  type VersionPassageRef,
} from '../../api'
import { Button } from '../../components/ui/Button'
import { SearchField } from '../../components/ui/fields'
import { Modal } from '../../components/ui/Modal'
import { ErrorState } from '../../components/ui/ErrorState'
import { useT } from '../../i18n/i18nContext'
import { useAdminList } from '../admin/ui'
import { QUESTION_TYPE_KEY } from './labels'
import { ContentStatusBadge, RevisionBadges } from './shared'

interface PickerRow {
  id: string
  title: string
  revision: number
  status: ContentStatus
  frozen: boolean
  detail: string
  pick: () => void
}

function PickerShell({
  title,
  open,
  onClose,
  rows,
  loading,
  error,
  onRetry,
  q,
  onSearch,
  page,
  lastPage,
  onPage,
  searchLabel,
}: {
  title: string
  open: boolean
  onClose: () => void
  rows: PickerRow[]
  loading: boolean
  error: boolean
  onRetry: () => void
  q: string
  onSearch: (q: string) => void
  page: number
  lastPage: number
  onPage: (p: number) => void
  searchLabel: string
}) {
  const { t } = useT()
  return (
    <Modal open={open} onClose={onClose} title={title} size="lg">
      <div className="stack">
        <div role="search">
          <SearchField label={searchLabel} defaultValue={q} autoComplete="off" onDebouncedChange={(v) => onSearch(v.trim())} />
        </div>
        {error ? (
          <ErrorState variant="inline" onRetry={onRetry} />
        ) : loading ? (
          <p className="adm-note" role="status">{t('common.loading')}</p>
        ) : rows.length === 0 ? (
          <p className="adm-note">{t('bank.picker.empty')}</p>
        ) : (
          <ul className="ex-picker">
            {rows.map((r) => (
              <li key={r.id} className="ex-picker__row">
                <div className="ex-picker__main">
                  <strong>{r.title}</strong>
                  <span className="adm-note">{r.detail}</span>
                  <span className="ex-badges">
                    <RevisionBadges revision={r.revision} frozen={r.frozen} />
                    <ContentStatusBadge status={r.status} />
                  </span>
                </div>
                <Button size="sm" disabled={r.status === 'ARCHIVED'} onClick={r.pick} aria-label={t('bank.picker.selectNamed', { title: r.title })}>
                  {t('bank.picker.select')}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {lastPage > 1 && (
          <nav className="adm-actions" aria-label={t('bank.picker.pages')}>
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
              {t('bank.picker.previous')}
            </Button>
            <span className="adm-note">{t('bank.picker.pageOf', { page, last: lastPage })}</span>
            <Button variant="secondary" size="sm" disabled={page >= lastPage} onClick={() => onPage(page + 1)}>
              {t('bank.picker.next')}
            </Button>
          </nav>
        )}
      </div>
    </Modal>
  )
}

interface PickerProps<T> {
  open: boolean
  onClose: () => void
  /** Only bank rows of this skill are listed. */
  skill?: ExamSkill
  onPick: (item: T) => void
}

/** Searchable list of passages (latest revisions only) for the composer and the group editor. */
export function PassagePickerDialog(props: PickerProps<VersionPassageRef>) {
  return props.open ? <PassagePicker {...props} /> : null
}

function PassagePicker({ open, onClose, skill, onPick }: PickerProps<VersionPassageRef>) {
  const { t, formatNumber } = useT()
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const query = useAdminList('passages', { q: q || undefined, skill, latest_only: true, page, per_page: 8 }, listAdminPassages)
  const rows: PickerRow[] = (query.data?.data ?? []).map((p) => ({
    id: p.id,
    title: p.title,
    revision: p.revision,
    status: p.status,
    frozen: p.is_frozen,
    detail: t('bank.picker.groupsCount', { n: formatNumber(p.groups_count ?? 0) }),
    pick: () => onPick({ id: p.id, title: p.title, skill: p.skill, revision: p.revision, status: p.status }),
  }))
  return (
    <PickerShell
      title={t('bank.picker.passageTitle')}
      searchLabel={t('bank.list.searchPassages')}
      open={open}
      onClose={onClose}
      rows={rows}
      loading={query.isPending}
      error={query.isError}
      onRetry={() => void query.refetch()}
      q={q}
      onSearch={(v) => {
        setQ(v)
        setPage(1)
      }}
      page={page}
      lastPage={query.data?.meta.last_page ?? 1}
      onPage={setPage}
    />
  )
}

/** Searchable list of question groups (latest revisions only) for the composer. */
export function GroupPickerDialog(props: PickerProps<VersionGroupRef>) {
  return props.open ? <GroupPicker {...props} /> : null
}

function GroupPicker({ open, onClose, skill, onPick }: PickerProps<VersionGroupRef>) {
  const { t, formatNumber } = useT()
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const query = useAdminList('question-groups', { q: q || undefined, skill, latest_only: true, page, per_page: 8 }, listAdminQuestionGroups)
  const rows: PickerRow[] = (query.data?.data ?? []).map((g) => ({
    id: g.id,
    title: g.title,
    revision: g.revision,
    status: g.status,
    frozen: g.is_frozen,
    detail: `${t(QUESTION_TYPE_KEY[g.question_type])} - ${t('bank.picker.questionsCount', { n: formatNumber(g.questions_count ?? 0) })}`,
    pick: () =>
      onPick({
        id: g.id,
        title: g.title,
        skill: g.skill,
        question_type: g.question_type,
        revision: g.revision,
        status: g.status,
        is_frozen: g.is_frozen,
        questions_count: g.questions_count ?? 0,
      }),
  }))
  return (
    <PickerShell
      title={t('bank.picker.groupTitle')}
      searchLabel={t('bank.list.searchGroups')}
      open={open}
      onClose={onClose}
      rows={rows}
      loading={query.isPending}
      error={query.isError}
      onRetry={() => void query.refetch()}
      q={q}
      onSearch={(v) => {
        setQ(v)
        setPage(1)
      }}
      page={page}
      lastPage={query.data?.meta.last_page ?? 1}
      onPage={setPage}
    />
  )
}
