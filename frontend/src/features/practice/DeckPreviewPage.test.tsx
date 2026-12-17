import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DeckStep, VocabDeckDetail, VocabSettings, WordItem } from '../../api'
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

  const step = (kind: 'SESSION' | 'QUIZ', number: number, from: number, to: number, state: 'done' | 'open' | 'locked'): DeckStep => ({
    kind, number, from, to, questions: Math.min(20, to - from + 1), completed: state === 'done', unlocked: state !== 'locked', best_correct: state === 'done' ? 9 : null, best_total: state === 'done' ? 10 : null,
  })

  it('lists the sessions and quizzes of a stage and leads to the next one', async () => {
    const steps = [step('SESSION', 1, 1, 10, 'done'), step('SESSION', 2, 11, 20, 'open'), step('QUIZ', 1, 1, 20, 'locked'), step('SESSION', 3, 21, 30, 'locked'), step('QUIZ', 2, 21, 30, 'locked')]
    mockServer(server({ ...deck(30), ielts_level: 'ADVANCED', steps, progress: { steps_done: 1, steps_total: 5, percent: 20, status: 'IN_PROGRESS' } }))
    renderApp('/dashboard/practice/vocabulary/decks/D1')
    expect(await screen.findByText('30 words', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Advanced')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '20%, in progress' })).toBeInTheDocument()
    expect(document.querySelector('.dp-head__cover')).toBeNull()
    expect(screen.getByRole('link', { name: 'IELTS vocabulary journey' })).toHaveAttribute('href', '/dashboard/practice/vocabulary/ielts?level=advanced')
    expect(screen.getByRole('link', { name: 'Continue: Session 2' })).toHaveAttribute('href', '/practice/flashcards?deck=D1&session=2')
    expect(screen.queryByRole('link', { name: 'Practice' })?.getAttribute('href')).not.toBe('/practice/flashcards?deck=D1')
    const rows = within(screen.getByRole('region', { name: 'Practice sessions' })).getAllByRole('listitem')
    expect(rows).toHaveLength(5)
    expect(within(rows[0]).getByRole('link', { name: '9/10 correct. Practise again: Session 1' })).toHaveAttribute('href', '/practice/flashcards?deck=D1&session=1')
    expect(within(rows[1]).getByRole('link', { name: 'Start: Session 2' })).toBeInTheDocument()
    expect(within(rows[2]).queryByRole('link')).toBeNull()
    expect(within(rows[2]).getByText('20 questions from sessions 1 to 2')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Opens after session 2')).toBeInTheDocument()
    expect(within(rows[4]).getByText('10 questions from session 3')).toBeInTheDocument()
  })

  it('offers to repeat a finished stage', async () => {
    mockServer(server({ ...deck(10), steps: [step('SESSION', 1, 1, 10, 'done')], progress: { steps_done: 1, steps_total: 1, percent: 100, status: 'COMPLETED' } }))
    renderApp('/dashboard/practice/vocabulary/decks/D1')
    expect(await screen.findByRole('link', { name: 'Practise again: Session 1' }, wait)).toHaveAttribute('href', '/practice/flashcards?deck=D1&session=1')
  })

  it('keeps whole-deck practice for a personal deck and leads back to the My decks tab', async () => {
    mockServer(server({ ...deck(3), kind: 'PERSONAL' }))
    renderApp('/dashboard/practice/vocabulary/decks/D1')
    const head = await screen.findByRole('region', { name: 'Education' }, wait)
    expect(within(head).getByRole('link', { name: 'Practice' })).toHaveAttribute('href', '/practice/flashcards?deck=D1')
    expect(screen.queryByRole('region', { name: 'Practice sessions' })).toBeNull()
    expect(document.querySelector('.rm-picture')).toBeNull()
    expect(head.querySelector('.dp-head__cover')).not.toBeNull()
    expect(document.querySelector('.vr-back')).toHaveAttribute('href', '/dashboard/practice/vocabulary?tab=decks')
  })
})
