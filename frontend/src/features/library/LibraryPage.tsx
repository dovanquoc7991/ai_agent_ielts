import { useEffect, useState } from 'react'
import { Clock3, FileCheck2, ListChecks, LockKeyhole, Search, SlidersHorizontal } from 'lucide-react'
import { useNavigate } from 'react-router'
import { gatedStateOf, isBundleLocked, isQuotaLocked, type QuotaRefusal, type StudentExam, type StudentExamKind } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { SiteLogo } from '../../components/ui/SiteLogo'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { QUESTION_TYPE_KEY, SKILL_KEY } from '../exams/labels'
import { useStudentExams } from '../exam-player/hooks'
import { LastResultNote } from '../exam-player/LastResultNote'
import { quotaFromPlan } from '../exam-player/startProblems'
import { QuotaExceededNotice } from '../plan/QuotaExceededNotice'
import { useMyPlan } from '../plan/usePlan'
import { formatDuration } from './libraryUtils'
import './library.css'

/** Parts per skill: Reading has 3 passages, Listening 4 sections; with no skill chosen, up to 4. */
const PARTS_OF = { '': 4, READING: 3, LISTENING: 4 } as const
const PART_CHOICES = [0, 1, 2, 3, 4] as const

type LibraryFilter = 'all' | 'full' | 'skill' | 'part'
type LibrarySort = 'newest' | 'name'

const PER_PAGE = 24
const SEARCH_DELAY_MS = 300

const FILTERS: { value: LibraryFilter; labelKey: MessageKey; kind: StudentExamKind | '' }[] = [
  { value: 'all', labelKey: 'library.filters.all', kind: '' },
  { value: 'full', labelKey: 'library.filters.full', kind: 'FULL_MOCK' },
  { value: 'skill', labelKey: 'library.filters.skill', kind: 'SKILL_TEST' },
  { value: 'part', labelKey: 'library.filters.part', kind: 'PART_TEST' },
]

function ExamCover({ exam }: { exam: StudentExam }) {
  const { t } = useT()
  const [failed, setFailed] = useState(false)
  return (
    <div className="lib-card__cover">
      {exam.thumbnail_url && !failed ? (
        <img className="lib-card__image" src={exam.thumbnail_url} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <SiteLogo variant="full" className="lib-card__logo" />
      )}
      {exam.is_new && (
        <div className="lib-card__cover-badges">
          <span className="lib-cover-badge lib-cover-badge--new">{t('library.new')}</span>
        </div>
      )}
    </div>
  )
}

/** Percent of the counted unfinished attempt that is answered, 0-100. */
const percentOf = (u: { answered: number; total: number }) => (u.total > 0 ? Math.min(100, Math.round((u.answered / u.total) * 100)) : 0)

/**
 * One test. The whole card is the control (accessible card pattern): the title is a button whose hit area covers the
 * card, so there is exactly one focusable element and nothing interactive nested inside.
 */
