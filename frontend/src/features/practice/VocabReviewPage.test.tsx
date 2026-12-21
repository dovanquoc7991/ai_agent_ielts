import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { UserWord, VocabDeck, VocabSettings, WordItem } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { listOf, polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'

const wait = { timeout: 15000 }
const V = '/api/v1/vocabulary'
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: true, speech_rate: 1 }

const bankWord: WordItem = {
  id: 'W1', headword: 'mitigate', pos: 'verb', ipa_uk: '/ˈmɪtɪɡeɪt/', ipa_us: null, cefr: 'C1', band_min: 7, band_max: 8,
  meaning_vi: 'giảm nhẹ', definition_en: 'to make something less harmful', topics: [], saved: true, user_word_id: 'U1',
}
const userWord = (over: Partial<UserWord>): UserWord => ({
  id: 'U1', kind: 'bank', term: 'mitigate', pos: 'verb', meaning: 'giảm nhẹ', example: null, note: null, source: 'BANK',
  state: 'NEW', due_on: null, leech: false, suspended: false, word_available: true, word: bankWord,
  created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', ...over,
})
const deck: VocabDeck = { id: 'D1', title: 'Environment core', description: null, kind: 'SYSTEM', topic: null, level: 'B2', word_count: 12, cover_url: null, created_at: '' }

const server = (sorts: string[] = []) => ({
  ...me,
  [`GET ${V}/settings`]: { body: { data: settings } },
  [`GET ${V}/decks`]: { body: listOf([deck]) },
  [`GET ${V}/my-words`]: (url: URL) => {
    sorts.push(url.searchParams.get('sort') ?? '')
    return {
      body: {
        ...listOf([userWord({}), userWord({ id: 'U2', kind: 'custom', term: 'break even', pos: null, meaning: 'hòa vốn', word: null })]),
        counts: { NEW: 2, LEARNING: 0, REVIEWING: 0, MASTERED: 0, total: 2, leech: 0, suspended: 0, due: 2 },
      },
    }
  },
})

const manyDecks = (n: number): VocabDeck[] =>
  Array.from({ length: n }, (_, i) => ({ ...deck, id: `D${i + 1}`, title: `Deck ${i + 1}`, cover_url: i === 0 ? 'https://x.test/c.png?v=1' : null }))

const deckServer = (decks: VocabDeck[], queries: URLSearchParams[] = []) => ({
  ...server(),
  [`GET ${V}/decks`]: (url: URL) => {
    queries.push(url.searchParams)
    const q = (url.searchParams.get('q') ?? '').toLowerCase()
    const rows = decks.filter((d) => d.title.toLowerCase().includes(q))
    const perPage = Number(url.searchParams.get('per_page'))
    const page = Number(url.searchParams.get('page'))
    return {
      body: listOf(rows.slice((page - 1) * perPage, page * perPage), { current_page: page, per_page: perPage, total: rows.length, last_page: Math.max(1, Math.ceil(rows.length / perPage)) }),
    }
  },
})

const tile = (over: Record<string, unknown>) => ({ slug: 'ielts', name: 'IELTS', name_vi: 'IELTS', lead: 'Topic by topic', lead_vi: 'Từng chủ đề', art: 'ielts', packs_count: 3, topics_count: 12, coming_soon: false, progress: { steps_done: 2, steps_total: 7, percent: 28 }, ...over })

