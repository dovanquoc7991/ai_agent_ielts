import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UserWord, VocabDeck, VocabSettings, WordItem } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { COVER_MAX_BYTES, validateCoverFile } from './deckCoverLogic'

const wait = { timeout: 15000 }
const V = '/api/v1/vocabulary'
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: true, speech_rate: 1 }
const settingsReply = { body: { data: settings } }
const deck = (over: Partial<VocabDeck> = {}): VocabDeck => ({
  id: 'D2', title: 'My deck', description: null, kind: 'PERSONAL', topic: null, level: null, word_count: 1, cover_url: null, created_at: '', ...over,
})
const userWord = (id: string, term: string): UserWord => ({
  id, kind: 'custom', term, pos: null, meaning: `meaning of ${term}`, example: null, note: null, source: 'MANUAL', state: 'NEW', due_on: null,
  leech: false, suspended: false, word_available: true, word: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
})
const counts = { NEW: 2, LEARNING: 0, REVIEWING: 0, MASTERED: 0, total: 2, leech: 0, suspended: 0 }
const bankWord: WordItem = {
  id: 'W1', headword: 'abate', pos: 'verb', ipa_uk: null, ipa_us: null, cefr: 'C1', band_min: null, band_max: null,
  meaning_vi: 'giảm bớt', definition_en: 'to become less strong', topics: [], saved: false, user_word_id: null,
}
const png = (name = 'cover.png', size = 1024, type = 'image/png') => new File([new Uint8Array(size)], name, { type })

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1440)
  URL.createObjectURL = vi.fn(() => 'blob:cover')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  resetViewport()
})

describe('validateCoverFile', () => {
  it('accepts PNG and JPEG up to 2 MB only', () => {
    expect(validateCoverFile({ type: 'image/png', size: 10 })).toBeNull()
    expect(validateCoverFile({ type: 'image/jpeg', size: COVER_MAX_BYTES })).toBeNull()
    expect(validateCoverFile({ type: 'image/webp', size: 10 })).toBe('type')
    expect(validateCoverFile({ type: 'image/png', size: COVER_MAX_BYTES + 1 })).toBe('size')
  })
})

