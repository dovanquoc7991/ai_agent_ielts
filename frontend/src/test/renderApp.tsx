import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { ToastProvider } from '../components/ui'
import { createTestRouter } from '../router'
import { ThemeProvider } from '../theme'

export type Routes = Record<string, { status?: number; body: unknown }>

/** The startup probe answers like the real endpoint: derived from a /me entry, else a guest (200, data null). */
function sessionFromMe(pathname: string, routes: Routes): { status?: number; body: unknown } | undefined {
  if (pathname !== '/api/v1/auth/session') return undefined
  const me = routes['/api/v1/me']
  if (me && (me.status ?? 200) !== 401) return me
  return { body: { data: null } }
}

/**
 * Stubs global fetch with a path-keyed table (query string ignored).
 * Unknown paths respond 404 with the error envelope.
 */
export function mockApi(routes: Routes = {}) {
  const fn = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const hit = routes[url.pathname] ?? sessionFromMe(url.pathname, routes)
    if (!hit) {
      return Response.json(
        { message: 'Not found', code: 'not_found', request_id: 'req-test-0001' },
        { status: 404 },
      )
    }
    return Response.json(hit.body, { status: hit.status ?? 200 })
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

export function renderApp(path = '/') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 0 } },
  })
  const router = createTestRouter([path])
  const utils = render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  )
  return { ...utils, router, queryClient }
}
