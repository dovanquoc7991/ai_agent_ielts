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

describe('VocabReviewPage word decks', () => {
  beforeEach(() => {
    setXsrfCookie()
    polyfillDialog()
  })
  afterEach(() => localStorage.removeItem('locale'))

  const deckServer = (decks: VocabDeck[], queries: string[] = []) => ({
    ...server(),
    [`GET ${V}/decks`]: (url: URL) => {
      queries.push(url.search)
      const rows = url.searchParams.get('scope') === 'mine' ? decks.filter((d) => d.kind === 'PERSONAL') : decks
      const perPage = Number(url.searchParams.get('per_page') ?? 50)
      const page = Number(url.searchParams.get('page') ?? 1)
      return {
        body: listOf(rows.slice((page - 1) * perPage, page * perPage), { current_page: page, per_page: perPage, total: rows.length, last_page: Math.max(1, Math.ceil(rows.length / perPage)) }),
      }
    },
  })
  const chooseFilter = async (user: ReturnType<typeof userEvent.setup>, region: HTMLElement, item: string) => {
    await user.click(within(region).getByRole('button', { name: / · / }))
    await user.click(await screen.findByRole('menuitemradio', { name: item }))
  }

  it('shows the cover image or a default illustration, and sends 10 per page, newest-first explicitly', async () => {
    const queries: string[] = []
    mockServer(deckServer(manyDecks(2), queries))
    renderApp('/dashboard/practice/vocabulary')
    const region = await screen.findByRole('region', { name: 'Word decks' }, wait)
    const withCover = (await within(region).findByRole('link', { name: /Deck 1/ }, wait)) as HTMLElement
    const img = withCover.querySelector('img')
    expect(img).toHaveAttribute('src', 'https://x.test/c.png?v=1')
    expect(img).toHaveAttribute('crossorigin', 'use-credentials')
    const plain = within(region).getByRole('link', { name: /Deck 2/ })
    expect(plain.querySelector('img:not(.site-logo)')).toBeNull()
    expect(plain.querySelector('.pdc img.site-logo')).not.toBeNull()
    expect(queries[0]).toContain('sort=newest')
    expect(queries[0]).toContain('scope=all')
    expect(queries[0]).toContain('per_page=10')
    expect(queries[0]).toContain('page=1')
  })

  it('falls back to the logo when the cover image fails to load', async () => {
    mockServer(deckServer(manyDecks(1)))
    renderApp('/dashboard/practice/vocabulary')
    const region = await screen.findByRole('region', { name: 'Word decks' }, wait)
    const link = (await within(region).findByRole('link', { name: /Deck 1/ }, wait)) as HTMLElement
    fireEvent.error(link.querySelector('img') as HTMLImageElement)
    expect(link.querySelector('img:not(.site-logo)')).toBeNull()
    expect(link.querySelector('.pdc img.site-logo')).not.toBeNull()
  })

  it('offers Clone on every deck and Delete only on custom decks; clone posts a copy title, delete asks first', async () => {
    const calls: string[] = []
    const decks: VocabDeck[] = [{ ...deck, id: 'S1', title: 'System deck' }, { ...deck, id: 'P1', title: 'Mine one', kind: 'PERSONAL' }]
    mockServer({
      ...deckServer(decks),
      [`POST ${V}/decks/S1/clone`]: (_url: URL, init?: { body?: unknown }) => {
        calls.push(`clone ${String(init?.body ?? '')}`)
        return { status: 201, body: { data: { ...deck, id: 'N1', kind: 'PERSONAL' } } }
      },
      [`DELETE ${V}/decks/P1`]: () => {
        calls.push('delete')
        return { status: 204 }
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary')
    const region = await screen.findByRole('region', { name: 'Word decks' }, wait)
    await user.click(await within(region).findByRole('button', { name: 'Actions for System deck' }, wait))
    expect(screen.queryByRole('menuitem', { name: 'Delete deck' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Edit deck' })).toBeNull()
    await user.click(await screen.findByRole('menuitem', { name: 'Clone' }))
    await waitFor(() => expect(calls.some((c) => c.startsWith('clone'))).toBe(true), wait)
    expect(calls[0]).toContain('System deck (copy)')

    await user.click(within(region).getByRole('button', { name: 'Actions for Mine one' }))
    expect(await screen.findByRole('menuitem', { name: 'Edit deck' })).toBeInTheDocument()
    await user.click(await screen.findByRole('menuitem', { name: 'Delete deck' }))
    expect(calls).not.toContain('delete')
    await user.click(await screen.findByRole('button', { name: 'Delete deck' }))
    await waitFor(() => expect(calls).toContain('delete'), wait)
  })

  it('sends scope and sort from the filter dropdown', async () => {
    const queries: string[] = []
    mockServer(deckServer([...manyDecks(2), { ...deck, id: 'P1', title: 'Mine one', kind: 'PERSONAL' }], queries))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary')
    const region = await screen.findByRole('region', { name: 'Word decks' }, wait)
    expect(await within(region).findByRole('button', { name: 'All decks · Newest' }, wait)).toBeInTheDocument()
    await chooseFilter(user, region, 'My decks')
    await waitFor(() => expect(queries.some((q) => q.includes('scope=mine'))).toBe(true))
    expect(await within(region).findByRole('link', { name: /Mine one/ }, wait)).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'My decks · Newest' })).toBeInTheDocument()
    await chooseFilter(user, region, 'A to Z')
    await waitFor(() => expect(queries.some((q) => q.includes('sort=alpha'))).toBe(true))
    await chooseFilter(user, region, 'Word count')
    await waitFor(() => expect(queries.some((q) => q.includes('sort=words'))).toBe(true))
    await chooseFilter(user, region, 'Newest')
    await waitFor(() => expect(queries[queries.length - 1]).toContain('sort=newest'))
    expect(queries[queries.length - 1]).toContain('scope=mine')
  })

  it('opens the filter menu from the keyboard', async () => {
    mockServer(deckServer(manyDecks(2)))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary')
    const region = await screen.findByRole('region', { name: 'Word decks' }, wait)
    const trigger = await within(region).findByRole('button', { name: / · / }, wait)
    trigger.focus()
    await user.keyboard('{ArrowDown}')
    expect(await screen.findByRole('menuitemradio', { name: 'All decks' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger).toHaveFocus()
  })

  it('shows 10 decks, adds 10 more per Show more request, and collapses with Show less', async () => {
    const queries: string[] = []
    mockServer(deckServer(manyDecks(25), queries))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary')
    const region = await screen.findByRole('region', { name: 'Word decks' }, wait)
    await waitFor(() => expect(within(region).getAllByRole('link')).toHaveLength(10), wait)
    expect(within(region).queryByRole('button', { name: 'Show less' })).toBeNull()
    await user.click(within(region).getByRole('button', { name: 'Show more' }))
    await waitFor(() => expect(within(region).getAllByRole('link')).toHaveLength(20), wait)
    expect(queries.some((q) => q.includes('page=2'))).toBe(true)
    await user.click(within(region).getByRole('button', { name: 'Show more' }))
    await waitFor(() => expect(within(region).getAllByRole('link')).toHaveLength(25), wait)
    expect(within(region).queryByRole('button', { name: 'Show more' })).toBeNull()
    await user.click(within(region).getByRole('button', { name: 'Show less' }))
    expect(within(region).getAllByRole('link')).toHaveLength(10)
    expect(within(region).queryByRole('button', { name: 'Show less' })).toBeNull()
  })

  it('does not offer Show more or Show less for 10 decks or fewer', async () => {
    mockServer(deckServer(manyDecks(10)))
    renderApp('/dashboard/practice/vocabulary')
    const region = await screen.findByRole('region', { name: 'Word decks' }, wait)
    await waitFor(() => expect(within(region).getAllByRole('link')).toHaveLength(10), wait)
    expect(within(region).queryByRole('button', { name: /Show/ })).toBeNull()
  })

  it('shows a text-only empty state and a Create deck call to action for My decks', async () => {
    mockServer(deckServer(manyDecks(2)))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary')
    const region = await screen.findByRole('region', { name: 'Word decks' }, wait)
    await chooseFilter(user, region, 'My decks')
    const title = await within(region).findByText('You have no decks yet', undefined, wait)
    expect(title.closest('.empty')?.querySelector('.empty__icon')).toBeNull()
    expect(within(region).getAllByRole('button', { name: 'Create deck' })).toHaveLength(2)
    await user.click(within(region).getAllByRole('button', { name: 'Create deck' })[1])
    expect(await screen.findByRole('dialog', { name: 'New deck' }, wait)).toBeInTheDocument()
  })

  it('shows no picture in the empty words card', async () => {
    mockServer({ ...server(), [`GET ${V}/my-words`]: { body: { ...listOf([]), counts: { NEW: 0, LEARNING: 0, REVIEWING: 0, MASTERED: 0, total: 0, leech: 0, suspended: 0 } } } })
    renderApp('/dashboard/practice/vocabulary')
    const title = await screen.findByText('No saved words yet', undefined, wait)
    expect(title.closest('.empty')?.querySelector('.empty__icon')).toBeNull()
  })
})

describe('VocabReviewPage', () => {
  afterEach(() => localStorage.removeItem('locale'))

  it('shows the words with a speaker button, the decks, and sends the sort to the API', async () => {
    const sorts: string[] = []
    mockServer(server(sorts))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary')
    expect(await screen.findByRole('heading', { level: 1, name: 'Vocabulary review' }, wait)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Practice' }).map((l) => l.getAttribute('href'))).toContain('/dashboard/practice')
    expect(screen.getByRole('link', { name: 'Start reviewing' })).toHaveAttribute('href', '/practice/flashcards?source=review')
    expect(screen.getByText('Revisit the words you have learned and keep them fresh.')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'My words' })).getByRole('link', { name: 'Practice' })).toHaveAttribute('href', '/practice/flashcards?source=mine')
    expect(await screen.findByText('mitigate', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play pronunciation of mitigate' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Environment core/ })).toHaveAttribute('href', '/dashboard/practice/vocabulary/decks/D1')

    await user.click(screen.getByRole('button', { name: 'A to Z' }))
    await screen.findByRole('button', { name: 'A to Z', pressed: true })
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
    expect(within(screen.getByRole('region', { name: 'Từ của tôi' })).getAllByRole('listitem')).toHaveLength(2)
  })

  it('disables the banner start button when no word needs review', async () => {
    mockServer({ ...server(), [`GET ${V}/my-words`]: { body: { ...listOf([userWord({})]), counts: { NEW: 1, LEARNING: 0, REVIEWING: 0, MASTERED: 0, total: 1, leech: 0, suspended: 0, due: 0 } } } })
    renderApp('/dashboard/practice/vocabulary')
    expect(await screen.findByText('No words need review right now.', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start reviewing' })).toHaveAttribute('aria-disabled', 'true')
  })
})
