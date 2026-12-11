import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { makeAttempt, makeContent, NOW } from '../exam-player/examFixtures'

const wait = { timeout: 5000 }
const V = '/api/v1/vocabulary'
const S = `${V}/spelling`
const settings = { daily_new_cards: 10, accent: 'en-AU', show_vi: true, sound: false, speech_rate: 1 }
const base = { 'GET /api/v1/me': { body: { data: makeUser() } }, [`GET ${V}/settings`]: { body: { data: settings } } }
const posted = (server: ReturnType<typeof mockServer>, path: string) => server.calls.filter((c) => c.method === 'POST' && c.path === path)

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1440)
  window.localStorage.clear()
})
afterEach(() => {
  resetViewport()
  vi.unstubAllGlobals()
})

describe('Listening result: save words and spelling recommendation', () => {
  const RESULT = 'GET /api/v1/attempts/ATT1/result'
  const result = () => {
    const content = makeContent()
    content.sections[0].parts[0].passage!.transcript = 'The woman asked about the accommodation. She wanted a quiet room.'
    return {
      body: {
        data: {
          attempt: { id: 'ATT1', mode: 'PART_TEST', status: 'SUBMITTED', started_at: NOW, submitted_at: NOW, expired_at: null, time_taken_seconds: 600, exam: makeAttempt().exam },
          score: { raw_score: 5, raw_max: 9, percentage: 55.6, source: 'AUTO', status: 'COMPLETE' },
          band: null,
          review: content,
        },
      },
    }
  }
  const select = (text: string) => {
    const p = screen.getByText(/accommodation/)
    const node = p.firstChild as Text
    const start = node.data.indexOf(text)
    const range = document.createRange()
    range.setStart(node, start)
    range.setEnd(node, start + text.length)
    const sel = document.getSelection()!
    sel.removeAllRanges()
    sel.addRange(range)
    act(() => {
      document.dispatchEvent(new Event('selectionchange'))
    })
  }

  it('saves a selected word with its meaning and the attempt as source', async () => {
    const server = mockServer({ ...base, [RESULT]: result(), [`POST ${V}/my-words`]: { status: 201, body: { data: { id: 'W1' }, restored: false } } })
    const user = userEvent.setup()
    renderApp('/dashboard/attempts/ATT1/result')
    await screen.findByText(/accommodation/, undefined, wait)
    expect(screen.queryByRole('button', { name: /Save to my words/ })).toBeNull()
    select('accommodation')
    await user.click(await screen.findByRole('button', { name: /Save to my words/ }))
    await user.click(screen.getByRole('button', { name: 'Save word' }))
    expect(screen.getByText('Enter the meaning.')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: /Meaning/ }), 'a place to stay')
    await user.click(screen.getByRole('button', { name: 'Save word' }))
    expect(await screen.findByText('accommodation saved to your words.', undefined, wait)).toBeInTheDocument()
    expect(posted(server, `${V}/my-words`)[0].body).toEqual({
      term: 'accommodation',
      meaning: 'a place to stay',
      source: 'LISTENING',
      source_ref: { attempt_id: 'ATT1', context_sentence: 'The woman asked about the accommodation.' },
    })
  })

  it('tells the learner when the word is already saved (409)', async () => {
    mockServer({ ...base, [RESULT]: result(), [`POST ${V}/my-words`]: { status: 409, body: { message: 'dup', reason: 'already_saved', data: { id: 'W9' } } } })
    const user = userEvent.setup()
    renderApp('/dashboard/attempts/ATT1/result')
    await screen.findByText(/accommodation/, undefined, wait)
    select('quiet room')
    await user.click(await screen.findByRole('button', { name: /Save to my words/ }))
    await user.type(screen.getByRole('textbox', { name: /Meaning/ }), 'calm')
    await user.click(screen.getByRole('button', { name: 'Save word' }))
    expect(await screen.findByText('quiet room is already in your words.', undefined, wait)).toBeInTheDocument()
  })

  it('suggests Spelling lab categories after wrong form-completion answers, with a prefilled link', async () => {
    mockServer({
      ...base,
      [RESULT]: result(),
      [`GET ${S}/recommendations`]: { body: { data: { attempt_id: 'ATT1', form_completion: { total: 3, wrong: 2 }, recommendations: [{ category: 'NAME', level: 2, missed: 1, reason: 'prompt' }] } } },
    })
    renderApp('/dashboard/attempts/ATT1/result')
    const card = await screen.findByRole('region', { name: 'Practise spelling' }, wait)
    expect(card).toHaveTextContent('You missed 2 of 3 form-completion answers')
    expect(within(card).getByRole('link', { name: /Practise Names/ })).toHaveAttribute('href', '/dashboard/practice/spelling/name?level=2')
  })

  it('shows nothing when there is nothing to suggest or the request fails', async () => {
    mockServer({ ...base, [RESULT]: result(), [`GET ${S}/recommendations`]: { status: 404, body: { message: 'x' } } })
    renderApp('/dashboard/attempts/ATT1/result')
    await screen.findByText(/accommodation/, undefined, wait)
    expect(screen.queryByRole('region', { name: 'Practise spelling' })).toBeNull()
  })
})
