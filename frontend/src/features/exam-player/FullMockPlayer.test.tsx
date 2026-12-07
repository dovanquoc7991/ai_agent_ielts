import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AttemptConfig, StudentContent } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { buildContent, crossesSection } from './logic/content'
import { makeAttempt, makeContent, makeReadingContent, PART_TEST_CONFIG, saveOk } from './examFixtures'

const wait = { timeout: 10_000 }

/** A full mock (ADR-018): Listening (questions 1-9) then Reading (numbered from 1 again), forward-only. */
function fullMockContent(): StudentContent {
  const reading = makeReadingContent().sections[0]
  return { sections: [makeContent().sections[0], { ...reading, position: 2 }] }
}
const FULL_MOCK_CONFIG: AttemptConfig = { ...PART_TEST_CONFIG, navigation: { order: 'forward_only', return_to_previous_section: false } }

function boot() {
  return mockServer({
    'GET /api/v1/me': { body: { data: makeUser() } },
    'POST /api/v1/attempts/ATT1/resume': {
      body: {
        data: makeAttempt({
          mode: 'FULL_MOCK',
          exam: { id: 'EXF', slug: 'full-mock-1', title: 'Full Mock 1', kind: 'FULL_MOCK', skill: null, module: 'ACADEMIC', version: 1 },
          config: FULL_MOCK_CONFIG,
          content: fullMockContent(),
          // The candidate is on the last Listening question.
          last_position: { question_id: 'Q9' },
        }),
      },
    },
    'PUT /api/v1/attempts/ATT1/answers': (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { answers: { question_id: string; client_seq: number }[] }
      return { body: saveOk(body.answers) }
    },
  })
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1280)
  resetThrottlesForTests()
  window.sessionStorage.clear()
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
})
afterEach(() => {
  resetViewport()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('full mock content model', () => {
  it('names the section of each part only when there are several sections, and detects a move into the next section', () => {
    const model = buildContent(fullMockContent())
    expect(model.parts.map((p) => p.sectionSkill)).toEqual(['LISTENING', 'LISTENING', 'READING', 'READING'])
    expect(buildContent(makeContent()).parts.every((p) => p.sectionSkill === null)).toBe(true)
    // Numbers restart in Reading, ids stay unique.
    expect(model.questions.filter((q) => q.number === 1)).toHaveLength(2)
    expect(new Set(model.questions.map((q) => q.id)).size).toBe(model.questions.length)
    expect(crossesSection(model.questions, 'Q9', 'RQ1', false)).toBe(true)
    expect(crossesSection(model.questions, 'Q9', 'RQ1', true)).toBe(false)
    expect(crossesSection(model.questions, 'Q1', 'Q2', false)).toBe(false)
  })
})

describe('full mock player (Listening then Reading)', () => {
  it('asks before moving on to Reading, then shows the Reading workspace with section-aware navigator labels and no audio control', async () => {
    const user = userEvent.setup()
    boot()
    renderApp('/exam/attempts/ATT1')
    expect(await screen.findByRole('heading', { level: 2, name: 'Question 9' }, wait)).toBeInTheDocument()
    // Section-aware part labels: numbers restart in each section.
    const nav = screen.getByRole('navigation', { name: 'Questions' })
    expect(within(nav).getByText('Listening · Part 2')).toBeInTheDocument()
    expect(within(nav).getByRole('button', { name: /^Listening, question 9, current/ })).toBeInTheDocument()
    expect(within(nav).getByRole('button', { name: /^Reading · Passage 1: 0 of 8/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Move on to Reading?' }, wait)
    expect(within(confirm).getByText('You cannot return to Listening after you move on. Your Listening answers are saved.')).toBeInTheDocument()
    await user.click(within(confirm).getByRole('button', { name: 'Stay in Listening' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(screen.getByRole('heading', { level: 2, name: 'Question 9' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(within(await screen.findByRole('alertdialog', { name: 'Move on to Reading?' }, wait)).getByRole('button', { name: 'Go to Reading' }))
    expect(await screen.findByText('Reading passage 1', undefined, wait)).toBeInTheDocument()
    const navAfter = screen.getByRole('navigation', { name: 'Questions' })
    expect(within(navAfter).getByRole('button', { name: /^Reading, questions? 1/ })).toHaveAttribute('aria-current', 'true')
    // Listening is behind: its jump button is locked.
    expect(within(navAfter).getByRole('button', { name: /^Listening · Part 2/ })).toHaveAttribute('aria-disabled', 'true')
    // No recording to report on or control in a Reading part.
    const header = document.querySelector('header.xp-header') as HTMLElement
    expect(within(header).queryByRole('button', { name: /Play|Pause|Resume/ })).toBeNull()
  })
})
