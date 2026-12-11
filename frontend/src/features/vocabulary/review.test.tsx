import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReviewCard, ReviewEvent, ReviewQueue, VocabSettings } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { makePlan, planReply } from '../../test/planHelpers'
import { OUTBOX_KEY } from './reviewOutbox'

const wait = { timeout: 5000 }
const V = '/api/v1/vocabulary'
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: false, speech_rate: 1 }
const settingsReply = { [`GET ${V}/settings`]: { body: { data: settings } } }

const card = (id: string, over: Partial<ReviewCard> = {}): ReviewCard => ({
  user_word_id: id,
  kind: 'bank',
  term: `word${id}`,
  pos: 'noun',
  is_new: false,
  state: 'LEARNING',
  box: 1,
  due_on: '2026-12-08',
  leech: false,
  ipa: '/wɜːd/',
  meaning: null,
  example: null,
  note: null,
  context_sentence: null,
  word_available: true,
  senses: [{ definition_en: `definition ${id}`, meaning_vi: `nghĩa ${id}`, example_en: `Example sentence ${id}.`, example_vi: `Ví dụ ${id}.` }],
  ...over,
})

const counts = { due: 2, new_available: 3, new_today: 0, reviewed_today: 0, goal: 10 }
const queue = (cards: ReviewCard[], over: Partial<ReviewQueue['meta']> = {}): { body: ReviewQueue } => ({
  body: { data: cards, meta: { counts, has_more: false, next_offset: null, accent: 'en-GB', show_vi: true, ...over } },
})

const accept = (events: ReviewEvent[]) =>
  events.map((e) => ({ client_event_id: e.client_event_id, user_word_id: e.user_word_id, ok: true, box: 2, due_on: '2026-12-10', state: 'LEARNING', leech: false, duplicate: false }))

const sentEvents = (init: RequestInit | undefined) => (JSON.parse(String(init?.body)) as { events: ReviewEvent[] }).events

const postedEvents = (server: ReturnType<typeof mockServer>): ReviewEvent[] =>
  server.calls.filter((c) => c.method === 'POST' && c.path === `${V}/reviews`).flatMap((c) => (c.body as { events: ReviewEvent[] }).events)

type Table = Parameters<typeof mockServer>[0]

