import { useQuery } from '@tanstack/react-query'
import { api } from '../../api'

export type FaqScope = 'home' | 'packages'

export interface Faq {
  id: number
  question: string
  answer: string
  scope: string
  sort_order: number
}

/** GET /api/v1/faqs?scope= (the legacy settings.faq key is ignored). */
export function getFaqs(scope: FaqScope, signal?: AbortSignal) {
  return api.get<{ data: Faq[] }>('/api/v1/faqs', { query: { scope }, signal })
}

export function useFaqs(scope: FaqScope, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['faqs', scope] as const,
    queryFn: ({ signal }) => getFaqs(scope, signal),
    staleTime: 2 * 60_000,
  })
}

/** Keeps only entries with both fields; the API already orders them. */
export function usableFaqs(list: Faq[] | undefined): Faq[] {
  return (list ?? []).filter((f) => f && f.question?.trim() && f.answer?.trim())
}
