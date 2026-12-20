import type { ReactNode } from 'react'
import { FileCheck2, History, Lock } from 'lucide-react'
import { Link } from 'react-router'
import { isBundleLocked, isQuotaLocked, QUOTA_KINDS, type StudentExam, type StudentExamKind } from '../../api'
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
import { useMyPlan } from '../plan/usePlan'
import { PRICING_PATH } from '../pricing/plans'
import { BundleLinks } from './BundleLock'
import { useStudentExams } from './hooks'
import { READING_ENABLED, SPEAKING_ENABLED, WRITING_ENABLED } from './logic/release'
import './exam-student.css'
import '../../pages/pages.css'
import '../account/account.css'

const PER_PAGE = 12
const KINDS: StudentExamKind[] = ['SKILL_TEST', 'PART_TEST']
const SKILL_TABS = 'exam-skill'
/** One tab per served skill, plus full mocks (no single skill). */
const SKILLS = ['LISTENING', 'READING', 'WRITING', 'SPEAKING', 'FULL_MOCK'] as const
type CatalogTab = (typeof SKILLS)[number]
const SKILL_SWITCH = READING_ENABLED || WRITING_ENABLED || SPEAKING_ENABLED
const shownSkills = SKILLS.filter((k) => (k !== 'READING' || READING_ENABLED) && (k !== 'WRITING' || WRITING_ENABLED) && (k !== 'SPEAKING' || SPEAKING_ENABLED))
const parseSkill = (v: string): CatalogTab => shownSkills.find((k) => k === v) ?? 'LISTENING'
const parseKind = (v: string): StudentExamKind | '' => (KINDS as string[]).includes(v) ? (v as StudentExamKind) : ''

/** "3 part tests left this month" per kind, from the learner's plan. */
function QuotaSummary() {
  const { t } = useT()
  const plan = useMyPlan().data
  if (!plan) return null
  return (
    <ul className="xs-quota" aria-label={t('plan.usageTitle')}>
      {QUOTA_KINDS.map((kind) => {
        const q = plan.quotas[kind]
        if (!q) return null
        return <li key={kind}>{q.remaining === null ? t(`plan.unlimited.${kind}`) : t(`plan.remaining.${kind}`, { count: q.remaining })}</li>
      })}
    </ul>
  )
}

function ExamCard({ exam }: { exam: StudentExam }) {
  const { t } = useT()
  // Out of this month's starts: an attempt already running can always be continued.
  const blocked = isQuotaLocked(exam.access) && !exam.active_attempt_id
  const bundleLocked = isBundleLocked(exam.access)
  const headingId = `exam-${exam.id}`
  return (
    <Card as="article" aria-labelledby={headingId} padding="lg" className="xs-card">
      <div className="xs-card__badges">
        <Badge tone={exam.kind === 'PART_TEST' ? 'accent' : 'info'}>{t(MODE_KEY[exam.kind])}</Badge>
        <Badge variant="outline">{t(MODULE_KEY[exam.module])}</Badge>
        {exam.is_new && <Badge tone="success">{t('library.new')}</Badge>}
        {exam.active_attempt_id && <Badge tone="warning">{t('exam.catalog.inProgress')}</Badge>}
        {bundleLocked && (
          <Badge tone="neutral" icon={<Lock size={12} aria-hidden="true" />}>
            {t('bundles.exam.lockedBadge')}
          </Badge>
        )}
        {blocked && (
          <Badge tone="neutral" icon={<Lock size={12} aria-hidden="true" />}>
            {t('plan.exceeded.badge')}
          </Badge>
        )}
      </div>
      <h2 id={headingId} className="xs-card__title">
        {exam.title}
      </h2>
      <p className="xs-card__meta">
        <FileCheck2 size={14} aria-hidden="true" /> {t('exam.catalog.questions', { count: exam.question_count })}
      </p>
      {bundleLocked && (
        <p className="xs-note">
          <BundleLinks bundles={exam.bundle_required?.bundles} />
        </p>
      )}
      {blocked && (
        <p className="xs-note">
          <Link to={PRICING_PATH}>{t('plan.exceeded.hint')}</Link>
        </p>
      )}
      {exam.active_attempt_id ? (
        <Button to={`/exam/attempts/${encodeURIComponent(exam.active_attempt_id)}`} variant="primary" aria-describedby={headingId}>
          {t('exam.catalog.continue')}
        </Button>
      ) : (
        <Button to={`/dashboard/exams/${encodeURIComponent(exam.slug)}`} variant="secondary" aria-describedby={headingId}>
          {t('exam.catalog.open')}
        </Button>
      )}
    </Card>
  )
}

/**
 * Listening, Reading and full-mock catalog (a tab in the address, default Listening): published sets the account
 * can see, with this month's remaining starts per kind; sets out of quota say so and link to the plans.
 */
export default function ExamCatalogPage() {
  const { t } = useT()
  const { page, get, set, setPage } = useListParams()
  const skill = parseSkill(get('skill'))
  const fullMock = skill === 'FULL_MOCK'
  const kind = fullMock ? 'FULL_MOCK' : parseKind(get('kind'))
  const q = get('q')
  const query = useStudentExams(fullMock ? { kind, q, page, per_page: PER_PAGE } : { skill, kind, q, page, per_page: PER_PAGE })
  const rows = query.data?.data ?? []
  const lastPage = query.data?.meta.last_page ?? 1
  const filtering = (!fullMock && kind !== '') || q !== ''

  // With the skill switch on, the results are the panel of the chosen tab.
  const wrap = (results: ReactNode) =>
    SKILL_SWITCH ? (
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
          <QuotaSummary />
        </div>
        {/* The attempts list was removed: past tests are in the Progress page's test history. */}
        <Button to="/dashboard/progress" variant="secondary" leftIcon={<History size={16} aria-hidden="true" />}>
          {t('progressPage.history.title')}
        </Button>
      </div>

      {SKILL_SWITCH && (
      <Tabs
        ariaLabel={t('exam.catalog.skill')}
        idPrefix={SKILL_TABS}
        value={skill}
        onChange={(id) => set({ skill: id === 'LISTENING' ? null : id, kind: null })}
        tabs={shownSkills.map((k) => ({ id: k, label: t(`exam.catalog.skills.${k}`) }))}
      />
      )}

      <FilterBar
        filters={fullMock ? [] : [{ key: 'kind', label: t('exam.catalog.kind'), options: KINDS.map((k) => ({ value: k, label: t(MODE_KEY[k]) })) }]}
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
          title={filtering ? t('exam.catalog.noMatchTitle') : t(skill === 'READING' ? 'exam.catalog.emptyTitleReading' : skill === 'WRITING' ? 'exam.catalog.emptyTitleWriting' : skill === 'SPEAKING' ? 'exam.catalog.emptyTitleSpeaking' : fullMock ? 'exam.catalog.emptyTitleFull' : 'exam.catalog.emptyTitle')}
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
