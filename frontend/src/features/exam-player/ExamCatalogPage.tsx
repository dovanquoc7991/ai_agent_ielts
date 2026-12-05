import type { ReactNode } from 'react'
import { FileCheck2, History, Lock } from 'lucide-react'
import type { StudentExam, StudentExamKind } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { Tabs, panelId, tabId } from '../../components/ui/Tabs'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { FilterBar, useListParams } from '../account/FilterBar'
import { MODE_KEY, MODULE_KEY } from '../exams/labels'
import { useStudentExams } from './hooks'
import { READING_ENABLED } from './logic/release'
import { trialOf } from './logic/trial'
import './exam-student.css'
import '../../pages/pages.css'
import '../account/account.css'

const PER_PAGE = 12
const KINDS: StudentExamKind[] = ['PRACTICE', 'PART_TEST']
const SKILL_TABS = 'exam-skill'
const SKILLS = ['LISTENING', 'READING'] as const
type CatalogSkill = (typeof SKILLS)[number]
const parseSkill = (v: string): CatalogSkill => (v === 'READING' ? 'READING' : 'LISTENING')
const parseKind = (v: string): StudentExamKind | '' => (KINDS as string[]).includes(v) ? (v as StudentExamKind) : ''

function ExamCard({ exam }: { exam: StudentExam }) {
  const { t } = useT()
  const blocked = exam.access !== null && !exam.access.allowed
  const trial = trialOf(exam.access)
  const headingId = `exam-${exam.id}`
  return (
    <Card as="article" aria-labelledby={headingId} padding="lg" className="xs-card">
      <div className="xs-card__badges">
        <Badge tone={exam.kind === 'PART_TEST' ? 'accent' : 'info'}>{t(MODE_KEY[exam.kind])}</Badge>
        <Badge variant="outline">{t(MODULE_KEY[exam.module])}</Badge>
        {exam.active_attempt_id && <Badge tone="warning">{t('exam.catalog.inProgress')}</Badge>}
        {trial.via === 'TRIAL' && <Badge tone="success">{trial.remaining !== null && trial.total !== null ? t('exam.trial.badge', { left: trial.remaining, total: trial.total }) : t('exam.trial.badgeShort')}</Badge>}
        {blocked && (
          <Badge tone="neutral" icon={<Lock size={12} aria-hidden="true" />}>
            {t('exam.catalog.packageRequired')}
          </Badge>
        )}
      </div>
      <h2 id={headingId} className="xs-card__title">
        {exam.title}
      </h2>
      <p className="xs-card__meta">
        <FileCheck2 size={14} aria-hidden="true" /> {t('exam.catalog.questions', { count: exam.question_count })}
      </p>
      <Button to={`/dashboard/exams/${encodeURIComponent(exam.slug)}`} variant={exam.active_attempt_id ? 'primary' : 'secondary'} aria-describedby={headingId}>
        {exam.active_attempt_id ? t('exam.catalog.continue') : t('exam.catalog.open')}
      </Button>
    </Card>
  )
}

/** Listening and Reading library (a skill switch in the address, default Listening): published Practice and Part Test sets the account can see; locked sets explain why. */
export default function ExamCatalogPage() {
  const { t } = useT()
  const { page, get, set, setPage } = useListParams()
  const skill = READING_ENABLED ? parseSkill(get('skill')) : 'LISTENING'
  const kind = parseKind(get('kind'))
  const q = get('q')
  const query = useStudentExams({ skill, kind, q, page, per_page: PER_PAGE })
  const rows = query.data?.data ?? []
  const lastPage = query.data?.meta.last_page ?? 1
  // The account's free attempts for this skill, read from the rows already loaded (no extra request).
  const trial = trialOf(rows.find((r) => r.access?.trial_total != null)?.access)
  const filtering = kind !== '' || q !== ''

  // With the skill switch on, the results are the panel of the chosen tab.
  const wrap = (results: ReactNode) =>
    READING_ENABLED ? (
      <div role="tabpanel" id={panelId(SKILL_TABS, skill)} aria-labelledby={tabId(SKILL_TABS, skill)} className="stack">
        {results}
      </div>
    ) : (
      results
    )

  return (
    <div className="stack">
      <Seo title={t('exam.catalog.seoTitle')} noindex canonicalPath={false} />
      <div className="acct-head xs-head">
        <div>
          <h1>{t('exam.catalog.title')}</h1>
          <p>{t('exam.catalog.intro')}</p>
          {trial.remaining !== null && trial.total !== null && (
            <p className="xs-note">{t('exam.trial.summary', { skill: t(`exam.catalog.skills.${skill}`), left: trial.remaining, total: trial.total })}</p>
          )}
        </div>
        <Button to="/dashboard/attempts" variant="secondary" leftIcon={<History size={16} aria-hidden="true" />}>
          {t('exam.catalog.myAttempts')}
        </Button>
      </div>

      {READING_ENABLED && (
      <Tabs
        ariaLabel={t('exam.catalog.skill')}
        idPrefix={SKILL_TABS}
        value={skill}
        onChange={(id) => set({ skill: id === 'LISTENING' ? null : id })}
        tabs={SKILLS.map((k) => ({ id: k, label: t(`exam.catalog.skills.${k}`) }))}
      />
      )}

      <FilterBar
        filters={[{ key: 'kind', label: t('exam.catalog.kind'), options: KINDS.map((k) => ({ value: k, label: t(MODE_KEY[k]) })) }]}
        searchKey="q"
        searchLabel={t('exam.catalog.search')}
        get={get}
        set={set}
      />

      {wrap(
      query.isPending ? (
        <div className="xs-grid" role="status">
          <span className="visually-hidden">{t('common.loading')}</span>
          <Skeleton variant="card" />
          <Skeleton variant="card" />
          <Skeleton variant="card" />
        </div>
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={filtering ? t('exam.catalog.noMatchTitle') : t(skill === 'READING' ? 'exam.catalog.emptyTitleReading' : 'exam.catalog.emptyTitle')}
          description={filtering ? t('exam.catalog.noMatchText') : t('exam.catalog.emptyText')}
          action={filtering ? <Button onClick={() => set({ kind: null, q: null })}>{t('common.clearFilters')}</Button> : undefined}
        />
      ) : (
        <>
          <p className="visually-hidden" role="status" aria-live="polite">
            {t('exam.catalog.resultCount', { count: query.data?.meta.total ?? rows.length })}
          </p>
          <div className="xs-grid" aria-busy={query.isFetching || undefined}>
            {rows.map((exam) => (
              <ExamCard key={exam.id} exam={exam} />
            ))}
          </div>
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
      ),
      )}
    </div>
  )
}