function ExamCard({ exam, onOpen }: { exam: StudentExam; onOpen: (exam: StudentExam) => void }) {
  const { t, formatDate } = useT()
  const headingId = `library-exam-${exam.id}`
  const metaId = `library-exam-meta-${exam.id}`
  const unfinished = exam.unfinished ?? null
  // Out of this month's starts; an attempt already in progress can always be continued.
  const locked = isQuotaLocked(exam.access) && !exam.active_attempt_id
  const bundleLocked = isBundleLocked(exam.access)
  const scheduleState = exam.schedule?.state ?? gatedStateOf(exam.access)
  const minutes = exam.time_limit_seconds != null ? Math.ceil(exam.time_limit_seconds / 60) : null
  const percent = unfinished ? percentOf(unfinished) : 0
  const types = (exam.question_types ?? []).map((type) => (type in QUESTION_TYPE_KEY ? t(QUESTION_TYPE_KEY[type as keyof typeof QUESTION_TYPE_KEY]) : type))
  return (
    <Card as="article" padding="none" className="lib-card" aria-labelledby={headingId}>
      <ExamCover exam={exam} />
      <div className="lib-card__body">
        <div className="lib-card__tag-row">
          <Badge tone="accent" className="lib-card__tag">
            {exam.kind === 'FULL_MOCK' || exam.skill === null ? t('library.tags.fullTest') : t(SKILL_KEY[exam.skill])}
          </Badge>
          {exam.kind !== 'FULL_MOCK' && (exam.parts ?? []).length > 0 && (
            <Badge tone="neutral" className="lib-card__tag">
              {(exam.parts ?? []).join(', ')}
            </Badge>
          )}
        </div>
        <h2 id={headingId} className="lib-card__title">
          <button
            type="button"
            className="lib-card__control"
            aria-describedby={metaId}
            onClick={() => onOpen(exam)}
          >
            {exam.title}
          </button>
        </h2>
        <div className="lib-card__meta" id={metaId}>
          <span>
            <FileCheck2 size={14} aria-hidden="true" />
            {t('library.questionCount', { count: exam.question_count })}
          </span>
          {minutes !== null && (
            <span>
              <Clock3 size={14} aria-hidden="true" />
              {formatDuration(minutes, t)}
            </span>
          )}
          {locked && (
            <span className="lib-card__locked">
              <LockKeyhole size={14} aria-hidden="true" />
              {t('plan.exceeded.badge')}
            </span>
          )}
          {bundleLocked && (
            <span className="lib-card__locked">
              <LockKeyhole size={14} aria-hidden="true" />
              {t('bundles.exam.lockedBadge')}
            </span>
          )}
        </div>
        {scheduleState === 'UPCOMING' && (
          <p className="lib-card__schedule">
            <Clock3 size={14} aria-hidden="true" />
            {exam.schedule?.starts_at
              ? t('exam.schedule.opensOn', { date: formatDate(exam.schedule.starts_at, { dateStyle: 'medium', timeStyle: 'short' }) })
              : t('exam.schedule.upcomingTitle')}
          </p>
        )}
        {scheduleState === 'CLOSED' && (
          <p className="lib-card__schedule lib-card__schedule--closed">
            <LockKeyhole size={14} aria-hidden="true" />
            {t('exam.schedule.closedTitle')}
          </p>
        )}
        {types.length > 0 && (
          <p className="lib-card__types" title={types.join(' · ')}>
            <ListChecks size={14} aria-hidden="true" />
            <span>
              {types.slice(0, 3).join(' · ')}
              {types.length > 3 ? ` +${types.length - 3}` : ''}
            </span>
          </p>
        )}
        {exam.last_result && <LastResultNote result={exam.last_result} className="lib-card__last" />}
        {unfinished && (
          <div className="lib-card__progress">
            <div className="lib-card__progress-copy">
              <span>{t('library.inProgress')}</span>
              <span>{t('library.progressPercent', { percent })}</span>
            </div>
            <div
              className="lib-card__progress-track"
              role="progressbar"
              aria-label={t('library.progressLabel', { percent })}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <span style={{ width: `${percent}%` }} />
            </div>
          </div>
        )}
      </div>
    </Card>
  )
}

/** "Continue or start over?" for a test whose unfinished attempt already counts for the monthly quota. */
function ResumeDialog({ exam, onContinue, onRestart, onClose }: { exam: StudentExam | null; onContinue: () => void; onRestart: () => void; onClose: () => void }) {
  const { t } = useT()
  const unfinished = exam?.unfinished ?? null
  return (
    <Modal
      open={exam !== null && unfinished !== null}
      onClose={onClose}
      title={t('library.resume.title')}
      description={unfinished ? t('library.resume.text', { title: exam?.title ?? '', percent: percentOf(unfinished) }) : undefined}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="secondary" onClick={onRestart}>
            {t('library.resume.restart')}
          </Button>
          <Button onClick={onContinue}>{t('library.resume.continue')}</Button>
        </>
      }
    >
      <p>{t('library.resume.restartNote')}</p>
    </Modal>
  )
}

/**
 * Published tests from the exam catalog API: filter by type, search by title, sort newest or by name. A card click
 * opens the test's summary page (or offers to continue or start over a counted unfinished attempt).
 */