describe('VocabReviewPage groups', () => {
  it('lists the types from the server: active ones link to their packs, coming soon ones are not links', async () => {
    mockServer({ ...server(), [`GET ${V}/groups`]: { body: { data: [tile({}), tile({ slug: 'toeic', name: 'TOEIC', name_vi: 'TOEIC Việt', art: 'toeic', coming_soon: true, packs_count: 0, topics_count: 0, progress: { steps_done: 0, steps_total: 0, percent: 0 } }), tile({ slug: 'new-type', name: 'Brand new', art: 'unknown-key', packs_count: 5, topics_count: 40 })] } } })
    renderApp('/dashboard/practice/vocabulary')
    const region = await screen.findByRole('region', { name: 'Vocabulary groups' }, wait)
    expect(await within(region).findByText('12 topics, 28% learned')).toBeInTheDocument()
    const links = within(region).getAllByRole('link')
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/dashboard/practice/vocabulary/ielts', '/dashboard/practice/vocabulary/new-type'])
    expect(within(region).getByText('TOEIC')).toBeInTheDocument()
    expect(within(region).getByText('Coming soon')).toBeInTheDocument()
    expect(within(region).queryByRole('link', { name: /TOEIC/ })).toBeNull()
  })

  it('shows names in Vietnamese', async () => {
    localStorage.setItem('locale', 'vi')
    mockServer({ ...server(), [`GET ${V}/groups`]: { body: { data: [tile({ name_vi: 'IELTS Việt' })] } } })
    renderApp('/dashboard/practice/vocabulary')
    expect(await screen.findByText('IELTS Việt', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('12 chủ đề, đã học 28%')).toBeInTheDocument()
    localStorage.clear()
  })

  it('says so when there is no type, and offers a retry when the request fails', async () => {
    mockServer({ ...server(), [`GET ${V}/groups`]: { body: { data: [] } } })
    renderApp('/dashboard/practice/vocabulary')
    expect(await screen.findByText('Ready-made vocabulary is not available yet.', undefined, wait)).toBeInTheDocument()
  })

  it('keeps the rest of the hub working when the groups fail', async () => {
    mockServer({ ...server(), [`GET ${V}/groups`]: { status: 500, body: { message: 'boom', code: 'server_error' } } })
    renderApp('/dashboard/practice/vocabulary')
    const region = await screen.findByRole('region', { name: 'Vocabulary groups' }, wait)
    expect(await within(region).findByRole('button', { name: 'Try again' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'My words' })).toBeInTheDocument()
  })
})

describe('VocabReviewPage My decks tab', () => {
  beforeEach(() => {
    setXsrfCookie()
    polyfillDialog()
  })

  it('keeps the tab in the address and asks only for the own decks, six at a time', async () => {
    const queries: URLSearchParams[] = []
    mockServer(deckServer(manyDecks(8), queries))
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/practice/vocabulary')
    expect(await screen.findByRole('tab', { name: 'My words' }, wait)).toHaveAttribute('aria-selected', 'true')
    expect(queries).toHaveLength(0)
    await user.click(screen.getByRole('tab', { name: 'My decks' }))
    const list = await screen.findByRole('list', { name: 'My decks' }, wait)
    expect(router.state.location.search).toBe('?tab=decks')
    expect(within(list).getAllByRole('listitem')).toHaveLength(6)
    expect(Object.fromEntries(queries[0])).toMatchObject({ scope: 'mine', sort: 'newest', per_page: '6' })
    expect(screen.getByText('Decks: 8')).toBeInTheDocument()
    expect(screen.getByText('Showing 6 of 8')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View all decks' })).toHaveAttribute('href', '/dashboard/practice/vocabulary/decks')
    const first = within(list).getByRole('link', { name: /Deck 1/ })
    expect(first).toHaveAttribute('href', '/dashboard/practice/vocabulary/decks/D1')
    expect(first.querySelector('img')).toHaveAttribute('crossorigin', 'use-credentials')
    fireEvent.error(first.querySelector('img') as HTMLImageElement)
    expect(first.querySelector('.pdc img.site-logo')).not.toBeNull()
  })

  it('sorts from the drop-down, also by keyboard', async () => {
    const queries: URLSearchParams[] = []
    mockServer(deckServer(manyDecks(2), queries))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary?tab=decks')
    const trigger = await screen.findByRole('button', { name: 'Sort decks: Newest' }, wait)
    trigger.focus()
    await user.keyboard('{ArrowDown}')
    expect(await screen.findByRole('menuitemradio', { name: 'Newest' })).toHaveFocus()
    await user.keyboard('{Escape}')
    await user.click(trigger)
    await user.click(await screen.findByRole('menuitemradio', { name: 'A to Z' }))
    await waitFor(() => expect(queries.some((q) => q.get('sort') === 'alpha')).toBe(true))
  })

  it('edits, copies and deletes a deck from its row; delete asks first', async () => {
    const calls: string[] = []
    mockServer({
      ...deckServer([{ ...deck, id: 'P1', title: 'Mine one', kind: 'PERSONAL' }]),
      [`POST ${V}/decks/P1/clone`]: (_url: URL, init?: { body?: unknown }) => {
        calls.push(`clone ${String(init?.body ?? '')}`)
        return { status: 201, body: { data: { ...deck, id: 'N1', kind: 'PERSONAL' } } }
      },
      [`DELETE ${V}/decks/P1`]: () => {
        calls.push('delete')
        return { status: 204 }
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary?tab=decks')
    await user.click(await screen.findByRole('button', { name: 'Actions for Mine one' }, wait))
    expect(await screen.findByRole('menuitem', { name: 'Edit deck' })).toBeInTheDocument()
    await user.click(await screen.findByRole('menuitem', { name: 'Clone' }))
    await waitFor(() => expect(calls[0]).toContain('Mine one (copy)'), wait)
    await user.click(screen.getByRole('button', { name: 'Actions for Mine one' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete deck' }))
    expect(calls).not.toContain('delete')
    await user.click(await screen.findByRole('button', { name: 'Delete deck' }))
    await waitFor(() => expect(calls).toContain('delete'), wait)
  })

  it('shows a text-only empty state, and Create deck opens the form', async () => {
    mockServer(deckServer([]))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary?tab=decks')
    const title = await screen.findByText('You have no decks yet', undefined, wait)
    expect(title.closest('.empty')?.querySelector('.empty__icon')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Create deck' }))
    expect(await screen.findByRole('dialog', { name: 'New deck' }, wait)).toBeInTheDocument()
  })
})

describe('MyDecksPage', () => {
  it('lists the decks as a grid, 12 at a time', async () => {
    const queries: URLSearchParams[] = []
    mockServer(deckServer(manyDecks(15), queries))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary/decks')
    const list = await screen.findByRole('list', { name: 'My decks' }, wait)
    expect(within(list).getAllByRole('link')).toHaveLength(12)
    expect(queries[0].get('scope')).toBe('mine')
    expect(queries[0].has('q')).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Show more' }))
    await waitFor(() => expect(within(list).getAllByRole('link')).toHaveLength(15), wait)
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('searches by name and says when nothing matches', async () => {
    const queries: URLSearchParams[] = []
    mockServer(deckServer([{ ...deck, id: 'A', title: 'Travel' }, { ...deck, id: 'B', title: 'Health' }], queries))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary/decks')
    const box = await screen.findByRole('searchbox', { name: 'Search decks by name' }, wait)
    await user.type(box, 'trav')
    await waitFor(() => expect(screen.queryByRole('link', { name: /Health/ })).toBeNull(), wait)
    expect(screen.getByRole('link', { name: /Travel/ })).toBeInTheDocument()
    expect(queries[queries.length - 1].get('q')).toBe('trav')
    await user.type(box, 'zzz')
    expect(await screen.findByText('No deck name contains "travzzz".', undefined, wait)).toBeInTheDocument()
  })
})

describe('VocabReviewPage', () => {
  afterEach(() => localStorage.removeItem('locale'))

  it('shows no picture in the empty words card', async () => {
    mockServer({ ...server(), [`GET ${V}/my-words`]: { body: { ...listOf([]), counts: { NEW: 0, LEARNING: 0, REVIEWING: 0, MASTERED: 0, total: 0, leech: 0, suspended: 0 } } } })
    renderApp('/dashboard/practice/vocabulary')
    const title = await screen.findByText('No saved words yet', undefined, wait)
    expect(title.closest('.empty')?.querySelector('.empty__icon')).toBeNull()
  })

  it('shows the words with a speaker button and sends the sort to the API', async () => {
    const sorts: string[] = []
    mockServer(server(sorts))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary')
    expect(await screen.findByRole('heading', { level: 1, name: 'Vocabulary review' }, wait)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Practice' }).map((l) => l.getAttribute('href'))).toContain('/dashboard/practice')
    expect(screen.getByRole('link', { name: 'Start reviewing' })).toHaveAttribute('href', '/practice/flashcards?source=review')
    expect(screen.getByText('Revisit the words you have learned and keep them fresh.')).toBeInTheDocument()
    expect(within(screen.getByRole('tabpanel', { name: 'My words' })).getByRole('link', { name: 'Practice' })).toHaveAttribute('href', '/practice/flashcards?source=mine')
    expect(await screen.findByText('mitigate', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play pronunciation of mitigate' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sort words: Recently learned' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'A to Z' }))
    await screen.findByRole('button', { name: 'Sort words: A to Z' })
    expect(sorts).toContain('alpha')
    expect(sorts[0]).toBe('recent')
  })

  it('shows only the English definition for bank words in English, the Vietnamese meaning in Vietnamese', async () => {
    mockServer(server())
    renderApp('/dashboard/practice/vocabulary')
    expect(await screen.findByText('to make something less harmful', undefined, wait)).toBeInTheDocument()
    expect(screen.queryByText('giảm nhẹ')).toBeNull()
    expect(screen.getByText('hòa vốn')).toBeInTheDocument()
  })

  it('renders in Vietnamese with the Vietnamese meaning', async () => {
    localStorage.setItem('locale', 'vi')
    mockServer(server())
    renderApp('/dashboard/practice/vocabulary')
    expect(await screen.findByRole('heading', { level: 1, name: 'Ôn tập từ vựng' }, wait)).toBeInTheDocument()
    expect(await screen.findByText('giảm nhẹ', undefined, wait)).toBeInTheDocument()
    expect(screen.queryByText('to make something less harmful')).toBeNull()
    expect(within(screen.getByRole('tabpanel', { name: 'Từ của tôi' })).getAllByRole('listitem')).toHaveLength(2)
  })

  it('disables the banner start button when no word needs review', async () => {
    mockServer({ ...server(), [`GET ${V}/my-words`]: { body: { ...listOf([userWord({})]), counts: { NEW: 1, LEARNING: 0, REVIEWING: 0, MASTERED: 0, total: 1, leech: 0, suspended: 0, due: 0 } } } })
    renderApp('/dashboard/practice/vocabulary')
    expect(await screen.findByText('No words need review right now.', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start reviewing' })).toHaveAttribute('aria-disabled', 'true')
  })
})
