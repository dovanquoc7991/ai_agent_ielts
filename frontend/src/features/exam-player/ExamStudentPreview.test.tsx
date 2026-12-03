import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { makePreview } from './examFixtures'

const wait = { timeout: 10_000 }
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }
const PATH = '/admin/exam-sets/S1/versions/1/student-preview'

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1280)
  resetThrottlesForTests()
  window.sessionStorage.clear()
  window.localStorage.clear()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:media'), revokeObjectURL: vi.fn() }))
})
afterEach(() => {
  resetViewport()
  vi.unstubAllGlobals()
})

function boot(extra: Record<string, ServerReply> = {}) {
  return mockServer({
    ...admin,
    'GET /api/v1/admin/exam-sets/S1/versions/1/preview': (url) => ({ body: { data: makePreview(url.searchParams.get('include_keys') === '1') } }),
    'GET /api/v1/admin/media/AUD1/file': { body: { bytes: true } },
    'GET /api/v1/admin/media/IMG1/file': { body: { bytes: true } },
    ...extra,
  })
}

describe('admin preview as student', () => {
  it('shows the student layout (header, part box, questions, navigator, floating buttons) with no audio start screen', async () => {
    boot()
    renderApp(PATH)
    expect(await screen.findByText('Test taker ID', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Part 1', { selector: '.xp-partbox__label' })).toBeInTheDocument()
    expect(screen.getByText('Listen and answer questions 1–8.')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Where do they meet?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument()
    // Labelled as a preview; the recording is there but nothing covers the page.
    expect(screen.getByRole('region', { name: 'Preview as student' })).toHaveTextContent(/nothing is saved or submitted/i)
    expect(document.querySelector('audio')).not.toBeNull()
    expect(document.querySelector('.xp-gate')).toBeNull()
  })

  it('lets the admin answer and move around locally, and sends nothing but reads', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp(PATH)
    await screen.findByText('Test taker ID', undefined, wait)

    const radio = () => within(screen.getByRole('group', { name: 'Where do they meet?' })).getByRole('radio', { name: /Library/ })
    await user.click(radio())
    expect(radio()).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: /^Part 2/ }))
    expect(await screen.findByText('What is the speaker studying?')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: /What is the speaker studying/ }), 'biology')
    expect(screen.getByRole('textbox', { name: /What is the speaker studying/ })).toHaveValue('biology')

    // Past the autosave interval of the player: still no write, no attempt, no grant.
    await new Promise((resolve) => setTimeout(resolve, 700))
    expect(server.calls.filter((c) => c.method !== 'GET')).toEqual([])
    expect(server.calls.some((c) => c.path.includes('/attempts') || c.path.includes('/grant'))).toBe(false)
  })

  it('keeps the answers apart: keys are fetched and shown only after "Show answers", in the strip, not in the questions', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp(PATH)
    await screen.findByText('Test taker ID', undefined, wait)
    expect(server.calls.some((c) => c.path.includes('include_keys'))).toBe(false)
    expect(screen.queryByText(/key-Q1/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Show answers' }))
    const strip = screen.getByRole('region', { name: 'Preview as student' })
    expect(await within(strip).findByText(/key-Q1/, undefined, wait)).toBeInTheDocument()
    expect(within(strip).getByText('Answer keys for this part (admin only)')).toBeInTheDocument()
    expect(server.calls.filter((c) => c.path.includes('include_keys=1'))).toHaveLength(1)
    expect(document.querySelector('#xp-questions')?.textContent).not.toContain('key-Q1')

    await user.click(screen.getByRole('checkbox', { name: 'Show answers' }))
    expect(within(strip).queryByText(/key-Q1/)).not.toBeInTheDocument()
  })

  it('does not submit: the review screen says so, and exit goes back to the version page', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp(PATH)
    await screen.findByText('Test taker ID', undefined, wait)
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(await screen.findByRole('button', { name: 'Submit' }))
    expect(await screen.findByText('Submitting is turned off in the preview. Nothing was sent.')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(server.calls.filter((c) => c.method !== 'GET')).toEqual([])
    expect(screen.getByRole('link', { name: 'Exit preview' })).toHaveAttribute('href', '/admin/exam-sets/S1/versions/1')
  })

  it('shows an error with a way out when the preview cannot be loaded', async () => {
    mockServer({ ...admin, 'GET /api/v1/admin/exam-sets/S1/versions/1/preview': { status: 500, body: { message: 'boom', code: 'server_error' } } })
    renderApp(PATH)
    expect(await screen.findByRole('link', { name: 'Exit preview' }, wait)).toHaveAttribute('href', '/admin/exam-sets/S1/versions/1')
    await waitFor(() => expect(screen.queryByText('Test taker ID')).not.toBeInTheDocument())
  })

  it('is reachable from the preview page, keeping the chosen mode', async () => {
    boot()
    renderApp('/admin/exam-sets/S1/versions/1/preview?mode=PART_TEST')
    expect(await screen.findByRole('link', { name: 'Preview as student' }, wait)).toHaveAttribute('href', '/admin/exam-sets/S1/versions/1/student-preview?mode=PART_TEST')
  })
})
