import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MyWordCounts, UserWord, VocabDeck, VocabSettings, WordItem } from '../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'

const wait = { timeout: 5000 }
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }

const word = (over: Partial<WordItem> = {}): WordItem => ({
  id: 'W1',
  headword: 'abate',
  pos: 'verb',
  ipa_uk: '/əˈbeɪt/',
  ipa_us: null,
  cefr: 'C1',
  band_min: 7,
  band_max: 8,
  meaning_vi: 'giảm bớt',
  definition_en: 'to become less strong',
  topics: [{ slug: 'environment', name_en: 'Environment', name_vi: 'Môi trường' }],
  saved: false,
  user_word_id: null,
  ...over,
})

const userWord = (over: Partial<UserWord> = {}): UserWord => ({
  id: 'U1',
  kind: 'custom',
  term: 'break even',
  pos: 'phrasal verb',
  meaning: 'to make no profit or loss',
  example: null,
  note: null,
  source: 'MANUAL',
  state: 'NEW',
  due_on: null,
  leech: false,
  suspended: false,
  word_available: true,
  word: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  ...over,
})

const counts: MyWordCounts = { NEW: 2, LEARNING: 1, REVIEWING: 0, MASTERED: 0, total: 3, leech: 0, suspended: 0 }
const settings: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: true, speech_rate: 1 }
const topics = { body: { data: [{ slug: 'environment', name_en: 'Environment', name_vi: 'Môi trường', words_count: 4 }] } }
const settingsReply = { body: { data: settings } }

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1440)
})
afterEach(() => {
  resetViewport()
  vi.unstubAllGlobals()
})

