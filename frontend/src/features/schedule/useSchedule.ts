import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createStudySession,
  deleteStudySession,
  getMySchedule,
  listStudySessions,
  queryKeys,
  updateStudySession,
  type StudySessionBody,
} from '../../api'

/** The current time (epoch ms), updated at the start of every minute. */
export function useMinuteNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let id = 0
    const schedule = () => {
      id = window.setTimeout(() => {
        setNow(Date.now())
        schedule()
      }, 60_000 - (Date.now() % 60_000))
    }
    schedule()
    return () => window.clearTimeout(id)
  }, [])
  return now
}

/** Server schedule items (exams, courses, events) overlapping [from, to). */
export function useScheduleItems(from: string, to: string) {
  return useQuery({
    queryKey: queryKeys.schedule.range(from, to),
    queryFn: ({ signal }) => getMySchedule(from, to, signal),
    staleTime: 60_000,
  })
}

/** The learner's own study sessions overlapping [from, to). */
export function useStudySessions(from: string, to: string) {
  return useQuery({
    queryKey: queryKeys.studySessions.range(from, to),
    queryFn: ({ signal }) => listStudySessions(from, to, signal),
    staleTime: 60_000,
  })
}

/** Create (no id), update (id) or delete a study session; the session lists and notifications are read again afterwards. */
export function useStudySessionMutations() {
  const queryClient = useQueryClient()
  const onSuccess = () => {
    // Not awaited: the dialog must not wait for the notification feed.
    void queryClient.invalidateQueries({ queryKey: queryKeys.notifications })
    return queryClient.invalidateQueries({ queryKey: queryKeys.studySessions.all })
  }
  const save = useMutation({
    mutationFn: ({ id, body }: { id: string | null; body: StudySessionBody }) => (id ? updateStudySession(id, body) : createStudySession(body)),
    onSuccess,
  })
  const remove = useMutation({ mutationFn: (id: string) => deleteStudySession(id), onSuccess })
  return { save, remove }
}