function reviewServer(cards: ReviewCard[], extra: Table = {}) {
  return mockServer({
    ...me,
    'GET /api/v1/me/plan': planReply(makePlan('FREE')),
    ...settingsReply,
    [`GET ${V}/review/queue`]: queue(cards),
    [`POST ${V}/reviews`]: (_u, init) => ({ body: { data: accept(sentEvents(init)), meta: { counts } } }),
    ...extra,
  })
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1440)
  window.localStorage.clear()
})
afterEach(() => {
  resetViewport()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

const word = (n: string) => screen.findByRole('heading', { level: 2, name: `word${n}` }, wait)

describe('Daily review', () => {
  it('flips when the front of the card is tapped, and keeps the rating buttons as the way to rate', async () => {
    reviewServer([card('1')])
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await word('1')
    await user.click(screen.getByRole('group', { name: 'Card front' }))
    expect(screen.getByText('definition 1')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Card back' })).toBeInTheDocument()
    // Tapping the back does nothing more; rating needs a button (or a swipe, which only adds to the buttons).
    await user.click(screen.getByRole('group', { name: 'Card back' }))
    expect(screen.getByRole('group', { name: 'How well did you know it?' })).toBeInTheDocument()
  })

  it('shows the front, flips with the button, rates with a click and posts the event', async () => {
    const server = reviewServer([card('1'), card('2')])
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    expect(await screen.findByRole('heading', { level: 1, name: 'Daily review' }, wait)).toBeInTheDocument()
    await word('1')
    expect(screen.getByText('Card 1 of 2')).toBeInTheDocument()
    expect(screen.getByText('/wɜːd/')).toBeInTheDocument()
    // The answer is hidden until the learner asks for it.
    expect(screen.queryByText('definition 1')).toBeNull()
    expect(screen.queryByRole('group', { name: 'How well did you know it?' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Show answer' }))
    expect(screen.getByText('definition 1')).toBeInTheDocument()
    expect(screen.getByText('nghĩa 1')).toBeInTheDocument()
    expect(screen.getByText('Example sentence 1.')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Card back' })).toHaveFocus()
    // Next-due preview from the documented intervals (box 1): Again 1 day, Good 2 days, Easy 4 days.
    const good = screen.getByRole('button', { name: /Good/ })
    expect(within(good).getByText('in 2 days')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: /Again/ })).getByText('in 1 day')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: /Easy/ })).getByText('in 4 days')).toBeInTheDocument()

    await user.click(good)
    await word('2')
    expect(screen.getByText('Card 2 of 2')).toBeInTheDocument()
    expect(screen.getByText('Rated Good. Next review in 2 days.')).toBeInTheDocument()
    await waitFor(() => expect(postedEvents(server)).toHaveLength(1))
    const [event] = postedEvents(server)
    expect(event).toMatchObject({ user_word_id: '1', rating: 'GOOD' })
    expect(event.client_event_id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/)
    await waitFor(() => expect(window.localStorage.getItem(OUTBOX_KEY)).toBe('[]'))
    await waitFor(() => expect(server.count('GET', '/api/v1/me/plan')).toBeGreaterThan(1))
  })

  it('surfaces hearts_exhausted, drops the rejected event, and pauses further ratings', async () => {
    const server = reviewServer([card('1'), card('2')], {
      [`POST ${V}/reviews`]: (_url, init) => {
        const [event] = sentEvents(init)
        return {
          body: {
            data: [{ client_event_id: event.client_event_id, user_word_id: event.user_word_id, ok: false, error: { reason: 'hearts_exhausted', message: 'No hearts remain' } }],
            meta: { counts },
          },
        }
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await user.click(await screen.findByRole('button', { name: 'Show answer' }, wait))
    await user.click(screen.getByRole('button', { name: /Good/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You ran out of hearts today')
    expect(screen.getByRole('heading', { level: 2, name: 'word2' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show answer' }))
    expect(screen.getByRole('button', { name: /Good/ })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /Good/ }))
    expect(postedEvents(server)).toHaveLength(1)
    expect(window.localStorage.getItem(OUTBOX_KEY)).toBe('[]')
  })

  it('supports keyboard shortcuts (Space flips, 1-4 rate) and documents them', async () => {
    const server = reviewServer([card('1'), card('2')])
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await word('1')
    // A digit before the answer is shown does nothing.
    await user.keyboard('3')
    expect(screen.queryByRole('group', { name: 'How well did you know it?' })).toBeNull()
    await user.keyboard(' ')
    expect(screen.getByText('definition 1')).toBeInTheDocument()
    expect(screen.getByText('Answer shown.')).toBeInTheDocument()
    await user.keyboard('4')
    await word('2')
    await waitFor(() => expect(postedEvents(server).map((e) => e.rating)).toEqual(['EASY']))
    expect(screen.getByText(/Space: show the answer/)).toBeInTheDocument()
  })

  it('does not take Space from a focused button (no double toggle)', async () => {
    reviewServer([card('1')])
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    const show = await screen.findByRole('button', { name: 'Show answer' }, wait)
    show.focus()
    await user.keyboard(' ')
    expect(screen.getByText('definition 1')).toBeInTheDocument()
  })

  it('re-queues an Again card later in the session and only sends the first answer', async () => {
    const server = reviewServer([card('1'), card('2'), card('3'), card('4')])
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await word('1')
    await user.keyboard(' 1')
    const order: string[] = []
    for (let i = 0; i < 4; i++) {
      const name = `word${['2', '3', '4', '1'][i]}`
      const h = await screen.findByRole('heading', { level: 2, name }, wait)
      order.push(h.textContent ?? '')
      if (i === 3) expect(screen.getByText('Practice again')).toBeInTheDocument()
      await user.keyboard(' 3')
    }
    expect(order).toEqual(['word2', 'word3', 'word4', 'word1'])
    await screen.findByRole('heading', { level: 2, name: 'Session complete' })
    expect(postedEvents(server).map((e) => `${e.user_word_id}:${e.rating}`)).toEqual(['1:AGAIN', '2:GOOD', '3:GOOD', '4:GOOD'])
  })

  it('shows the summary with cards, accuracy and the server next-due date', async () => {
    reviewServer([card('1'), card('2')])
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await word('1')
    await user.keyboard(' 3')
    await word('2')
    await user.keyboard(' 2')
    const summary = await screen.findByRole('region', { name: 'Session complete' })
    const s = within(summary)
    expect(s.getByText('Cards reviewed').nextElementSibling).toHaveTextContent('2')
    expect(s.getByText('Accuracy').nextElementSibling).toHaveTextContent('50%')
    await waitFor(() => expect(s.getByText('Next review').nextElementSibling?.textContent).toMatch(/10/))
    expect(s.getByRole('link', { name: 'Go to My words' })).toHaveAttribute('href', '/dashboard/vocabulary/my-words')
    expect(s.getByRole('link', { name: 'See your progress' })).toBeInTheDocument()
    expect(summary.querySelector('h2')).toHaveFocus()
  })

  it('offers more cards after a batch and reads the queue again from offset 0', async () => {
    let round = 0
    const server = reviewServer([], {
      [`GET ${V}/review/queue`]: () => queue(round++ === 0 ? [card('1')] : [card('9')], { has_more: round === 1 }),
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await word('1')
    await user.keyboard(' 3')
    await user.click(await screen.findByRole('button', { name: 'Continue with more cards' }))
    await word('9')
    const queueCalls = server.calls.filter((c) => c.path.startsWith(`${V}/review/queue`))
    expect(queueCalls).toHaveLength(2)
    expect(queueCalls.every((c) => c.path.includes('offset=0'))).toBe(true)
  })

  it('replays unsent events with the same ids, and does not show their cards again', async () => {
    const stored: ReviewEvent = { client_event_id: '01JABCDEFGHJKMNPQRSTVWXYZ0', user_word_id: '1', rating: 'GOOD', client_reviewed_at: null }
    window.localStorage.setItem(OUTBOX_KEY, JSON.stringify([stored]))
    const order: string[] = []
    const server = reviewServer([], {
      [`POST ${V}/reviews`]: (_u, init) => {
        order.push('post')
        return { body: { data: accept(sentEvents(init)), meta: { counts } } }
      },
      [`GET ${V}/review/queue`]: () => {
        order.push('queue')
        return queue([card('1'), card('2')])
      },
    })
    renderApp('/dashboard/vocabulary/review')
    // Card 1 has an unsent answer: it is not shown again.
    await word('2')
    expect(screen.queryByRole('heading', { level: 2, name: 'word1' })).toBeNull()
    await waitFor(() => expect(postedEvents(server)).toEqual([stored]))
    await waitFor(() => expect(window.localStorage.getItem(OUTBOX_KEY)).toBe('[]'))
  })

  it('keeps answers in the outbox when saving fails, says so, and retries on demand', async () => {
    let fail = true
    const server = reviewServer([card('1')], {
      [`POST ${V}/reviews`]: (_u, init) =>
        fail ? { status: 500, body: { message: 'boom', code: 'server_error' } } : { body: { data: accept(sentEvents(init)), meta: { counts } } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await word('1')
    await user.keyboard(' 3')
    const summary = await screen.findByRole('region', { name: 'Session complete' })
    expect(await within(summary).findByText(/1 answers are waiting to be saved/, undefined, wait)).toBeInTheDocument()
    expect(JSON.parse(window.localStorage.getItem(OUTBOX_KEY) ?? '[]')).toHaveLength(1)
    const firstId = postedEvents(server)[0].client_event_id
    fail = false
    await user.click(await within(summary).findByRole('button', { name: 'Retry now' }))
    await waitFor(() => expect(window.localStorage.getItem(OUTBOX_KEY)).toBe('[]'))
    expect(postedEvents(server).at(-1)?.client_event_id).toBe(firstId)
  })

  it('shows empty states: nothing due (with a way to learn) and goal met', async () => {
    mockServer({ ...me, ...settingsReply, [`GET ${V}/review/queue`]: queue([], { counts: { ...counts, due: 0, new_available: 4 } }) })
    renderApp('/dashboard/vocabulary/review')
    expect(await screen.findByRole('heading', { name: 'Nothing to review right now' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Learn new words (4)' })).toHaveAttribute('href', '/dashboard/vocabulary/learn')
  })

  it('shows the goal-met empty state', async () => {
    mockServer({ ...me, ...settingsReply, [`GET ${V}/review/queue`]: queue([], { counts: { ...counts, due: 0, new_available: 0, new_today: 10 } }) })
    renderApp('/dashboard/vocabulary/review')
    expect(await screen.findByRole('heading', { name: 'Daily goal reached' }, wait)).toBeInTheDocument()
  })

  it('shows an error with retry when the queue cannot be loaded', async () => {
    mockServer({ ...me, ...settingsReply, [`GET ${V}/review/queue`]: { status: 500, body: { message: 'boom', code: 'server_error' } } })
    renderApp('/dashboard/vocabulary/review')
    expect(await screen.findByRole('button', { name: /try again/i }, wait)).toBeInTheDocument()
  })
})

describe('Learn new words', () => {
  it('uses the same player with only the new cards, scanning later pages when reviews come first', async () => {
    const server = mockServer({
      ...me,
      ...settingsReply,
      [`GET ${V}/review/queue`]: (url) =>
        url.searchParams.get('offset') === '0'
          ? queue([card('1')], { has_more: true, next_offset: 1 })
          : queue([card('5', { is_new: true, state: 'NEW', box: 0 })]),
    })
    renderApp('/dashboard/vocabulary/learn')
    expect(await screen.findByRole('heading', { level: 1, name: 'Learn new words' }, wait)).toBeInTheDocument()
    await word('5')
    expect(screen.getByText('New')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'word1' })).toBeNull()
    expect(server.calls.filter((c) => c.path.startsWith(`${V}/review/queue`)).map((c) => c.path.match(/offset=(\d+)/)?.[1])).toEqual(['0', '1'])
  })
})

describe('Typing recall', () => {
  it('asks for the term from the meaning, ignores case and spaces, suggests but does not apply a rating', async () => {
    const server = reviewServer([card('1', { term: 'climate change' })])
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await screen.findByRole('heading', { level: 2, name: 'climate change' }, wait)
    await user.click(screen.getByRole('button', { name: 'Type the answer' }))
    // The meaning is the prompt; the term is hidden.
    expect(screen.queryByRole('heading', { level: 2, name: 'climate change' })).toBeNull()
    expect(screen.getByText('definition 1')).toBeInTheDocument()
    const input = screen.getByLabelText('Your answer')
    expect(input).toHaveFocus()
    // Digits and Space typed in the field never trigger shortcuts.
    await user.type(input, '  Climate  CHANGE 3')
    expect(postedEvents(server)).toHaveLength(0)
    await user.clear(input)
    await user.type(input, '  Climate  CHANGE ')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByRole('heading', { level: 2, name: 'climate change' })).toBeInTheDocument()
    expect(screen.getAllByText('Correct.').length).toBeGreaterThan(0)
    expect(within(screen.getByRole('button', { name: /Good/ })).getByText('Suggested')).toBeInTheDocument()
    expect(postedEvents(server)).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: /Easy/ }))
    await waitFor(() => expect(postedEvents(server).map((e) => e.rating)).toEqual(['EASY']))
  })

  it('tells near misses apart with text, not colour', async () => {
    reviewServer([card('1', { term: 'curriculum' })])
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await screen.findByRole('heading', { level: 2, name: 'curriculum' }, wait)
    await user.click(screen.getByRole('button', { name: 'Type the answer' }))
    await user.type(screen.getByLabelText('Your answer'), 'curiculum')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getAllByText('Almost. Check the spelling: curriculum.').length).toBeGreaterThan(0)
    expect(within(screen.getByRole('button', { name: /Hard/ })).getByText('Suggested')).toBeInTheDocument()
  })

  it('lets the learner give up and shows the answer with Again suggested', async () => {
    reviewServer([card('1')])
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await word('1')
    await user.click(screen.getByRole('button', { name: 'Type the answer' }))
    await user.click(screen.getByRole('button', { name: 'Show the answer' }))
    expect(screen.getAllByText('Not quite. The word is word1.').length).toBeGreaterThan(0)
    expect(within(screen.getByRole('button', { name: /Again/ })).getByText('Suggested')).toBeInTheDocument()
  })
})

describe('Difficult (leech) cards', () => {
  it('shows the badge and lets the learner clear the flag', async () => {
    const server = reviewServer([card('1', { leech: true })], { [`PATCH ${V}/my-words/1`]: { body: { data: {} } } })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await word('1')
    expect(screen.getByText('Difficult')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Not difficult anymore' }))
    await waitFor(() => expect(screen.queryByText('Difficult')).toBeNull())
    expect(server.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ leech: false })
  })

  it('suspends the word and removes the card from the session without sending an answer', async () => {
    const server = reviewServer([card('1', { leech: true }), card('2')], { [`PATCH ${V}/my-words/1`]: { body: { data: {} } } })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await word('1')
    await user.click(screen.getByRole('button', { name: 'Suspend this word' }))
    await word('2')
    expect(screen.getByText('Card 1 of 1')).toBeInTheDocument()
    expect(server.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ suspended: true })
    expect(postedEvents(server)).toHaveLength(0)
  })
})

describe('Pronunciation', () => {
  function stubSpeech() {
    const spoken: { text: string; lang: string; rate: number }[] = []
    class U {
      lang = ''
      rate = 1
      voice: unknown = null
      onstart: (() => void) | null = null
      onend: (() => void) | null = null
      onerror: (() => void) | null = null
      text: string
      constructor(text: string) {
        this.text = text
      }
    }
    vi.stubGlobal('SpeechSynthesisUtterance', U)
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => [{ lang: 'en-GB', name: 'Daniel' }],
      speak: (u: U) => spoken.push({ text: u.text, lang: u.lang, rate: u.rate }),
      cancel: () => undefined,
      addEventListener: () => undefined,
    })
    return spoken
  }

  it('plays the term on click with the accent and speech rate settings, never on its own when sound is off', async () => {
    const spoken = stubSpeech()
    reviewServer([card('1')], { [`GET ${V}/settings`]: { body: { data: { ...settings, sound: false, speech_rate: 0.75 } } } })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await word('1')
    expect(spoken).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Play pronunciation of word1' }))
    expect(spoken).toEqual([{ text: 'word1', lang: 'en-GB', rate: 0.75 }])
  })

  it('autoplays the next card only when sound is on and the learner has interacted', async () => {
    const spoken = stubSpeech()
    reviewServer([card('1'), card('2')], { [`GET ${V}/settings`]: { body: { data: { ...settings, sound: true } } } })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await word('1')
    expect(spoken).toHaveLength(0) // no gesture yet
    await user.keyboard(' 3')
    await word('2')
    await waitFor(() => expect(spoken.map((s) => s.text)).toEqual(['word2']))
  })

  it('explains when the browser cannot speak and keeps the card usable', async () => {
    reviewServer([card('1')])
    renderApp('/dashboard/vocabulary/review')
    await word('1')
    expect(screen.queryByRole('button', { name: /Play pronunciation/ })).toBeNull()
    expect(screen.getByText('Pronunciation is not available in this browser.')).toBeInTheDocument()
  })
})

describe('Languages and settings', () => {
  it('hides the Vietnamese lines when show_vi is off', async () => {
    mockServer({ ...me, ...settingsReply, [`GET ${V}/review/queue`]: queue([card('1')], { show_vi: false }) })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/review')
    await word('1')
    await user.click(screen.getByRole('button', { name: 'Show answer' }))
    expect(screen.getByText('definition 1')).toBeInTheDocument()
    expect(screen.queryByText('nghĩa 1')).toBeNull()
    expect(screen.queryByText('Ví dụ 1.')).toBeNull()
  })

  it('renders in Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    reviewServer([card('1')])
    renderApp('/dashboard/vocabulary/review')
    expect(await screen.findByRole('heading', { level: 1, name: 'Ôn tập hằng ngày' }, wait)).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Hiện đáp án' })).toBeInTheDocument()
    expect(screen.getByText('Thẻ 1 / 1')).toBeInTheDocument()
  })
})
