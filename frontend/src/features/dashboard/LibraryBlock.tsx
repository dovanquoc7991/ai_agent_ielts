import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { listCourses, queryKeys, type Course, type StudentExam } from '../../api'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { SiteLogo } from '../../components/ui/SiteLogo'
import { PHONE_PORTRAIT_QUERY, useMediaQuery } from '../../components/ui/useMediaQuery'
import { useT } from '../../i18n/i18nContext'
import { useStudentExams } from '../exam-player/hooks'
import { ResourceThumbnail } from '../library/ResourceThumbnail'
import { DashboardCard } from './DashboardCard'

function examKind(exam: StudentExam, t: ReturnType<typeof useT>['t']) {
  if (exam.kind === 'FULL_MOCK') return t('dashboardHome.library.fullMock')
  if (exam.kind === 'SKILL_TEST') return t('dashboardHome.library.skillTest')
  return t('dashboardHome.library.partTest')
}

function ExamTile({ exam }: { exam: StudentExam }) {
  const { t } = useT()
  const minutes = exam.time_limit_seconds == null ? null : Math.ceil(exam.time_limit_seconds / 60)
  const meta = [examKind(exam, t), minutes === null ? null : t('library.duration.minutes', { minutes })].filter(Boolean).join(' · ')

  return (
    <li className="dh-library__exam">
      <Link className="dh-library__exam-link" to={`/dashboard/exams/${encodeURIComponent(exam.slug)}`}>
        <span className="dh-library__cover-wrap">
          <ResourceThumbnail
            className="lib-card__cover dh-library__cover"
            imageUrl={exam.thumbnail_url}
            logo="full"
            title={exam.title}
          />
          {exam.is_new && <span className="dh-library__new">{t('dashboardHome.library.new')}</span>}
        </span>
        <span className="dh-library__exam-copy">
          <span className="dh-library__exam-title">{exam.title}</span>
          <span className="dh-library__meta">{meta}</span>
        </span>
      </Link>
    </li>
  )
}

function UpcomingCourse({ course, index }: { course: Course & { next_session_at: string }; index: number }) {
  const { t, formatDate } = useT()
  const nextSession = course.next_session_at
  const formattedDate = formatDate(nextSession, {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

  return (
    <li className="dh-library__course" data-index={index}>
      <span className="dh-library__course-icon" aria-hidden="true">
        <SiteLogo variant="mark" className="dh-library__course-logo" />
      </span>
      <span className="dh-library__course-copy">
        <span className="dh-library__course-title">{course.title}</span>
        <span className="dh-library__meta">
          {t('dashboardHome.library.courseMeta', { date: formattedDate })}
        </span>
      </span>
    </li>
  )
}

export function LibraryBlock() {
  const { t } = useT()
  // Upright phones show two tiles per row, so an even number of them. Always four are asked for: rotating reloads nothing.
  const tiles = useMediaQuery(PHONE_PORTRAIT_QUERY) ? 4 : 3
  const examsQuery = useStudentExams({ sort: 'newest', page: 1, per_page: 4 })
  const coursesQuery = useQuery({
    queryKey: queryKeys.courses,
    queryFn: ({ signal }) => listCourses(signal),
  })
  const [now] = useState(() => Date.now())
  const courses =
    coursesQuery.data
      ?.filter((course): course is Course & { next_session_at: string } => {
        if (!course.next_session_at) return false
        const nextSessionAt = Date.parse(course.next_session_at)
        return Number.isFinite(nextSessionAt) && nextSessionAt >= now
      })
      .sort((a, b) => Date.parse(a.next_session_at) - Date.parse(b.next_session_at))
      .slice(0, 2) ?? []

  return (
    <DashboardCard
      id="library"
      title={t('dashboardHome.library.title')}
      action={
        <Link to="/dashboard/library" className="dh-card__action-link">
          {t('dashboardHome.library.viewAll')}
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      }
      className="dh-card--library"
    >
      <div className="dh-library">
        {examsQuery.isPending ? (
          <ul className="dh-library__grid" aria-busy="true" aria-label={t('dashboardHome.library.tests')}>
            {Array.from({ length: tiles }, (_, index) => (
              <li className="dh-library__skeleton" key={index}>
                <Skeleton variant="rect" height={84} />
                <Skeleton variant="text" width="72%" />
                <Skeleton variant="text" width="52%" />
              </li>
            ))}
          </ul>
        ) : examsQuery.isError || !examsQuery.data ? (
          <ErrorState
            variant="inline"
            title={t('dashboardHome.library.loadTestsError')}
            message={t('dashboardHome.library.loadErrorText')}
            retryLabel={t('common.tryAgain')}
            onRetry={() => void examsQuery.refetch()}
            retrying={examsQuery.isFetching}
          />
        ) : examsQuery.data.data.length === 0 ? (
          <p className="dh-muted">{t('dashboardHome.library.noTests')}</p>
        ) : (
          <ul className="dh-library__grid" aria-label={t('dashboardHome.library.tests')}>
            {examsQuery.data.data.slice(0, tiles).map((exam) => (
              <ExamTile key={exam.id} exam={exam} />
            ))}
          </ul>
        )}

        {coursesQuery.isError ? (
          <ErrorState
            variant="inline"
            title={t('dashboardHome.library.loadCoursesError')}
            message={t('dashboardHome.library.loadErrorText')}
            retryLabel={t('common.tryAgain')}
            onRetry={() => void coursesQuery.refetch()}
            retrying={coursesQuery.isFetching}
          />
        ) : coursesQuery.isPending ? (
          <div className="dh-library__course-skeleton" aria-busy="true">
            <Skeleton variant="rect" height={72} />
            <Skeleton variant="rect" height={72} />
          </div>
        ) : (
          courses.length > 0 && (
            <ul className="dh-library__course-list" aria-label={t('dashboardHome.library.courses')}>
              {courses.map((course, index) => (
                <UpcomingCourse key={course.id} course={course} index={index} />
              ))}
            </ul>
          )
        )}
      </div>
    </DashboardCard>
  )
}
