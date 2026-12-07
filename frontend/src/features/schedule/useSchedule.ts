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

/** Create (no id), update (id) or delete a study session; the session lists are read again afterwards. */
export function useStudySessionMutations() {
  const queryClient = useQueryClient()
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: queryKeys.studySessions.all })
  const save = useMutation({
    mutationFn: ({ id, body }: { id: string | null; body: StudySessionBody }) => (id ? updateStudySession(id, body) : createStudySession(body)),
    onSuccess,
  })
  const remove = useMutation({ mutationFn: (id: string) => deleteStudySession(id), onSuccess })
  return { save, remove }
}
