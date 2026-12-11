import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UserWord, VocabDeckDetail, VocabSettings, WordItem } from '../../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../../test/authHelpers'
import { polyfillDialog } from '../../../test/helpers'
import { makePlan, planReply } from '../../../test/planHelpers'
import { renderApp } from '../../../test/renderApp'

const wait = { timeout: 15000 }
const V = '/api/v1/vocabulary'
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: false, speech_rate: 1 }
const word: WordItem = {
  id: 'W1', headword: 'curriculum', pos: 'noun', ipa_uk: null, ipa_us: null, cefr: null, band_min: null, band_max: null,
  meaning_vi: 'chương trình học', definition_en: 'courses taught', topics: [], saved: false, user_word_id: null,
}
const deck: VocabDeckDetail = {
  id: 'D1', title: 'Education', description: null, kind: 'SYSTEM', topic: null, level: null, word_count: 1, cover_url: null, created_at: '',
  words: [{ position: 1, word, user_word: null }],
}

const hearts = (remaining: number) => ({ daily_limit: 5, used_today: 5 - remaining, remaining, resets_at: '2026-12-14T00:00:00+07:00', timezone: 'Asia/Ho_Chi_Minh' })

describe('Deck flashcard practice', () => {
  let missReply: { status?: number; body: unknown } = { body: { data: { hearts: hearts(4) } } }
  const misses: string[] = []
  beforeEach(() => {
    setXsrfCookie()
    polyfillDialog()
    localStorage.clear()
    misses.length = 0
    missReply = { body: { data: { hearts: hearts(4) } } }
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/me/plan': planReply(makePlan('FREE')),
      [`POST ${V}/decks/D1/practice-misses`]: () => {
        misses.push('D1')
        return missReply
      },
      [`GET ${V}/settings`]: { body: { data: settings } },
      [`GET ${V}/decks/D1`]: { body: { data: deck } },
      [`POST ${V}/my-words`]: { body: { data: { id: 'UW1' }, restored: false } },
      [`DELETE ${V}/my-words/UW1`]: { body: {} },
      [`GET ${V}/decks`]: { body: { data: [], meta: { current_page: 1, per_page: 50, total: 0, last_page: 1 } } },
    })
  })
  afterEach(() => localStorage.clear())

  it('accepts a typed meaning ignoring case and shows the answer, with add-to-words options', async () => {
    const user = userEvent.setup()
    renderApp('/practice/flashcards?deck=D1')
    const input = await screen.findByRole('textbox', { name: 'Meaning of curriculum' }, wait)
    expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled()
    await user.type(input, 'CHƯƠNG TRÌNH HỌC')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('Correct! Nice one!')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add to your words' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Perfect! You remembered every word!' }, wait)).toBeInTheDocument()
    expect(screen.getByText('You finished 1 cards')).toBeInTheDocument()
    expect(screen.getByText('No words to review. Great job!')).toBeInTheDocument()
  })

  it('marks a wrong answer and brings the word back once', async () => {
    const user = userEvent.setup()
    renderApp('/practice/flashcards?deck=D1')
    await user.type(await screen.findByRole('textbox', { name: 'Meaning of curriculum' }, wait), 'học phí')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('Oops! Not quite. Have a look at the answer!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(await screen.findByRole('button', { name: "I don't know" }))
    expect(screen.getByText(/Keep going, every try makes it stick|Hang in there/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    // Third miss: the word is skipped for the round and stays in the missed list on the results page.
    await user.click(await screen.findByRole('button', { name: "I don't know" }))
    expect(screen.getByText(/tricky|Tough word/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('Words to review')).toBeInTheDocument()
    expect(screen.getByText('curriculum')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Keep going! Every round helps you remember more!' })).toBeInTheDocument()
    // The missed word can be saved to the learner's words and taken out again from the list.
    await user.click(screen.getByRole('button', { name: 'Add to your words: curriculum' }))
    const saved = await screen.findByRole('button', { name: 'In your words: curriculum' }, wait)
    expect(saved).toHaveAttribute('aria-pressed', 'true')
    await user.click(saved)
    expect(await screen.findByRole('button', { name: 'Add to your words: curriculum' }, wait)).toBeInTheDocument()
  })

  it('asks before leaving a round and stays when cancelled', async () => {
    const user = userEvent.setup()
    renderApp('/practice/flashcards?deck=D1')
    await screen.findByRole('textbox', { name: 'Meaning of curriculum' }, wait)
    await user.click(screen.getByRole('button', { name: 'Leave practice' }))
    expect(await screen.findByText('Leave this practice?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Keep practising' }))
    expect(screen.getByRole('textbox', { name: 'Meaning of curriculum' })).toBeInTheDocument()
  })

  it('puts a mic icon (disabled) beside the answer box', async () => {
    renderApp('/practice/flashcards?deck=D1')
    await screen.findByRole('textbox', { name: 'Meaning of curriculum' }, wait)
    expect(screen.getByRole('button', { name: 'Answer by voice (coming soon)' })).toBeDisabled()
  })

  it('spends a heart on a wrong answer and stops the round when it was the last one', async () => {
    missReply = { body: { data: { hearts: hearts(0) } } }
    const user = userEvent.setup()
    renderApp('/practice/flashcards?deck=D1')
    await user.type(await screen.findByRole('textbox', { name: 'Meaning of curriculum' }, wait), 'học phí')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText(/out of hearts for today/)).toBeInTheDocument()
    expect(misses).toEqual(['D1'])
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull()
  })

  it('does not spend a heart on a correct answer', async () => {
    const user = userEvent.setup()
    renderApp('/practice/flashcards?deck=D1')
    await user.type(await screen.findByRole('textbox', { name: 'Meaning of curriculum' }, wait), 'chương trình học')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await screen.findByText('Correct! Nice one!')
    expect(misses).toEqual([])
  })

  it('toggles the word in and out of your words with the heart', async () => {
    const user = userEvent.setup()
    renderApp('/practice/flashcards?deck=D1')
    await user.type(await screen.findByRole('textbox', { name: 'Meaning of curriculum' }, wait), 'chương trình học')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await user.click(await screen.findByRole('button', { name: 'Add to your words' }))
    const saved = await screen.findByRole('button', { name: 'In your words' }, wait)
    expect(saved).toBeEnabled()
    expect(saved).toHaveAttribute('aria-pressed', 'true')
    await user.click(saved)
    expect(await screen.findByRole('button', { name: 'Add to your words' }, wait)).toHaveAttribute('aria-pressed', 'false')
  })

  describe('answer modes', () => {
    const other: WordItem = { ...word, id: 'W2', headword: 'tolerance', meaning_vi: 'sự khoan dung', definition_en: 'acceptance of others' }
    const bigDeck: VocabDeckDetail = { ...deck, word_count: 4, words: [
      { position: 1, word, user_word: null },
      { position: 2, word: other, user_word: null },
      { position: 3, word: { ...other, id: 'W3', headword: 'employer', meaning_vi: 'nhà tuyển dụng', definition_en: 'a person who hires' }, user_word: null },
      { position: 4, word: { ...other, id: 'W4', headword: 'relieve', meaning_vi: 'giảm nhẹ', definition_en: 'make less severe' }, user_word: null },
    ] }
    const meaningOf = (term: string) => bigDeck.words.find((e) => e.word?.headword === term)!.word!.definition_en!

    beforeEach(() => {
      mockServer({
        'GET /api/v1/me': { body: { data: makeUser() } },
        'GET /api/v1/me/plan': planReply(makePlan('FREE')),
        [`POST ${V}/decks/D1/practice-misses`]: { body: { data: { hearts: hearts(4) } } },
        [`GET ${V}/settings`]: { body: { data: settings } },
        [`GET ${V}/decks/D1`]: { body: { data: bigDeck } },
      })
    })

    it('choose: picks one of four meanings, the right one turns green and no answer line is added', async () => {
      localStorage.setItem('practice.answerSetting', 'choose')
      const user = userEvent.setup()
      renderApp('/practice/flashcards?deck=D1')
      const group = await screen.findByRole('group', { name: 'Choose the right meaning of the word' }, wait)
      expect(group.querySelectorAll('button')).toHaveLength(4)
      expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled()
      const term = document.querySelector('.fc-card__term')!.textContent!
      const wrong = [...group.querySelectorAll('button')].find((b) => !b.textContent!.endsWith(meaningOf(term)))!
      await user.click(wrong)
      await user.click(screen.getByRole('button', { name: 'Check' }))
      expect(wrong).toHaveClass('is-wrong')
      expect([...group.querySelectorAll('button')].find((b) => b.textContent!.endsWith(meaningOf(term)))).toHaveClass('is-right')
      expect(screen.queryByText(/^Answer:/)).not.toBeInTheDocument()
    })

    it('arrange: the words in the right order are correct; a wrong order shows the answer in the panel', async () => {
      localStorage.setItem('practice.answerSetting', 'arrange')
      const user = userEvent.setup()
      renderApp('/practice/flashcards?deck=D1')
      await screen.findByText('Put the words in order', {}, wait)
      const term = document.querySelector('.fc-card__term')!.textContent!
      const words = meaningOf(term).split(' ')
      const pool = () => document.querySelector('.fc-arrange__pool')!
      const click = async (text: string) => user.click([...pool().querySelectorAll('button')].find((b) => b.textContent === text)!)
      for (const w of [...words].reverse()) await click(w)
      await user.click(screen.getByRole('button', { name: 'Check' }))
      expect(await screen.findByText(`Answer: ${meaningOf(term)}`)).toBeInTheDocument()
    })

    it('the header icon cycles type, arrange, choose, random and remembers it', async () => {
      const user = userEvent.setup()
      renderApp('/practice/flashcards?deck=D1')
      const button = await screen.findByRole('button', { name: /Answer mode: Type the answer/ }, wait)
      await user.click(button)
      expect(await screen.findByRole('button', { name: /Answer mode: Arrange the words/ })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: /Answer mode: Arrange the words/ }))
      await user.click(screen.getByRole('button', { name: /Answer mode: Choose an answer/ }))
      expect(screen.getByRole('button', { name: /Answer mode: Random/ })).toBeInTheDocument()
      expect(localStorage.getItem('practice.answerSetting')).toBe('random')
    })
  })

  it('plays a sound when the answer is checked', async () => {
    const started = vi.fn()
    class FakeContext {
      currentTime = 0
      destination = {}
      resume = () => Promise.resolve()
      createGain = () => ({ gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: (n: unknown) => n })
      createOscillator = () => ({ type: '', frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: (n: unknown) => n, start: started, stop: vi.fn() })
    }
    const original = window.AudioContext
    window.AudioContext = FakeContext as unknown as typeof AudioContext
    const user = userEvent.setup()
    renderApp('/practice/flashcards?deck=D1')
    await user.type(await screen.findByRole('textbox', { name: 'Meaning of curriculum' }, wait), 'chương trình học')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    try {
      expect(started).toHaveBeenCalled()
    } finally {
      window.AudioContext = original
    }
  })

  it('practises the learner\'s own words and spends a heart without a deck', async () => {
    const own = (id: string, term: string, meaning: string, suspended = false): UserWord => ({
      id, kind: 'custom', term, pos: null, meaning, example: null, note: null, source: 'MANUAL', state: 'NEW', due_on: null, leech: false,
      suspended, word_available: true, word: null, created_at: '', updated_at: '',
    })
    const counts = { NEW: 2, LEARNING: 0, REVIEWING: 0, MASTERED: 0, total: 2, leech: 0, suspended: 1 }
    const posts: string[] = []
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/me/plan': planReply(makePlan('FREE')),
      [`POST ${V}/practice-misses`]: () => {
        posts.push('mine')
        return { body: { data: { hearts: hearts(4) } } }
      },
      [`GET ${V}/settings`]: { body: { data: settings } },
      [`GET ${V}/my-words`]: { body: { data: [own('U1', 'break even', 'hòa vốn'), own('U2', 'paused', 'tạm dừng', true)], meta: { current_page: 1, per_page: 50, total: 2, last_page: 1 }, counts } },
    })
    const user = userEvent.setup()
    renderApp('/practice/flashcards?source=mine')
    await user.click(await screen.findByRole('button', { name: "I don't know" }, wait))
    expect(screen.getByText('break even', { selector: '.fc-card__term' })).toBeInTheDocument()
    expect(posts).toEqual(['mine'])
    // The suspended word is not practised: one card only.
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.queryByText('paused')).not.toBeInTheDocument()
  })

  it('reports a missed own word once at the end of the round so it needs review', async () => {
    const word: UserWord = {
      id: 'U1', kind: 'custom', term: 'break even', pos: null, meaning: 'hòa vốn', example: null, note: null, source: 'MANUAL', state: 'REVIEWING',
      due_on: '2026-12-01', leech: false, suspended: false, word_available: true, word: null, created_at: '', updated_at: '',
    }
    const counts = { NEW: 0, LEARNING: 0, REVIEWING: 1, MASTERED: 0, total: 1, leech: 0, suspended: 0, due: 1 }
    const server = mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/me/plan': planReply(makePlan('PLUS')),
      [`POST ${V}/practice-misses`]: { body: { data: { hearts: hearts(4) } } },
      [`POST ${V}/practice-results`]: { body: { data: { due: 1 } } },
      [`GET ${V}/settings`]: { body: { data: settings } },
      [`GET ${V}/my-words`]: { body: { data: [word], meta: { current_page: 1, per_page: 50, total: 1, last_page: 1 }, counts } },
    })
    const user = userEvent.setup()
    renderApp('/practice/flashcards?source=review')
    for (let i = 0; i < 3; i++) {
      await user.click(await screen.findByRole('button', { name: "I don't know" }, wait))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
    }
    await waitFor(() => expect(server.calls.filter((c) => c.path === `${V}/practice-results`)).toHaveLength(1), wait)
    const sent = server.calls.find((c) => c.path === `${V}/practice-results`)?.body as { results: { user_word_id: string; correct: boolean }[] }
    expect(sent.results).toEqual([expect.objectContaining({ user_word_id: 'U1', correct: false })])
  })

  it('reports a deck word that was never saved by its bank id, so it still earns XP', async () => {
    const bank = {
      id: 'W1', headword: 'campus', pos: 'noun', ipa_uk: null, ipa_us: null, cefr: null, band_min: null, band_max: null,
      meaning_vi: 'khuôn viên', definition_en: 'the grounds of a university', topics: [], saved: false, user_word_id: null,
    }
    const server = mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/me/plan': planReply(makePlan('PLUS')),
      [`POST ${V}/decks/D1/practice-misses`]: { body: { data: { hearts: hearts(4) } } },
      [`POST ${V}/practice-results`]: { body: { data: { due: 0 } } },
      [`GET ${V}/settings`]: { body: { data: settings } },
      [`GET ${V}/decks/D1`]: { body: { data: {
        id: 'D1', title: 'Campus', description: null, kind: 'SYSTEM', topic: null, level: null, word_count: 1, cover_url: null, created_at: '',
        words: [{ position: 1, word: bank, user_word: null }],
      } } },
    })
    const user = userEvent.setup()
    renderApp('/practice/flashcards?deck=D1')
    for (let i = 0; i < 3; i++) {
      await user.click(await screen.findByRole('button', { name: "I don't know" }, wait))
      await user.click(screen.getByRole('button', { name: 'Continue' }))
    }
    await waitFor(() => expect(server.calls.filter((c) => c.path === `${V}/practice-results`)).toHaveLength(1), wait)
    const sent = server.calls.find((c) => c.path === `${V}/practice-results`)?.body as { results: unknown[] }
    expect(sent.results).toEqual([expect.objectContaining({ word_id: 'W1', correct: false })])
  }, 20000)
})
