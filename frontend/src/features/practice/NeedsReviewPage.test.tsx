import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserWord, VocabSettings } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { listOf, polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'

const wait = { timeout: 15000 }
const V = '/api/v1/vocabulary'
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: true, speech_rate: 1 }
const own = (id: string, term: string): UserWord => ({
  id, kind: 'custom', term, pos: null, meaning: 'nghĩa', example: null, note: null, source: 'MANUAL', state: 'REVIEWING', due_on: '2026-12-01', leech: false,
  suspended: false, word_available: true, word: null, created_at: '', updated_at: '',
})
const counts = (due: number) => ({ NEW: 0, LEARNING: 0, REVIEWING: due, MASTERED: 0, total: due, leech: 0, suspended: 0, due })

describe('NeedsReviewPage', () => {
  beforeEach(() => {
    setXsrfCookie()
    polyfillDialog()
  })

  it('lists the words to review, asks the API only for them and links to practising them', async () => {
    const asked: string[] = []
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      [`GET ${V}/settings`]: { body: { data: settings } },
      [`GET ${V}/decks`]: { body: listOf([]) },
      [`GET ${V}/my-words`]: (url: URL) => {
        asked.push(url.searchParams.get('due') ?? '')
        return { body: { ...listOf([own('U1', 'break even'), own('U2', 'tuition')]), counts: counts(2) } }
      },
    })
    renderApp('/dashboard/practice/vocabulary/review')
    expect(await screen.findByRole('heading', { level: 1, name: 'Words to review' }, wait)).toBeInTheDocument()
    expect(await screen.findByText('Words to review: 2', undefined, wait)).toBeInTheDocument()
    const list = screen.getByRole('region', { name: 'Words to review' }).querySelector('ul') as HTMLElement
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(within(list).queryByRole('button', { name: /Remove from your words/ })).toBeNull()
    // The back link is also called "Practice".
    expect(screen.getAllByRole('link', { name: 'Practice' }).map((a) => a.getAttribute('href'))).toContain('/practice/flashcards?source=review')
    expect(document.querySelector('a.vr-back')).toHaveAttribute('href', '/dashboard/practice')
    expect(asked.every((v) => v === '1' || v === 'true')).toBe(true)
  })

  it('says nothing needs review when the list is empty', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      [`GET ${V}/settings`]: { body: { data: settings } },
      [`GET ${V}/decks`]: { body: listOf([]) },
      [`GET ${V}/my-words`]: { body: { ...listOf([]), counts: counts(0) } },
    })
    renderApp('/dashboard/practice/vocabulary/review')
    expect(await screen.findByText('Nothing to review', undefined, wait)).toBeInTheDocument()
  })
})
