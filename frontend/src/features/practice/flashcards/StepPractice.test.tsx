import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DeckStep, VocabDeckDetail, VocabSettings, WordItem } from '../../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../../test/authHelpers'
import { polyfillDialog, type MockReply } from '../../../test/helpers'
import { makePlan, planReply } from '../../../test/planHelpers'
import { renderApp } from '../../../test/renderApp'

const wait = { timeout: 15000 }
const V = '/api/v1/vocabulary'
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: false, speech_rate: 1 }
const word = (n: number): WordItem => ({
  id: `W${n}`, headword: `word${n}`, pos: null, ipa_uk: null, ipa_us: null, cefr: null, band_min: null, band_max: null,
  meaning_vi: `nghia ${n}`, definition_en: `meaning ${n}`, topics: [], saved: false, user_word_id: null,
})
const step = (kind: 'SESSION' | 'QUIZ', number: number, from: number, to: number, completed: boolean, unlocked: boolean): DeckStep => ({ kind, number, from, to, questions: to - from + 1, completed, unlocked, best_correct: null, best_total: null })

/** Four words: two sessions of two and a quiz over both. `done` steps are finished. */
const steps = (done: number) => [step('SESSION', 1, 1, 2, done > 0, true), step('SESSION', 2, 3, 4, done > 1, done > 0), step('QUIZ', 1, 1, 4, done > 2, done > 1)]
const progress = (done: number) => ({ steps_done: done, steps_total: 3, percent: Math.floor((done / 3) * 100), status: done === 3 ? ('COMPLETED' as const) : ('IN_PROGRESS' as const) })

describe('Sessions and quizzes of a stage', () => {
  let done = 0
  let saved: unknown[] = []
  let misses = 0
  let remaining = 5
  let saveReply: (() => MockReply) | null = null

  beforeEach(() => {
    setXsrfCookie()
    polyfillDialog()
    done = 0
    saved = []
    misses = 0
    remaining = 5
    saveReply = null
    const plan = () => {
      const p = makePlan('FREE')
      p.hearts.remaining = remaining
      return planReply(p)
    }
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/me/plan': plan,
      [`GET ${V}/settings`]: { body: { data: settings } },
      [`GET ${V}/decks/D1`]: () => {
        const deck: VocabDeckDetail = {
          id: 'D1', title: 'Education', description: null, kind: 'SYSTEM', topic: null, level: null, word_count: 4, cover_url: null, created_at: '',
          words: [1, 2, 3, 4].map((n) => ({ position: n, word: word(n), user_word: null })), steps: steps(done), progress: progress(done),
        }
        return { body: { data: deck } }
      },
      [`POST ${V}/decks/D1/practice-misses`]: () => {
        misses++
        return { body: { data: { hearts: { remaining: 4 } } } }
      },
      [`POST ${V}/decks/D1/steps`]: (_url: URL, init) => {
        saved.push(JSON.parse(String(init?.body)))
        if (saveReply) return saveReply()
        done++
        return { body: { data: { steps: steps(done), progress: progress(done) } } }
      },
    })
  })
  afterEach(() => localStorage.clear())

  /** Answers the card on screen and returns its word number. */
  const answer = async (user: ReturnType<typeof userEvent.setup>, right: boolean) => {
    const input = await screen.findByRole('textbox', { name: /Meaning of word/ }, wait)
    const n = Number(/word(\d)/.exec(input.getAttribute('aria-label') ?? '')?.[1])
    if (right) {
      await user.type(input, `meaning ${n}`)
      await user.click(screen.getByRole('button', { name: 'Check' }))
    } else await user.click(screen.getByRole('button', { name: "I don't know" }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    return n
  }

  it('opens the next session when no step is asked for, plays only its words, saves it and goes on', async () => {
    const user = userEvent.setup()
    const { router } = renderApp('/practice/flashcards?deck=D1')
    await screen.findByRole('textbox', { name: /Meaning of word/ }, wait)
    expect(router.state.location.search).toBe('?deck=D1&session=1')
    const asked = [await answer(user, true), await answer(user, true)]
    expect(asked.sort()).toEqual([1, 2])
    const next = await screen.findByRole('button', { name: 'Next: Session 2' }, wait)
    expect(saved).toEqual([{ kind: 'SESSION', number: 1, correct: 2, total: 2 }])
    expect(screen.getByRole('link', { name: 'Back to the station' })).toHaveAttribute('href', '/dashboard/practice/vocabulary/decks/D1')
    await user.click(next)
    expect(router.state.location.search).toBe('?deck=D1&session=2')
    expect([await answer(user, true), await answer(user, true)].sort()).toEqual([3, 4])
  })

  it('a locked or unknown step leads to the one that comes next', async () => {
    const { router } = renderApp('/practice/flashcards?deck=D1&quiz=1')
    await screen.findByRole('textbox', { name: /Meaning of word/ }, wait)
    expect(router.state.location.search).toBe('?deck=D1&session=1')
  })

  it('a quiz asks every word once, costs no hearts and opens without hearts', async () => {
    done = 2
    remaining = 0
    const user = userEvent.setup()
    renderApp('/practice/flashcards?deck=D1&quiz=1')
    const asked: number[] = []
    for (const right of [false, true, false, true]) asked.push(await answer(user, right))
    expect(asked.sort()).toEqual([1, 2, 3, 4])
    await waitFor(() => expect(saved).toEqual([{ kind: 'QUIZ', number: 1, correct: 2, total: 4 }]), wait)
    expect(misses).toBe(0)
    // The stage is complete: no further step, only another round or the station.
    expect(await screen.findByRole('button', { name: 'Practise again' }, wait)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Next/ })).toBeNull()
  })

  it('a session costs hearts and stays closed without them', async () => {
    remaining = 0
    renderApp('/practice/flashcards?deck=D1&session=1')
    expect(await screen.findByRole('link', { name: 'Back to Practice' }, wait)).toHaveAttribute('href', '/dashboard/practice/vocabulary/decks/D1')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('says when saving failed and offers another try', async () => {
    saveReply = () => ({ status: 500, body: { message: 'no' } })
    const user = userEvent.setup()
    renderApp('/practice/flashcards?deck=D1&session=1')
    await answer(user, true)
    await answer(user, true)
    const retry = await screen.findByRole('button', { name: 'Try again' }, wait)
    expect(saved).toHaveLength(2)
    saveReply = null
    await user.click(retry)
    expect(await screen.findByRole('button', { name: 'Next: Session 2' }, wait)).toBeInTheDocument()
  })

  it('keeps the way on when saving a repeated step fails', async () => {
    done = 1
    saveReply = () => ({ status: 500, body: { message: 'no' } })
    const user = userEvent.setup()
    renderApp('/practice/flashcards?deck=D1&session=1')
    await answer(user, true)
    await answer(user, true)
    await screen.findByRole('button', { name: 'Try again' }, wait)
    expect(screen.getByRole('button', { name: 'Next: Session 2' })).toBeInTheDocument()
    expect(screen.queryByText(/still locked/)).toBeNull()
  })
})