describe('Deck form cover', () => {
  const editServer = (entry: VocabDeck) =>
    mockServer({
      ...me,
      [`GET ${V}/settings`]: settingsReply,
      [`GET ${V}/decks/D2`]: { body: { data: { ...entry, words: [] } } },
      [`GET ${V}/my-words`]: { body: { ...listOf([]), counts } },
      [`POST ${V}/decks/D2`]: { body: { data: entry } },
      [`PATCH ${V}/decks/D2`]: { body: { data: entry } },
    })

  it('rejects a wrong type or an oversize file before sending, and sends a valid one as multipart PATCH', async () => {
    const server = editServer(deck({ cover_url: 'https://x.test/c.png?v=1' }))
    const user = userEvent.setup({ applyAccept: false })
    renderApp('/dashboard/practice/vocabulary/decks/D2')
    await user.click(await screen.findByRole('button', { name: 'Edit deck' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Edit deck' }, wait)
    const input = within(dialog).getByLabelText('Cover image')

    await user.upload(input, png('a.webp', 10, 'image/webp'))
    expect(await within(dialog).findByText('Use a PNG or JPEG image.')).toBeInTheDocument()
    await user.upload(input, png('big.png', COVER_MAX_BYTES + 1))
    expect(await within(dialog).findByText('Image must be 2 MB or smaller.')).toBeInTheDocument()

    await user.upload(input, png('ok.png'))
    expect(within(dialog).queryByRole('alert')).toBeNull()
    await user.click(within(dialog).getByRole('button', { name: 'Save deck' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'POST' && c.path === `${V}/decks/D2`)).toBe(true))
    const body = server.calls.find((c) => c.method === 'POST' && c.path === `${V}/decks/D2`)?.body as Record<string, unknown>
    expect(body._method).toBe('PATCH')
    expect(body.title).toBe('My deck')
    expect((body.cover as File).name).toBe('ok.png')
  })

  it('sends remove_cover for the current image', async () => {
    const server = editServer(deck({ cover_url: 'https://x.test/c.png?v=1' }))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary/decks/D2')
    await user.click(await screen.findByRole('button', { name: 'Edit deck' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Edit deck' }, wait)
    await user.click(within(dialog).getByRole('button', { name: 'Remove image' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save deck' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'POST' && c.path === `${V}/decks/D2`)).toBe(true))
    expect(server.calls.find((c) => c.method === 'POST' && c.path === `${V}/decks/D2`)?.body).toMatchObject({ _method: 'PATCH', remove_cover: '1' })
  })

  it('stays a JSON PATCH when the cover is untouched', async () => {
    const server = editServer(deck({ cover_url: 'https://x.test/c.png?v=1' }))
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary/decks/D2')
    await user.click(await screen.findByRole('button', { name: 'Edit deck' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Edit deck' }, wait)
    await user.click(within(dialog).getByRole('button', { name: 'Save deck' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'PATCH')).toBe(true))
    expect(server.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ title: 'My deck', description: '' })
  })
})

describe('Create deck dialog', () => {
  it('creates the deck, then adds the ticked words one after another and goes to the deck', async () => {
    const order: string[] = []
    const server = mockServer({
      ...me,
      [`GET ${V}/settings`]: settingsReply,
      [`GET ${V}/decks`]: { body: listOf([]) },
      [`GET ${V}/decks/D2`]: { body: { data: { ...deck(), words: [] } } },
      [`GET ${V}/my-words`]: { body: { ...listOf([userWord('U1', 'alpha'), userWord('U2', 'beta')]), counts } },
      [`POST ${V}/decks`]: () => {
        order.push('create')
        return { status: 201, body: { data: deck() } }
      },
      [`PUT ${V}/decks/D2/words/U1`]: () => {
        order.push('U1')
        return { status: 204 }
      },
      [`PUT ${V}/decks/D2/words/U2`]: () => {
        order.push('U2')
        return { status: 204 }
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary?tab=decks')
    await user.click(await screen.findByRole('button', { name: 'Create deck' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'New deck' }, wait)
    await user.type(within(dialog).getByLabelText(/Deck name/), 'My deck')
    await user.click(await within(dialog).findByRole('checkbox', { name: /alpha/ }, wait))
    await user.click(within(dialog).getByRole('checkbox', { name: /beta/ }))
    expect(within(dialog).getByText('2 selected')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Create deck' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'My deck' }, wait)).toBeInTheDocument()
    expect(order).toEqual(['create', 'U1', 'U2'])
    expect(server.calls.find((c) => c.method === 'POST' && c.path === `${V}/decks`)?.body).toEqual({ title: 'My deck' })
  })

  it('reports words that could not be added and still opens the deck', async () => {
    mockServer({
      ...me,
      [`GET ${V}/settings`]: settingsReply,
      [`GET ${V}/decks`]: { body: listOf([]) },
      [`GET ${V}/decks/D2`]: { body: { data: { ...deck(), words: [] } } },
      [`GET ${V}/my-words`]: { body: { ...listOf([userWord('U1', 'alpha'), userWord('U2', 'beta')]), counts } },
      [`POST ${V}/decks`]: { status: 201, body: { data: deck() } },
      [`PUT ${V}/decks/D2/words/U1`]: { status: 500, body: { message: 'boom', code: 'server_error', request_id: 'r' } },
      [`PUT ${V}/decks/D2/words/U2`]: { status: 204 },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary?tab=decks')
    await user.click(await screen.findByRole('button', { name: 'Create deck' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'New deck' }, wait)
    await user.type(within(dialog).getByLabelText(/Deck name/), 'My deck')
    await user.click(await within(dialog).findByRole('checkbox', { name: /alpha/ }, wait))
    await user.click(within(dialog).getByRole('checkbox', { name: /beta/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Create deck' }))
    expect(await screen.findByText('Deck created, but 1 of 2 words could not be added.', undefined, wait)).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'My deck' }, wait)).toBeInTheDocument()
  })
})

describe('Create deck dialog: words from an existing deck', () => {
  it('lists the words of the chosen deck, selects all, and keeps one entry per ref across sources', async () => {
    const puts: string[] = []
    const source = deck({ id: 'D9', title: 'Source deck', kind: 'SYSTEM', word_count: 2 })
    const server = mockServer({
      ...me,
      [`GET ${V}/settings`]: settingsReply,
      [`GET ${V}/decks`]: { body: listOf([source]) },
      [`GET ${V}/decks/D9`]: {
        body: { data: { ...source, words: [{ position: 1, word: bankWord, user_word: null }, { position: 2, word: null, user_word: userWord('U1', 'alpha') }] } },
      },
      [`GET ${V}/decks/D2`]: { body: { data: { ...deck(), words: [] } } },
      [`GET ${V}/my-words`]: { body: { ...listOf([userWord('U1', 'alpha'), userWord('U2', 'beta')]), counts } },
      [`POST ${V}/decks`]: { status: 201, body: { data: deck() } },
      [`PUT ${V}/decks/D2/words/W1`]: () => {
        puts.push('W1')
        return { status: 204 }
      },
      [`PUT ${V}/decks/D2/words/U1`]: () => {
        puts.push('U1')
        return { status: 204 }
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary?tab=decks')
    await user.click(await screen.findByRole('button', { name: 'Create deck' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'New deck' }, wait)
    await user.type(within(dialog).getByLabelText(/Deck name/), 'My deck')
    await user.click(await within(dialog).findByRole('checkbox', { name: /alpha/ }, wait))
    expect(within(dialog).getByText('1 selected')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'From a deck' }))
    expect(within(dialog).queryByRole('checkbox', { name: /beta/ })).toBeNull()
    await user.selectOptions(await within(dialog).findByLabelText('Deck', { selector: 'select' }, wait), 'D9')
    const all = await within(dialog).findByRole('checkbox', { name: 'Select all' }, wait)
    expect(all).not.toBeChecked()
    // The deck's saved word U1 is already ticked from "My words", so the deck is partly selected.
    expect(within(dialog).getByRole('checkbox', { name: /alpha/ })).toBeChecked()
    expect(all).toHaveProperty('indeterminate', true)
    await user.click(all)
    expect(within(dialog).getByText('2 selected')).toBeInTheDocument()
    expect(all).toBeChecked()
    await user.click(all)
    expect(within(dialog).getByText('0 selected')).toBeInTheDocument()
    await user.click(all)
    expect(within(dialog).getByText('2 selected')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Create deck' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'My deck' }, wait)).toBeInTheDocument()
    expect([...puts].sort()).toEqual(['U1', 'W1'])
    expect(server.calls.filter((c) => c.method === 'PUT')).toHaveLength(2)
  })
})

describe('AddToDeckMenu', () => {
  const server = (decks: VocabDeck[]) => {
    const state = { decks }
    const s = mockServer({
      ...me,
      [`GET ${V}/settings`]: settingsReply,
      [`GET ${V}/my-words`]: { body: { ...listOf([userWord('W1', 'abate')]), counts } },
      [`GET ${V}/decks`]: () => ({ body: listOf(state.decks) }),
      [`PUT ${V}/decks/D1/words/W1`]: () => ({ status: 204 }),
      [`DELETE ${V}/decks/D2/words/W1`]: () => ({ status: 204 }),
      [`POST ${V}/decks`]: { status: 201, body: { data: deck({ id: 'D9', title: 'Fresh' }) } },
      [`PUT ${V}/decks/D9/words/W1`]: { status: 204 },
    })
    return s
  }

  it('lists personal decks with has_word checks and toggles a deck', async () => {
    const s = server([deck({ id: 'D1', title: 'Deck one', has_word: false }), deck({ id: 'D2', title: 'Deck two', has_word: true })])
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary/words')
    await user.click(await screen.findByRole('button', { name: /^Add to deck:? abate$/ }, wait))
    const one = await screen.findByRole('menuitemradio', { name: 'Deck one' }, wait)
    expect(one).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('menuitemradio', { name: 'Deck two' })).toHaveAttribute('aria-checked', 'true')
    const listCall = s.calls.find((c) => c.method === 'GET' && c.path.startsWith(`${V}/decks`))
    expect(listCall?.path).toContain('scope=mine')
    expect(listCall?.path).toContain('word=W1')
    await user.click(one)
    await waitFor(() => expect(s.calls.some((c) => c.method === 'PUT' && c.path === `${V}/decks/D1/words/W1`)).toBe(true))
    expect(await screen.findByText('Added "abate" to "Deck one".', undefined, wait)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Add to deck:? abate$/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Deck two' }, wait))
    await waitFor(() => expect(s.calls.some((c) => c.method === 'DELETE' && c.path === `${V}/decks/D2/words/W1`)).toBe(true))
  })

  it('is keyboard operable and creates a new deck with the word', async () => {
    const s = server([])
    const user = userEvent.setup()
    renderApp('/dashboard/practice/vocabulary/words')
    const trigger = await screen.findByRole('button', { name: /^Add to deck:? abate$/ }, wait)
    trigger.focus()
    await user.keyboard('{Enter}')
    const item = await screen.findByRole('menuitem', { name: 'New deck…' }, wait)
    await waitFor(() => expect(item).toHaveFocus())
    await user.keyboard('{Enter}')
    const dialog = await screen.findByRole('dialog', { name: 'New deck' }, wait)
    expect(within(dialog).queryByRole('checkbox')).toBeNull()
    await user.type(within(dialog).getByLabelText(/Deck name/), 'Fresh')
    await user.click(within(dialog).getByRole('button', { name: 'Create deck' }))
    await waitFor(() => expect(s.calls.some((c) => c.method === 'PUT' && c.path === `${V}/decks/D9/words/W1`)).toBe(true))
    expect(await screen.findByText('Created "Fresh" with "abate".', undefined, wait)).toBeInTheDocument()
  })
})