describe('Word bank page', () => {
  it('lists words, sends search and filters to the API, and shows the empty state', async () => {
    const server = mockServer({
      ...me,
      'GET /api/v1/vocabulary/topics': topics,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/words': (url) => ({
        body: url.searchParams.get('q') === 'zzz' ? listOf([]) : listOf([word()], { per_page: 20 }),
      }),
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary')
    expect(await screen.findByRole('heading', { level: 1, name: 'Word bank' }, wait)).toBeInTheDocument()
    const heading = await screen.findByRole('heading', { level: 3, name: 'abate' }, wait)
    const item = heading.closest('li') as HTMLElement
    expect(within(item).getByText('verb')).toBeInTheDocument()
    expect(within(item).getByText('C1')).toBeInTheDocument()
    expect(within(item).getByText('/əˈbeɪt/')).toBeInTheDocument()
    expect(within(item).getByText('to become less strong')).toBeInTheDocument()
    expect(within(item).getByText('giảm bớt')).toBeInTheDocument()
    expect(within(item).getByRole('button', { name: 'Save abate' })).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Level (CEFR)'), 'B2')
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('/vocabulary/words') && c.path.includes('cefr=B2'))).toBe(true))
    await user.selectOptions(await screen.findByLabelText('Topic'), 'environment')
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('topic=environment'))).toBe(true))

    await user.type(screen.getByRole('searchbox', { name: 'Search words' }), 'zzz')
    expect(await screen.findByText('No words found', undefined, wait)).toBeInTheDocument()
    expect(server.calls.some((c) => c.path.includes('q=zzz'))).toBe(true)
    await user.click(screen.getAllByRole('button', { name: 'Clear filters' })[0])
    expect(await screen.findByRole('heading', { level: 3, name: 'abate' }, wait)).toBeInTheDocument()
  })

  it('hides the Vietnamese meaning when show_vi is off', async () => {
    mockServer({
      ...me,
      'GET /api/v1/vocabulary/topics': topics,
      'GET /api/v1/vocabulary/settings': { body: { data: { ...settings, show_vi: false } } },
      'GET /api/v1/vocabulary/words': { body: listOf([word()]) },
    })
    renderApp('/dashboard/vocabulary')
    expect(await screen.findByText('to become less strong', undefined, wait)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('giảm bớt')).toBeNull())
  })

  it('toggles Save and Saved, then removes the saved word again', async () => {
    let saved = false
    const server = mockServer({
      ...me,
      'GET /api/v1/vocabulary/topics': topics,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/words': () => ({ body: listOf([word(saved ? { saved: true, user_word_id: 'U9' } : {})]) }),
      'POST /api/v1/vocabulary/my-words': () => {
        saved = true
        return { status: 201, body: { data: userWord({ id: 'U9', kind: 'bank' }), restored: false } }
      },
      'DELETE /api/v1/vocabulary/my-words/U9': () => {
        saved = false
        return { status: 204 }
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary')
    await user.click(await screen.findByRole('button', { name: 'Save abate' }, wait))
    expect(await screen.findByRole('button', { name: 'Saved abate' }, wait)).toBeInTheDocument()
    expect(server.calls.find((c) => c.method === 'POST')?.body).toEqual({ word_id: 'W1' })
    expect(await screen.findByText('Saved "abate" to your words.', undefined, wait)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Saved abate' }))
    expect(await screen.findByRole('button', { name: 'Save abate' }, wait)).toBeInTheDocument()
    expect(server.calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/U9'))).toBe(true)
  })

  it('handles a 409 already_saved on Save by telling the learner and refreshing the list', async () => {
    const server = mockServer({
      ...me,
      'GET /api/v1/vocabulary/topics': topics,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/words': { body: listOf([word()]) },
      'POST /api/v1/vocabulary/my-words': {
        status: 409,
        body: { message: 'Already saved', code: 'conflict', reason: 'already_saved', data: { id: 'U1' }, request_id: 'r1' },
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary')
    await user.click(await screen.findByRole('button', { name: 'Save abate' }, wait))
    expect(await screen.findByText('"abate" is already in your words.', undefined, wait)).toBeInTheDocument()
    await waitFor(() => expect(server.calls.filter((c) => c.method === 'GET' && c.path.startsWith('/api/v1/vocabulary/words')).length).toBeGreaterThan(1))
  })

  it('shows the Decks tab with system decks only', async () => {
    const decks: VocabDeck[] = [
      { id: 'D1', title: 'Environment core', description: 'Key words', kind: 'SYSTEM', topic: 'environment', level: 'B2', word_count: 12, created_at: '' },
      { id: 'D2', title: 'My private deck', description: null, kind: 'PERSONAL', topic: null, level: null, word_count: 1, created_at: '' },
    ]
    mockServer({
      ...me,
      'GET /api/v1/vocabulary/topics': topics,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/words': { body: listOf([]) },
      'GET /api/v1/vocabulary/decks': { body: listOf(decks) },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary')
    await user.click(await screen.findByRole('tab', { name: 'Decks' }, wait))
    const link = await screen.findByRole('link', { name: 'Environment core' }, wait)
    expect(link).toHaveAttribute('href', '/dashboard/vocabulary/decks/D1')
    expect(screen.getByText('12 words')).toBeInTheDocument()
    expect(screen.queryByText('My private deck')).toBeNull()
  })

  it('shows an error state with retry when the list fails', async () => {
    mockServer({
      ...me,
      'GET /api/v1/vocabulary/topics': topics,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/words': { status: 500, body: { message: 'Server error', code: 'server_error', request_id: 'r2' } },
    })
    renderApp('/dashboard/vocabulary')
    expect(await screen.findByRole('button', { name: 'Try again' }, wait)).toBeInTheDocument()
  })
})

describe('Word detail page', () => {
  it('shows senses with examples, collocations and the usage note', async () => {
    mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/words/W1': {
        body: {
          data: {
            ...word(),
            frequency_rank: null,
            word_family: ['abatement'],
            usage_note_en: 'Often used with storms.',
            usage_note_vi: 'Hay dùng với bão.',
            senses: [
              {
                position: 1,
                definition_en: 'to become less strong',
                meaning_vi: 'giảm bớt',
                example_en: 'The storm abated.',
                example_vi: 'Cơn bão dịu đi.',
                collocations: ['abate slowly'],
                synonyms: ['subside'],
                antonyms: ['intensify'],
              },
            ],
          },
        },
      },
    })
    renderApp('/dashboard/vocabulary/words/W1')
    expect(await screen.findByRole('heading', { level: 1, name: 'abate' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Meaning 1' })).toBeInTheDocument()
    expect(screen.getByText('The storm abated.')).toBeInTheDocument()
    expect(screen.getByText('abate slowly')).toBeInTheDocument()
    expect(screen.getByText('subside')).toBeInTheDocument()
    expect(screen.getByText('intensify')).toBeInTheDocument()
    expect(screen.getByText('Often used with storms.')).toBeInTheDocument()
    expect(screen.getByText('abatement')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save abate' })).toBeInTheDocument()
  })

  it('shows a not-available message for a 404', async () => {
    mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/words/GONE': { status: 404, body: { message: 'Not found', code: 'not_found', request_id: 'r3' } },
    })
    renderApp('/dashboard/vocabulary/words/GONE')
    expect(await screen.findByText('This word is not available', undefined, wait)).toBeInTheDocument()
  })
})

describe('My words page', () => {
  const mine = (rows: UserWord[], c: MyWordCounts = counts) => ({ body: { ...listOf(rows, { per_page: 20 }), counts: c } })

  it('shows counts per state, filters by state and source, and searches', async () => {
    const server = mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/my-words': () =>
        mine([userWord(), userWord({ id: 'U2', term: 'abate', kind: 'bank', source: 'BANK', state: 'LEARNING', word: word() })]),
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/my-words')
    expect(await screen.findByRole('heading', { level: 1, name: 'My words' }, wait)).toBeInTheDocument()
    expect(await screen.findByRole('tab', { name: 'All (3)' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'New (2)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Learning (1)' })).toBeInTheDocument()
    const row = screen.getByRole('heading', { level: 3, name: 'break even' }).closest('li') as HTMLElement
    // The state is text, not colour only.
    expect(within(row).getByText('New')).toBeInTheDocument()
    expect(within(row).getByText('Added by me')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Learning (1)' }))
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('state=LEARNING'))).toBe(true))
    await user.selectOptions(screen.getByLabelText('Source'), 'BANK')
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('source=BANK'))).toBe(true))
    await user.type(screen.getByRole('searchbox', { name: 'Search my words' }), 'abat')
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('q=abat'))).toBe(true))
  })

  it('shows the empty state with a call to add or browse', async () => {
    mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/my-words': mine([], { ...counts, NEW: 0, LEARNING: 0, total: 0 }),
    })
    renderApp('/dashboard/vocabulary/my-words')
    expect(await screen.findByText('No saved words yet', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse word bank' })).toHaveAttribute('href', '/dashboard/vocabulary')
  })

  it('adds a custom word and validates required fields first', async () => {
    const server = mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/my-words': mine([userWord()]),
      'POST /api/v1/vocabulary/my-words': { status: 201, body: { data: userWord({ id: 'U5', term: 'mitigate' }), restored: false } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/my-words')
    await user.click(await screen.findByRole('button', { name: 'Add word' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Add a word' })
    await user.click(within(dialog).getByRole('button', { name: 'Save word' }))
    expect(await within(dialog).findByText('Enter the word or phrase.')).toBeInTheDocument()
    expect(within(dialog).getByText('Enter the meaning.')).toBeInTheDocument()
    expect(server.calls.some((c) => c.method === 'POST')).toBe(false)

    await user.type(within(dialog).getByLabelText(/Word or phrase/), 'mitigate')
    await user.type(within(dialog).getByLabelText(/Meaning/), 'to make less severe')
    await user.type(within(dialog).getByLabelText('Part of speech'), 'verb')
    await user.click(within(dialog).getByRole('button', { name: 'Save word' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'POST')).toBe(true))
    expect(server.calls.find((c) => c.method === 'POST')?.body).toEqual({ term: 'mitigate', meaning: 'to make less severe', pos: 'verb' })
    expect(await screen.findByText('Word added.', undefined, wait)).toBeInTheDocument()
  })

  it('shows a duplicate error with a link to the existing word', async () => {
    mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/my-words': mine([userWord()]),
      'POST /api/v1/vocabulary/my-words': {
        status: 409,
        body: { message: 'Already saved', code: 'conflict', reason: 'already_saved', data: { id: 'U1' }, request_id: 'r4' },
      },
    })
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/vocabulary/my-words')
    await user.click(await screen.findByRole('button', { name: 'Add word' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Add a word' })
    await user.type(within(dialog).getByLabelText(/Word or phrase/), 'Break  Even')
    await user.type(within(dialog).getByLabelText(/Meaning/), 'no profit')
    await user.click(within(dialog).getByRole('button', { name: 'Save word' }))
    const link = await within(dialog).findByRole('link', { name: 'Open the existing word' }, wait)
    expect(within(dialog).getByText(/You already saved this word\./)).toBeInTheDocument()
    expect(link.getAttribute('href')).toContain('highlight=U1')
    await user.click(link)
    await waitFor(() => expect(router.state.location.search).toContain('highlight=U1'))
  })

  it('tells the learner when a removed word was restored', async () => {
    mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/my-words': mine([userWord()]),
      'POST /api/v1/vocabulary/my-words': { status: 200, body: { data: userWord(), restored: true } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/my-words')
    await user.click(await screen.findByRole('button', { name: 'Add word' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Add a word' })
    await user.type(within(dialog).getByLabelText(/Word or phrase/), 'break even')
    await user.type(within(dialog).getByLabelText(/Meaning/), 'no profit')
    await user.click(within(dialog).getByRole('button', { name: 'Save word' }))
    expect(await screen.findByText('Restored your earlier word. Your progress is kept.', undefined, wait)).toBeInTheDocument()
  })

  it('edits a custom word with a PATCH and deletes it after a confirmation', async () => {
    const server = mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/my-words': mine([userWord({ example: 'We break even.' })]),
      'PATCH /api/v1/vocabulary/my-words/U1': { body: { data: userWord({ meaning: 'new meaning' }) } },
      'DELETE /api/v1/vocabulary/my-words/U1': { status: 204 },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/my-words')
    await user.click(await screen.findByRole('button', { name: 'Edit break even' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Edit word' })
    const meaning = within(dialog).getByLabelText(/Meaning/)
    await user.clear(meaning)
    await user.type(meaning, 'new meaning')
    await user.click(within(dialog).getByRole('button', { name: 'Save word' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'PATCH')).toBe(true))
    expect(server.calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
      term: 'break even',
      meaning: 'new meaning',
      pos: 'phrasal verb',
      example: 'We break even.',
      note: null,
    })
    expect(await screen.findByText('Word updated.', undefined, wait)).toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'Remove break even' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Remove this word?' })
    expect(server.calls.some((c) => c.method === 'DELETE')).toBe(false)
    await user.click(within(confirm).getByRole('button', { name: 'Remove word' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/U1'))).toBe(true))
    expect(await screen.findByText('Word removed.', undefined, wait)).toBeInTheDocument()
  })

  it('notes a saved bank word that is no longer available', async () => {
    mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/my-words': mine([userWord({ id: 'U3', kind: 'bank', term: 'gone', source: 'BANK', word_available: false, word: null })]),
    })
    renderApp('/dashboard/vocabulary/my-words')
    expect(await screen.findByText('This word is no longer in the word bank. Your saved copy is kept.', undefined, wait)).toBeInTheDocument()
  })

  it('saves the settings with a PUT', async () => {
    const server = mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/my-words': mine([userWord()]),
      'PUT /api/v1/vocabulary/settings': { body: { data: { ...settings, daily_new_cards: 15, accent: 'en-US', show_vi: false } } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/my-words')
    await user.click(within(await screen.findByRole('main', undefined, wait)).getByRole('button', { name: 'Settings' }))
    const dialog = await screen.findByRole('dialog', { name: 'Vocabulary settings' })
    await user.selectOptions(within(dialog).getByLabelText('New words per day'), '15')
    await user.selectOptions(within(dialog).getByLabelText('Pronunciation accent'), 'en-US')
    await user.click(within(dialog).getByRole('switch', { name: 'Show Vietnamese meanings' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save settings' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'PUT')).toBe(true))
    expect(server.calls.find((c) => c.method === 'PUT')?.body).toEqual({ daily_new_cards: 15, accent: 'en-US', show_vi: false, sound: true, speech_rate: 1 })
    expect(await screen.findByText('Settings saved.', undefined, wait)).toBeInTheDocument()
  })
})

describe('Decks', () => {
  const personal: VocabDeck = { id: 'D2', title: 'My deck', description: null, kind: 'PERSONAL', topic: null, level: null, word_count: 1, created_at: '' }

  it('creates a deck from the My words Decks tab', async () => {
    const server = mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/decks': { body: listOf([]) },
      'POST /api/v1/vocabulary/decks': { status: 201, body: { data: personal } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/my-words?view=decks')
    expect(await screen.findByText('No personal decks yet', undefined, wait)).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'New deck' })[0])
    const dialog = await screen.findByRole('dialog', { name: 'New deck' })
    await user.click(within(dialog).getByRole('button', { name: 'Create deck' }))
    expect(await within(dialog).findByText('Enter a deck name.')).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText(/Deck name/), 'My deck')
    await user.click(within(dialog).getByRole('button', { name: 'Create deck' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'POST')).toBe(true))
    expect(server.calls.find((c) => c.method === 'POST')?.body).toEqual({ title: 'My deck' })
  })

  it('adds a saved word to a deck and removes another one', async () => {
    let entries = [{ position: 1, word: null, user_word: userWord({ id: 'U1', term: 'break even' }) }]
    const server = mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/decks/D2': () => ({ body: { data: { ...personal, words: entries } } }),
      'GET /api/v1/vocabulary/my-words': (url) => ({
        body: { ...listOf(url.searchParams.get('q') ? [userWord({ id: 'U7', term: 'mitigate', meaning: 'reduce' })] : []), counts },
      }),
      'PUT /api/v1/vocabulary/decks/D2/words/U7': () => {
        entries = [...entries, { position: 2, word: null, user_word: userWord({ id: 'U7', term: 'mitigate', meaning: 'reduce' }) }]
        return { status: 204 }
      },
      'DELETE /api/v1/vocabulary/decks/D2/words/U1': () => {
        entries = entries.filter((e) => e.user_word.id !== 'U1')
        return { status: 204 }
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/vocabulary/decks/D2')
    expect(await screen.findByRole('heading', { level: 1, name: 'My deck' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'break even' })).toBeInTheDocument()

    await user.type(screen.getByRole('searchbox', { name: 'Search your words' }), 'miti')
    await user.click(await screen.findByRole('button', { name: 'Add mitigate' }, wait))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'PUT' && c.path.endsWith('/words/U7'))).toBe(true))
    expect(await screen.findByRole('heading', { level: 3, name: 'mitigate' }, wait)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove break even' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/words/U1'))).toBe(true))
    await waitFor(() => expect(screen.queryByRole('heading', { level: 3, name: 'break even' })).toBeNull())
  })

  it('shows a system deck read-only with Save buttons and no deck editing', async () => {
    mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/decks/D1': {
        body: {
          data: {
            id: 'D1',
            title: 'Environment core',
            description: 'Key words',
            kind: 'SYSTEM',
            topic: 'environment',
            level: 'B2',
            word_count: 1,
            created_at: '',
            words: [{ position: 1, word: word(), user_word: null }],
          },
        },
      },
    })
    renderApp('/dashboard/vocabulary/decks/D1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Environment core' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save abate' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete deck' })).toBeNull()
    expect(screen.queryByRole('searchbox', { name: 'Search your words' })).toBeNull()
  })

  it('deletes a personal deck after a confirmation', async () => {
    const server = mockServer({
      ...me,
      'GET /api/v1/vocabulary/settings': settingsReply,
      'GET /api/v1/vocabulary/decks/D2': { body: { data: { ...personal, words: [] } } },
      'GET /api/v1/vocabulary/decks': { body: listOf([]) },
      'GET /api/v1/vocabulary/my-words': { body: { ...listOf([]), counts } },
      'DELETE /api/v1/vocabulary/decks/D2': { status: 204 },
    })
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/vocabulary/decks/D2')
    await user.click(await screen.findByRole('button', { name: 'Delete deck' }, wait))
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete this deck?' })
    await user.click(within(confirm).getByRole('button', { name: 'Delete deck' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'DELETE')).toBe(true))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/vocabulary/my-words'))
  })
})
