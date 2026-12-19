import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { makeExam, makeReadingAttempt, makeReadingDetail, makeReadingPreview, UNTIMED_CONFIG } from './examFixtures'
import { buildContent } from './logic/content'
import { toPreviewAttempt } from './previewAdapter'

// The Reading release switch is mocked on (ReadingDisabled.test.tsx covers the off state).
vi.mock('./logic/release', () => ({ READING_ENABLED: true, WRITING_ENABLED: true, SPEAKING_ENABLED: true }))

const wait = { timeout: 10_000 }
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1280)
  resetThrottlesForTests()
  window.sessionStorage.clear()
  window.localStorage.clear()
})
afterEach(() => {
  resetViewport()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('catalog skill switch', () => {
  it('asks for Listening by default and for Reading when the Reading tab is chosen', async () => {
    const user = userEvent.setup()
    const asked: string[] = []
    mockServer({
      ...me,
      'GET /api/v1/exams': (url) => {
        asked.push(url.searchParams.get('skill') ?? '')
        return url.searchParams.get('skill') === 'READING'
          ? { body: listOf([makeExam({ id: 'R1', slug: 'reading-test-1', title: 'Reading Test 1', skill: 'READING' })]) }
          : { body: listOf([makeExam()]) }
      },
    })
    renderApp('/dashboard/exams')
    expect(await screen.findByText('Listening Test 1', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Listening' })).toHaveAttribute('aria-selected', 'true')
    await user.click(screen.getByRole('tab', { name: 'Reading' }))
    expect(await screen.findByText('Reading Test 1', undefined, wait)).toBeInTheDocument()
    expect(screen.queryByText('Listening Test 1')).toBeNull()
    expect(asked[0]).toBe('LISTENING')
    expect(asked).toContain('READING')
  })

  it('opens on Reading from the address and shows a Reading empty state', async () => {
    mockServer({ ...me, 'GET /api/v1/exams': { body: listOf([]) } })
    renderApp('/dashboard/exams?skill=READING')
    expect(await screen.findByText('No reading tests yet', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Reading' })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('Reading detail', () => {
  it('shows no audio wording and no audio acknowledgement, and Start is enabled at once', async () => {
    mockServer({ ...me, 'GET /api/v1/exams/reading-test-1': { body: { data: makeReadingDetail() } } })
    renderApp('/dashboard/exams/reading-test-1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Reading Test 1' }, wait)).toBeInTheDocument()
    expect(screen.getByText('Part 1')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(document.body.textContent).not.toMatch(/audio|recording|headphones|volume/i)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled())
  })

  it('also has no audio wording in Practice', async () => {
    mockServer({ ...me, 'GET /api/v1/exams/reading-test-1': { body: { data: makeReadingDetail({ kind: 'SKILL_TEST', config: UNTIMED_CONFIG, time_limit_seconds: null }) } } })
    renderApp('/dashboard/exams/reading-test-1')
    await screen.findByRole('heading', { level: 1, name: 'Reading Test 1' }, wait)
    expect(document.body.textContent).not.toMatch(/audio|recording|headphones|volume/i)
    expect(screen.getByText('There is no time limit for this attempt.')).toBeInTheDocument()
  })
})

describe('preview adapter with a Reading payload', () => {
  const now = new Date('2026-12-03T10:00:00Z')

  it('keeps the passage (title and body, no audio), the tri-state statements and numbers the questions 1-13', () => {
    const attempt = toPreviewAttempt(makeReadingPreview(), now)
    const parts = attempt.content?.sections[0].parts ?? []
    expect(attempt.exam.skill).toBe('READING')
    expect(parts[0].passage).toMatchObject({ id: 'RP1', skill: 'READING', title: 'The Harbour Town', audio: null })
    expect(parts[0].passage?.body).toContain('Paragraph 1-1.')
    expect(parts[0].items[0].group.questions[0].payload).toEqual({ statement: 'The town began as a market.' })
    const model = buildContent(attempt.content ?? { sections: [] })
    expect(model.questions.map((q) => q.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])
    expect(model.parts.map((p) => [p.first, p.last])).toEqual([[1, 8], [9, 13]])
  })
})

describe('admin preview as student renders Reading', () => {
  it('shows the split panes, read-only and without any save request', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:media'), revokeObjectURL: vi.fn() }))
    const server = mockServer({
      'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } },
      'GET /api/v1/admin/exam-sets/S1/versions/1/preview': { body: { data: makeReadingPreview() } },
    })
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/S1/versions/1/student-preview')
    expect(await screen.findByRole('region', { name: /Reading passage 1/ }, wait)).toBeInTheDocument()
    expect(screen.queryByText('This question type is not available in the player yet.')).toBeNull()
    expect(screen.getByRole('separator')).toBeInTheDocument()
    await user.click(within(screen.getByRole('group', { name: 'The town began as a market.' })).getByRole('radio', { name: 'TRUE' }))
    expect(within(screen.getByRole('group', { name: 'The town began as a market.' })).getByRole('radio', { name: 'TRUE' })).toBeChecked()
    expect(server.calls.filter((c) => c.method !== 'GET')).toHaveLength(0)
  })
})

describe('Reading attempt fixture', () => {
  it('is a Reading attempt without audio', () => {
    const attempt = makeReadingAttempt()
    expect(JSON.stringify(attempt.content)).not.toMatch(/"audio":\{/)
  })
})