export default function LibraryPage() {
  const { t } = useT()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<LibraryFilter>('all')
  // The filter dialog: which skill and which part (0 = any). The draft is applied with the Apply button.
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [draft, setDraft] = useState<{ skill: '' | 'READING' | 'LISTENING'; part: 0 | 1 | 2 | 3 | 4 }>({ skill: '', part: 0 })
  const [skill, setSkill] = useState<'' | 'READING' | 'LISTENING'>('')
  const [part, setPart] = useState<0 | 1 | 2 | 3 | 4>(0)
  const [sort, setSort] = useState<LibrarySort>('newest')
  const [page, setPage] = useState(1)

  // Ask the server once typing pauses, not on every key.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search.trim())
      setPage(1)
    }, SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [search])

  const plan = useMyPlan().data
  const [resume, setResume] = useState<StudentExam | null>(null)
  const [refused, setRefused] = useState<{ kind: StudentExam['kind']; quota: QuotaRefusal | null } | null>(null)
  const summaryPath = (exam: StudentExam) => `/dashboard/exams/${encodeURIComponent(exam.slug)}`

  /**
   * Card click: continue-or-start-over for a counted unfinished attempt, the limit notice when no start is left,
   * otherwise the test's summary page (its Start button starts the attempt).
   */
  const open = (exam: StudentExam) => {
    if (exam.unfinished) setResume(exam)
    // A scheduled exam that is not open yet or has closed: the summary page explains.
    else if (exam.schedule?.state === 'UPCOMING' || exam.schedule?.state === 'CLOSED' || gatedStateOf(exam.access)) navigate(summaryPath(exam))
    // A sale-only test without a package: the summary page explains and links to the package(s).
    else if (isBundleLocked(exam.access)) navigate(summaryPath(exam))
    else if (isQuotaLocked(exam.access) && !exam.active_attempt_id) setRefused({ kind: exam.kind, quota: quotaFromPlan(plan, exam.kind) })
    else navigate(summaryPath(exam))
  }

  const kind = FILTERS.find((f) => f.value === filter)?.kind ?? ''
  const query = useStudentExams({
    kind,
    q,
    sort: sort === 'name' ? 'title' : 'newest',
    page,
    per_page: PER_PAGE,
    ...(skill ? { skill } : {}),
    ...(part ? { part } : {}),
  })
  const rows = query.data?.data ?? []
  const total = query.data?.meta.total ?? rows.length
  const lastPage = query.data?.meta.last_page ?? 1
  const activeFilters = (skill ? 1 : 0) + (part ? 1 : 0)
  const filtering = filter !== 'all' || q !== '' || activeFilters > 0

  const clearFilters = () => {
    setSearch('')
    setQ('')
    setFilter('all')
    setSkill('')
    setPart(0)
    setPage(1)
  }

  return (
    <div className="lib-page">
      <Seo title={t('library.seoTitle')} noindex canonicalPath={false} />
      <h1 className="visually-hidden">{t('library.title')}</h1>

      <div className="lib-controls">
        <label className="lib-search">
          <Search size={18} aria-hidden="true" />
          <span className="visually-hidden">{t('library.searchLabel')}</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('library.searchPlaceholder')}
          />
        </label>
        <Button
          variant="secondary"
          leftIcon={<SlidersHorizontal size={16} aria-hidden="true" />}
          aria-haspopup="dialog"
          onClick={() => {
            setDraft({ skill, part })
            setFiltersOpen(true)
          }}
        >
          {t('library.filtersButton')}
          {activeFilters > 0 && <span className="lib-filters-count">{activeFilters}</span>}
        </Button>
      </div>

      <div className="lib-filters" role="group" aria-label={t('library.filterLabel')}>
        {FILTERS.map(({ value, labelKey }) => (
          <button
            key={value}
            type="button"
            className={`lib-filter${filter === value ? ' is-active' : ''}`}
            aria-pressed={filter === value}
            onClick={() => {
              setFilter(value)
              setPage(1)
            }}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>

      <Modal
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title={t('library.filtersTitle')}
        size="sm"
        footer={
          <div className="lib-dialog__footer">
            <Button variant="ghost" onClick={() => setDraft({ skill: '', part: 0 })}>
              {t('library.filtersClear')}
            </Button>
            <Button
              onClick={() => {
                setSkill(draft.skill)
                setPart(draft.part)
                setPage(1)
                setFiltersOpen(false)
              }}
            >
              {t('library.filtersApply')}
            </Button>
          </div>
        }
      >
        <div className="lib-dialog">
          <fieldset className="lib-dialog__group">
            <legend>{t('library.filterSkill')}</legend>
            <div className="lib-filters">
              {(
                [
                  ['', t('library.allSkills')],
                  ['READING', t(SKILL_KEY.READING)],
                  ['LISTENING', t(SKILL_KEY.LISTENING)],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`lib-filter${draft.skill === value ? ' is-active' : ''}`}
                  aria-pressed={draft.skill === value}
                  // Reading has three parts, Listening four: a part that does not exist for the skill is dropped.
                  onClick={() => setDraft({ skill: value, part: draft.part > PARTS_OF[value] ? 0 : draft.part })}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="lib-dialog__group">
            <legend>{t('library.filterPart')}</legend>
            <div className="lib-filters">
              {PART_CHOICES.filter((n) => n <= PARTS_OF[draft.skill]).map((n) => (
                <button key={n} type="button" className={`lib-filter${draft.part === n ? ' is-active' : ''}`} aria-pressed={draft.part === n} onClick={() => setDraft({ ...draft, part: n })}>
                  {n === 0 ? t('library.allParts') : t('library.partN', { n })}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </Modal>

      <div className="lib-results-heading">
        <h2>{t('library.allResources')}</h2>
        <div className="lib-results-heading__tools">
          {query.isSuccess && (
            <span role="status" aria-live="polite">
              {t('library.resultCount', { count: total })}
            </span>
          )}
          <label className="lib-sort">
            <span>{t('library.sortLabel')}</span>
            <select
              value={sort}
              onChange={(event) => {
                const next = event.currentTarget.value
                if (next === 'newest' || next === 'name') {
                  setSort(next)
                  setPage(1)
                }
              }}
            >
              <option value="newest">{t('library.sort.newest')}</option>
              <option value="name">{t('library.sort.name')}</option>
            </select>
          </label>
        </div>
      </div>

      {query.isPending ? (
        <div className="lib-grid" role="status">
          <span className="visually-hidden">{t('common.loading')}</span>
          <Skeleton variant="card" />
          <Skeleton variant="card" />
          <Skeleton variant="card" />
        </div>
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : rows.length > 0 ? (
        <>
          <section className="lib-grid" aria-label={t('library.resultsLabel')} aria-busy={query.isFetching || undefined}>
            {rows.map((exam) => (
              <ExamCard key={exam.id} exam={exam} onOpen={open} />
            ))}
          </section>
          {lastPage > 1 && (
            <nav className="lib-pager" aria-label={t('common.pagination')}>
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                {t('common.previous')}
              </Button>
              <span>{t('common.pageOf', { page, count: lastPage })}</span>
              <Button variant="secondary" size="sm" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>
                {t('common.next')}
              </Button>
            </nav>
          )}
        </>
      ) : (
        <Card className="lib-empty">
          <h2>{filtering ? t('library.emptyTitle') : t('library.noTestsTitle')}</h2>
          <p>{filtering ? t('library.emptyDescription') : t('library.noTestsDescription')}</p>
          {filtering && (
            <Button variant="secondary" size="sm" onClick={clearFilters}>
              {t('library.clearFilters')}
            </Button>
          )}
        </Card>
      )}

      <ResumeDialog
        exam={resume}
        onClose={() => setResume(null)}
        onContinue={() => {
          const id = resume?.unfinished?.attempt_id
          setResume(null)
          if (id) navigate(`/exam/attempts/${encodeURIComponent(id)}`)
        }}
        onRestart={() => {
          const exam = resume
          setResume(null)
          // The summary page starts over (restart: true) from its Start button.
          if (exam) navigate(`${summaryPath(exam)}?restart=1`)
        }}
      />
      <Modal open={refused !== null} onClose={() => setRefused(null)} title={t('plan.exceeded.title')} size="sm">
        {refused && <QuotaExceededNotice kind={refused.kind} quota={refused.quota} />}
      </Modal>
    </div>
  )
}
