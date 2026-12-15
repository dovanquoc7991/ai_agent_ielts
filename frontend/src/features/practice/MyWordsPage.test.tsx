import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserWord, VocabSettings } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { listOf, polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'

const wait = { timeout: 15000 }
const V = '/api/v1/vocabulary'
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: true, speech_rate: 1 }
const own = (id: string, term: string, meaning: string): UserWord => ({
  id, kind: 'custom', term, pos: null, meaning, example: null, note: null, source: 'MANUAL', state: 'NEW', due_on: null, leech: false,
  suspended: false, word_available: true, word: null, created_at: '', updated_at: '',
})
const counts = (total: number) => ({ NEW: total, LEARNING: 0, REVIEWING: 0, MASTERED: 0, total, leech: 0, suspended: 0 })

describe('MyWordsPage', () => {
  beforeEach(() => {
    setXsrfCookie()
    polyfillDialog()
  })

  it('lists every saved word, lets you practise them and remove one after confirming', async () => {
    const calls: string[] = []
    let words = [own('U1', 'break even', 'hòa vốn'), own('U2', 'tuition', 'học phí')]
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      [`GET ${V}/settings`]: { body: { data: settings } },
      [`GET ${V}/decks`]: { body: listOf([]) },
      [`GET ${V}/my-words`]: () => ({ body: { ...listOf(words), counts: counts(words.length) } }),
      [`DELETE ${V}/my-words/U1`]: () => {
        calls.push('remove')
        words = words.filter((w) => w.id !== 'U1')
        return { status: 204 }
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary/words')
    expect(await screen.findByRole('heading', { level: 1, name: 'My words' }, wait)).toBeInTheDocument()
    await screen.findAllByRole('listitem', {}, wait)
    const list = screen.getByRole('region', { name: 'Your saved words' }).querySelector('ul') as HTMLElement
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Practice' })).toHaveAttribute('href', '/practice/flashcards?source=mine')
    expect(within(list).getByRole('button', { name: /Add to deck: break even/ })).toBeInTheDocument()

    await user.click(within(list).getByRole('button', { name: 'Remove from your words: break even' }))
    await user.click(await screen.findByRole('button', { name: 'Remove from your words' }))
    await waitFor(() => expect(calls).toEqual(['remove']), wait)
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1), wait)
  })

  it('shows an empty state with no words to practise', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      [`GET ${V}/settings`]: { body: { data: settings } },
      [`GET ${V}/decks`]: { body: listOf([]) },
      [`GET ${V}/my-words`]: { body: { ...listOf([]), counts: counts(0) } },
    })
    renderApp('/dashboard/practice/vocabulary/words')
    expect(await screen.findByRole('heading', { level: 1, name: 'My words' }, wait)).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Practice' })).toHaveAttribute('aria-disabled', 'true')
  })
})
