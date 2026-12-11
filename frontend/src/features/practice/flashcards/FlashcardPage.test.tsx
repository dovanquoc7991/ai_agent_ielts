import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ReviewCard, ReviewEvent, ReviewQueue, VocabSettings } from '../../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../../test/authHelpers'
import { polyfillDialog } from '../../../test/helpers'
import { makePlan, planReply } from '../../../test/planHelpers'
import { renderApp } from '../../../test/renderApp'

const wait = { timeout: 15000 }
const V = '/api/v1/vocabulary'
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: false, speech_rate: 1 }
const counts = { due: 2, new_available: 0, new_today: 0, reviewed_today: 0, goal: 10 }
const card = (id: string): ReviewCard => ({
  user_word_id: id, kind: 'bank', term: `word${id}`, pos: 'noun', is_new: false, state: 'LEARNING', box: 1, due_on: '2026-12-08', leech: false,
  ipa: '/wɜːd/', meaning: null, example: null, note: null, context_sentence: null, word_available: true,
  senses: [{ definition_en: `definition ${id}`, meaning_vi: `nghĩa ${id}`, example_en: `Example ${id}.`, example_vi: null }],
})
const queue = (cards: ReviewCard[]): { body: ReviewQueue } => ({ body: { data: cards, meta: { counts, has_more: false, next_offset: null, accent: 'en-GB', show_vi: true } } })
const accept = (events: ReviewEvent[]) =>
  events.map((e) => ({ client_event_id: e.client_event_id, user_word_id: e.user_word_id, ok: true, box: 2, due_on: '2026-12-10', state: 'LEARNING', leech: false, duplicate: false }))

function server(cards: ReviewCard[]) {
  return mockServer({
    'GET /api/v1/me': { body: { data: makeUser() } },
    'GET /api/v1/me/plan': planReply(makePlan('FREE')),
    [`GET ${V}/settings`]: { body: { data: settings } },
    [`GET ${V}/decks`]: { body: { data: [], meta: { current_page: 1, per_page: 50, total: 0, last_page: 1 } } },
    [`GET ${V}/review/queue`]: queue(cards),
    [`POST ${V}/reviews`]: (_u, init) => ({ body: { data: accept((JSON.parse(String(init?.body)) as { events: ReviewEvent[] }).events), meta: { counts } } }),
  })
}

describe('FlashcardPage', () => {
  beforeEach(() => {
    setXsrfCookie()
    polyfillDialog()
    window.localStorage.clear()
  })
  afterEach(() => window.localStorage.clear())

  it('has its own shell: logo and icon actions, but no footer or dashboard sidebar', async () => {
    server([card('1')])
    renderApp('/practice/flashcards')
    expect(await screen.findByRole('button', { name: 'Show answer' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Turn sounds off' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Leave practice' })).toBeInTheDocument()
    expect(screen.queryByRole('contentinfo')).toBeNull()
    expect(screen.queryByRole('navigation', { name: /main|sidebar/i })).toBeNull()
  })

  it('flips the card, shows right/wrong feedback, saves the answers and ends on a results page', async () => {
    const s = server([card('1'), card('2')])
    const user = userEvent.setup()
    renderApp('/practice/flashcards')
    await user.click(await screen.findByRole('button', { name: 'Show answer' }, wait))
    expect(screen.getByText('definition 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'In your words' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Good' }))
    expect(screen.getByText('Nice, you knew it!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await user.click(await screen.findByRole('button', { name: 'Show answer' }))
    await user.click(screen.getByRole('button', { name: 'Forgot' }))
    expect(screen.getByText('Not yet, this card will come back.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    // The forgotten card comes back for practice, then the results page shows.
    for (let i = 0; i < 3; i++) {
      const show = screen.queryByRole('button', { name: 'Show answer' })
      if (!show) break
      await user.click(show)
      await user.click(screen.getByRole('button', { name: 'Good' }))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
    }
    const sub = await screen.findByText('You finished 2 cards', {}, wait)
    const result = sub.closest('section') as HTMLElement
    expect(within(result).getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(within(result).getByText('Words to review')).toBeInTheDocument()
    expect(within(result).getByRole('link', { name: 'Back to Practice' })).toHaveAttribute('href', '/dashboard/practice/vocabulary')
    await waitFor(() => expect(s.calls.filter((c) => c.method === 'POST' && c.path === `${V}/reviews`).length).toBeGreaterThan(0), wait)
  })

  it('sends ratings left from an earlier visit even when no card is due', async () => {
    const event = { client_event_id: '01ARZ3NDEKTSV4RRFFQ69G5FAV', user_word_id: '1', rating: 'GOOD', client_reviewed_at: new Date().toISOString() }
    window.localStorage.setItem('vocab.review.outbox.v1', JSON.stringify([event]))
    const s = server([])
    renderApp('/practice/flashcards')
    await waitFor(() => expect(s.calls.filter((c) => c.method === 'POST' && c.path === `${V}/reviews`)).toHaveLength(1), wait)
  }, 20000)

  it('shows the hearts left today in the header', async () => {
    server([card('1')])
    renderApp('/practice/flashcards')
    expect(await screen.findByRole('status', { name: /hearts/i }, wait)).toHaveTextContent('5')
  })

  it('remembers the sound switch', async () => {
    server([card('1')])
    const user = userEvent.setup()
    renderApp('/practice/flashcards')
    await user.click(await screen.findByRole('button', { name: 'Turn sounds off' }, wait))
    expect(screen.getByRole('button', { name: 'Turn sounds on' })).toBeInTheDocument()
    expect(window.localStorage.getItem('flashcards.sound')).toBe('off')
  })

  it('closing goes back to the page the learner came from', async () => {
    server([card('1')])
    const user = userEvent.setup()
    const { router } = renderApp('/packages')
    await waitFor(() => expect(router.state.location.pathname).toBe('/packages'), wait)
    await router.navigate('/practice/flashcards')
    await user.click(await screen.findByRole('button', { name: 'Leave practice' }, wait))
    await user.click(await screen.findByRole('button', { name: 'Leave' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/packages'), wait)
  }, 20000)
})
