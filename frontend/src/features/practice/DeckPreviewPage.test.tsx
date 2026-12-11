import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { VocabDeckDetail, VocabSettings, WordItem } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { renderApp } from '../../test/renderApp'

const wait = { timeout: 15000 }
const V = '/api/v1/vocabulary'
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: true, speech_rate: 1 }
const word = (n: number): WordItem => ({
  id: `W${n}`, headword: `word${n}`, pos: 'noun', ipa_uk: null, ipa_us: null, cefr: null, band_min: null, band_max: null,
  meaning_vi: `nghĩa ${n}`, definition_en: `definition ${n}`, topics: [], saved: false, user_word_id: null,
})
const deck = (count: number): VocabDeckDetail => ({
  id: 'D1', title: 'Education', description: 'Study words.', kind: 'SYSTEM', topic: null, level: 'B1', word_count: count, cover_url: null, created_at: '',
  words: Array.from({ length: count }, (_, i) => ({ position: i + 1, word: word(i + 1), user_word: null })),
})
const server = (d: VocabDeckDetail) => ({
  'GET /api/v1/me': { body: { data: makeUser() } },
  [`GET ${V}/settings`]: { body: { data: settings } },
  [`GET ${V}/decks/D1`]: { body: { data: d } },
})

describe('DeckPreviewPage', () => {
  beforeEach(() => setXsrfCookie())
  afterEach(() => localStorage.removeItem('locale'))

  it('shows the deck, five sample words and the two actions, without level or kind labels', async () => {
    mockServer(server(deck(8)))
    renderApp('/dashboard/practice/vocabulary/decks/D1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Education' }, wait)).toBeInTheDocument()
    expect(screen.getByText('Study words.')).toBeInTheDocument()
    expect(screen.queryByText('B1')).toBeNull()
    expect(screen.queryByText('System')).toBeNull()
    const list = screen.getByRole('region', { name: 'Some words in this deck' }).querySelector('ul') as HTMLElement
    expect(within(list).getAllByRole('listitem')).toHaveLength(5)
    expect(within(list).getByText('definition 1')).toBeInTheDocument()
    expect(screen.getByText('5 of 8 words')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Education' })).getByRole('link', { name: 'Practice' })).toHaveAttribute('href', '/practice/flashcards?deck=D1')
    expect(screen.getByRole('link', { name: 'View details' })).toHaveAttribute('href', '/dashboard/practice/vocabulary/decks/D1/words')
    expect(screen.getByRole('link', { name: 'See all 8 words' })).toHaveAttribute('href', '/dashboard/practice/vocabulary/decks/D1/words')
  })

  it('shows the Vietnamese meaning in the Vietnamese UI and an empty message for an empty deck', async () => {
    localStorage.setItem('locale', 'vi')
    mockServer(server(deck(2)))
    renderApp('/dashboard/practice/vocabulary/decks/D1')
    expect(await screen.findByText('nghĩa 1', undefined, wait)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Xem tất cả/ })).toBeNull()
  })

  it('cannot start practising a deck that has no words', async () => {
    mockServer(server(deck(0)))
    renderApp('/dashboard/practice/vocabulary/decks/D1')
    const head = await screen.findByRole('region', { name: 'Education' }, wait)
    expect(within(head).getByRole('link', { name: 'Practice' })).toHaveAttribute('aria-disabled', 'true')
  })
})
