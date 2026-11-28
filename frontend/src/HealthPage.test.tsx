import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import HealthPage from './HealthPage'

const ok = { status: 'ok', time: '2026-11-28T10:15:30+00:00' }

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('HealthPage', () => {
  it('shows loading then ok', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(ok)))
    render(<HealthPage />)
    expect(screen.getByRole('status')).toHaveTextContent('Checking...')
    expect(await screen.findByText(/Status: ok/)).toBeInTheDocument()
    expect(screen.getByText(ok.time)).toBeInTheDocument()
  })

  it('shows error, then retry goes to loading and ok', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 500 }))
      .mockResolvedValueOnce(Response.json(ok))
    vi.stubGlobal('fetch', fetchMock)
    render(<HealthPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/500/)
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText(/Status: ok/)).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('shows loading again while retrying', async () => {
    let resolve: (r: Response) => void = () => {}
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockImplementationOnce(
        () => new Promise<Response>((r) => (resolve = r)),
      )
    vi.stubGlobal('fetch', fetchMock)
    render(<HealthPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(screen.getByRole('status')).toHaveTextContent('Checking...')
    resolve(Response.json(ok))
    expect(await screen.findByText(/Status: ok/)).toBeInTheDocument()
  })

  it('aborts in-flight request on unmount', () => {
    let signal: AbortSignal | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        signal = init?.signal ?? undefined
        return new Promise<Response>(() => {})
      }),
    )
    const { unmount } = render(<HealthPage />)
    expect(signal?.aborted).toBe(false)
    unmount()
    expect(signal?.aborted).toBe(true)
  })

  it('is wired into App at /status', async () => {
    window.history.pushState({}, '', '/status')
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(ok)))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <App />
      </QueryClientProvider>,
    )
    expect(await screen.findByText(/Status: ok/)).toBeInTheDocument()
  })
})
