import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { UserWord, VocabDeckDetail, VocabSettings, WordItem } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { listOf, polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'

const wait = { timeout: 15000 }
const V = '/api/v1/vocabulary'
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: true, speech_rate: 1 }
const word = (id: string, headword: string, saved: boolean): WordItem => ({
  id, headword, pos: 'noun', ipa_uk: null, ipa_us: null, cefr: null, band_min: null, band_max: null,
  meaning_vi: `nghĩa ${headword}`, definition_en: `definition ${headword}`, topics: [], saved, user_word_id: saved ? `U-${id}` : null,
})
const custom: UserWord = {
  id: 'UC', kind: 'custom', term: 'break even', pos: null, meaning: 'hòa vốn', example: null, note: null, source: 'MANUAL', state: 'NEW',
  due_on: null, leech: false, suspended: false, word_available: true, word: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
}
const myWord = (id: string, term: string): UserWord => ({ ...custom, id, term })
const deck = (kind: 'SYSTEM' | 'PERSONAL'): VocabDeckDetail => ({
  id: 'D1', title: 'Education', description: null, kind, topic: null, level: null, word_count: 3, cover_url: null, created_at: '',
  words: [
    { position: 1, word: word('W1', 'curriculum', false), user_word: null },
    { position: 2, word: word('W2', 'tuition', true), user_word: null },
    { position: 3, word: null, user_word: custom },
  ],
})
const server = (d: VocabDeckDetail, calls: string[] = []) => ({
  'GET /api/v1/me': { body: { data: makeUser() } },
  [`GET ${V}/settings`]: { body: { data: settings } },
  [`GET ${V}/decks/D1`]: { body: { data: d } },
  [`GET ${V}/decks`]: { body: listOf([]) },
  [`GET ${V}/my-words`]: { body: { ...listOf([myWord('UM1', 'alpha'), myWord('UC', 'break even')]), counts: { NEW: 2, LEARNING: 0, REVIEWING: 0, MASTERED: 0, total: 2, leech: 0, suspended: 0 } } },
  [`PUT ${V}/decks/D1/words/UM1`]: () => {
    calls.push('add')
    return { status: 204 }
  },
  [`POST ${V}/my-words`]: () => {
    calls.push('save')
    return { status: 201, body: { data: { restored: false } } }
  },
  [`DELETE ${V}/decks/D1/words/W1`]: () => {
    calls.push('remove')
    return { status: 204 }
  },
})

describe('DeckWordsPage', () => {
  beforeEach(() => {
    setXsrfCookie()
    polyfillDialog()
  })
  afterEach(() => localStorage.removeItem('locale'))

  it('lists every word with save and add-to-deck buttons, and lets a custom deck add and remove words', async () => {
    const calls: string[] = []
    mockServer(server(deck('PERSONAL'), calls))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary/decks/D1/words')
    expect(await screen.findByRole('heading', { level: 1, name: 'Education' }, wait)).toBeInTheDocument()
    expect(screen.getByText('3 words · 2 saved')).toBeInTheDocument()
    const list = screen.getByRole('region', { name: 'Words in this deck' }).querySelector('ul') as HTMLElement
    expect(within(list).getAllByRole('listitem')).toHaveLength(3)
    expect(within(list).getByText('hòa vốn')).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Practice' })).toHaveAttribute('href', '/practice/flashcards?deck=D1')
    expect(screen.getByRole('button', { name: 'Add words' })).toBeInTheDocument()
    expect(within(list).getByRole('button', { name: /Add to deck: curriculum/ })).toBeInTheDocument()

    await user.click(within(list).getByRole('button', { name: 'Save: curriculum' }))
    await waitFor(() => expect(calls).toContain('save'), wait)
    expect(within(list).getByRole('button', { name: 'Saved: tuition' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(list).getByRole('button', { name: 'Remove from deck: curriculum' }))
    await waitFor(() => expect(calls).toContain('remove'), wait)
  })

  it('adds words from a dedicated dialog that locks the words already in the deck, and offers deck editing', async () => {
    const calls: string[] = []
    mockServer(server(deck('PERSONAL'), calls))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary/decks/D1/words')
    await user.click(await screen.findByRole('button', { name: 'Add words' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Add words to "Education"' }, wait)
    expect(within(dialog).getByRole('button', { name: 'Add 0 words' })).toBeDisabled()
    expect(await within(dialog).findByRole('checkbox', { name: /break even/ }, wait)).toBeDisabled()
    expect(within(dialog).getByText('Already in this deck')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('checkbox', { name: /alpha/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Add 1 words' }))
    await waitFor(() => expect(calls).toContain('add'), wait)
    expect(screen.getByRole('button', { name: 'Edit deck' })).toBeInTheDocument()
  })

  it('shows no add or remove controls for a system deck', async () => {
    mockServer(server(deck('SYSTEM')))
    renderApp('/dashboard/practice/vocabulary/decks/D1/words')
    expect(await screen.findByRole('heading', { level: 1, name: 'Education' }, wait)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add words' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Remove from deck/ })).toBeNull()
    expect(screen.getAllByRole('button', { name: /Add to deck/ }).length).toBeGreaterThan(0)
  })
})
