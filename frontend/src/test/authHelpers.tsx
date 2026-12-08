import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { ToastProvider } from '../components/ui'
import { RootLayout } from '../layouts/RootLayout'
import { I18nProvider } from '../i18n'
import { ThemeProvider } from '../theme'
import { mockFetch, type MockReply } from './helpers'

export function makeUser(over: Record<string, unknown> = {}) {
  return {
    id: 1,
    name: 'Ann Lee',
    nickname: null,
    email: 'ann@example.test',
    phone: null,
    locale: null,
    role: 'CUSTOMER',
    email_verified: true,
    email_verified_at: '2026-11-28T10:00:00+00:00',
    created_at: '2026-11-01T10:00:00+00:00',
    avatar_emoji: null,
    avatar_id: null,
    avatar_image_url: null,
    date_of_birth: null,
    gender: null,
    learning_goals: {
      target_band: null,
      exam_date: null,
      study_purpose: null,
      current_level: null,
      daily_study_minutes: null,
      weekly_study_minutes: null,
      monthly_study_minutes: null,
    },
    // Existing accounts are onboarded (ADR-014); pass onboarding_completed: false to test the survey.
    onboarding_completed: true,
    ...over,
  }
}

export const emptyList = (perPage = 15) => ({
  data: [],
  links: {},
  meta: { current_page: 1, per_page: perPage, total: 0, last_page: 1 },
})

export type ServerReply = MockReply | ((url: URL, init: RequestInit | undefined) => MockReply)

/**
 * Method-aware fetch mock: keys look like "POST /api/v1/auth/login" (or just a path for GET).
 * The CSRF endpoint and public settings have defaults. Unknown routes answer 404.
 */
export function mockServer(table: Record<string, ServerReply>) {
  const calls: { method: string; path: string; body: unknown; headers: Record<string, string> }[] = []
  const fn = mockFetch((url, init) => {
    const method = (init?.method ?? 'GET').toUpperCase()
    let body: unknown
    try {
      body =
        init?.body instanceof FormData
          ? Object.fromEntries(init.body.entries())
          : init?.body
            ? JSON.parse(String(init.body))
            : undefined
    } catch {
      body = init?.body
    }
    calls.push({ method, path: url.pathname + url.search, body, headers: (init?.headers ?? {}) as Record<string, string> })
    const hit = table[`${method} ${url.pathname}`] ?? (method === 'GET' ? table[url.pathname] : undefined)
    if (hit) return typeof hit === 'function' ? hit(url, init) : hit
    // The startup probe. Unless a test defines it, derive it from the /me entry the way the real
    // endpoint behaves: 200 {data: user|null} (never 401), other statuses pass through.
    if (method === 'GET' && url.pathname === '/api/v1/auth/session') {
      const me = table['GET /api/v1/me'] ?? table['/api/v1/me']
      if (me) {
        const r = typeof me === 'function' ? me(url, init) : me
        const status = r.status ?? 200
        if (status === 401) return { body: { data: null } }
        return { ...r }
      }
    }
    if (url.pathname === '/sanctum/csrf-cookie') return { status: 204 }
    if (url.pathname === '/api/v1/settings/public') return { body: { data: { site_name: 'Test Site' } } }
    return undefined
  })
  return { fn, calls, count: (method: string, path: string) => calls.filter((c) => c.method === method && c.path.startsWith(path)).length }
}

export function renderRoutes(children: RouteObject[], path: string, client?: QueryClient) {
  const queryClient = client ?? new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
  const router = createMemoryRouter([{ element: <RootLayout />, children }], { initialEntries: [path] })
  const utils = render(
    <ThemeProvider>
      <I18nProvider>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <RouterProvider router={router} />
          </ToastProvider>
        </QueryClientProvider>
      </I18nProvider>
    </ThemeProvider>,
  )
  return { ...utils, router, queryClient }
}

/** Skips the CSRF pre-flight by presenting a cookie. */
export function setXsrfCookie(value = 'test-token') {
  document.cookie = `XSRF-TOKEN=${value}; path=/`
}
