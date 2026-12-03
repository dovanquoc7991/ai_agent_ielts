import { useQuery } from '@tanstack/react-query'
import {
  getAttemptResult,
  getStudentExam,
  listAttempts,
  listStudentExams,
  type AttemptListParams,
  type StudentExamParams,
} from '../../api'

export const examKeys = {
  list: (params: StudentExamParams) => ['student-exams', 'list', params] as const,
  detail: (slug: string) => ['student-exams', 'detail', slug] as const,
  attempts: (params: AttemptListParams) => ['student-attempts', 'list', params] as const,
  result: (id: string) => ['student-attempts', 'result', id] as const,
}

export function useStudentExams(params: StudentExamParams) {
  return useQuery({
    queryKey: examKeys.list(params),
    queryFn: ({ signal }) => listStudentExams(params, signal),
    // Entitlements and active attempts change outside this page: always re-read when it opens.
    refetchOnMount: 'always',
  })
}

export function useStudentExam(slug: string) {
  return useQuery({
    queryKey: examKeys.detail(slug),
    queryFn: ({ signal }) => getStudentExam(slug, signal),
    enabled: slug !== '',
    refetchOnMount: 'always',
  })
}

export function useAttemptHistory(params: AttemptListParams) {
  return useQuery({
    queryKey: examKeys.attempts(params),
    queryFn: ({ signal }) => listAttempts(params, signal),
    refetchOnMount: 'always',
  })
}

export function useAttemptResult(id: string) {
  return useQuery({
    queryKey: examKeys.result(id),
    queryFn: ({ signal }) => getAttemptResult(id, signal),
    enabled: id !== '',
    // An ended attempt never changes.
    staleTime: 5 * 60_000,
  })
}
