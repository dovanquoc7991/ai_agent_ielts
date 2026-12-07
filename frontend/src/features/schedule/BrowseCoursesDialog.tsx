import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { enrollCourse, leaveCourse, listCourses, queryKeys, type Course } from '../../api'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/toastContext'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'

/**
 * Lists the published courses with Join / Leave. After a change the schedule, courses and notifications are read again
 * (no optimistic update), so the calendar and the rail show the new sessions.
 */
export function BrowseCoursesDialog({ onClose }: { onClose: () => void }) {
  const { t, formatDate } = useT()
  const toast = useToast()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: queryKeys.courses, queryFn: ({ signal }) => listCourses(signal) })
  const change = useMutation({
    mutationFn: (course: Course) => (course.enrolled ? leaveCourse(course.id) : enrollCourse(course.id)),
    onSuccess: async (_data, course) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.courses }),
        queryClient.invalidateQueries({ queryKey: queryKeys.schedule.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
      ])
      toast.success(t(course.enrolled ? 'schedulePage.browse.left' : 'schedulePage.browse.joined', { title: course.title }))
    },
    onError: () => toast.error(t('schedulePage.browse.failed')),
  })
  const courses = query.data ?? []

  return (
    <Modal open onClose={onClose} title={t('schedulePage.browse.title')} size="md">
      {query.isPending ? (
        <div role="status">
          <span className="visually-hidden">{t('common.loading')}</span>
          <Skeleton variant="card" />
        </div>
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : courses.length === 0 ? (
        <p className="schedule-course-browser__empty">{t('schedulePage.browse.empty')}</p>
      ) : (
        <ul className="schedule-course-browser">
          {courses.map((course) => (
            <li className="schedule-course-browser__item" key={course.id}>
              <div className="schedule-course-browser__copy">
                <strong>{course.title}</strong>
                {course.description && <p>{course.description}</p>}
                <span>
                  {t('schedulePage.browse.sessions', { count: course.sessions_count })}
                  {course.next_session_at &&
                    ` · ${t('schedulePage.browse.next', { date: formatDate(course.next_session_at, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) })}`}
                </span>
              </div>
              <Button
                size="sm"
                variant={course.enrolled ? 'secondary' : 'primary'}
                loading={change.isPending && change.variables?.id === course.id}
                disabled={change.isPending}
                aria-label={t(course.enrolled ? 'schedulePage.browse.leaveNamed' : 'schedulePage.browse.joinNamed', { title: course.title })}
                onClick={() => change.mutate(course)}
              >
                {t(course.enrolled ? 'schedulePage.browse.leave' : 'schedulePage.browse.join')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
