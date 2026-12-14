import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminDeck, AdminVocabTopic, AdminWord, ImportReport } from '../../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../../test/authHelpers'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../../test/helpers'
import { renderApp } from '../../../test/renderApp'
import { resetThrottlesForTests } from '../../auth/throttle'
import { addTags, emptyWord, statusActions, toBody, validateWord } from './wordForm'
import { checkImportFile } from './importReport'

const wait = { timeout: 5000 }
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }
const A = '/api/v1/admin/vocabulary'

const topicRow: AdminVocabTopic = { id: 1, slug: 'environment', name_en: 'Environment', name_vi: 'Môi trường', position: 1, words_count: 3 }
const topicsReply = { body: { data: [topicRow] } }

const adminWord = (over: Partial<AdminWord> = {}): AdminWord => ({
  id: 'W1',
  headword: 'abate',
  pos: 'verb',
  ipa_uk: null,
  ipa_us: null,
  cefr: 'C1',
  band_min: null,
  band_max: null,
  frequency_rank: null,
  word_family: [],
  usage_note_en: null,
  usage_note_vi: null,
  status: 'DRAFT',
  source: 'Original',
  licence: 'CC0',
  reviewed_at: null,
  topics: [{ slug: 'environment', name_en: 'Environment' }],
  senses: [{ position: 1, definition_en: 'to become less strong', meaning_vi: 'giảm bớt', example_en: null, example_vi: null, collocations: [], synonyms: [], antonyms: [] }],
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  ...over,
})

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  setViewport(1440)
})
afterEach(() => {
  resetViewport()
  vi.unstubAllGlobals()
})

describe('word form logic', () => {
  it('validates required fields, band order and senses', () => {
    const e = validateWord(emptyWord())
    expect(Object.keys(e).sort()).toEqual(['headword', 'licence', 'pos', 'senses.0.definition_en', 'senses.0.meaning_vi', 'source'])
    const v = { ...emptyWord(), headword: 'a', pos: 'noun', source: 's', licence: 'l', band_min: '7', band_max: '6' }
    v.senses[0].definition_en = 'd'
    v.senses[0].meaning_vi = 'm'
    expect(Object.keys(validateWord(v))).toEqual(['band_max'])
  })
  it('builds the request body with nulls for empty optional fields', () => {
    const v = { ...emptyWord(), headword: ' abate ', pos: 'verb', source: 's', licence: 'l', topics: ['environment'], band_min: '6.5' }
    v.senses[0].definition_en = 'd'
    v.senses[0].meaning_vi = 'm'
    v.senses[0].synonyms = ['subside']
    expect(toBody(v)).toMatchObject({
      headword: 'abate',
      cefr: null,
      band_min: 6.5,
      band_max: null,
      ipa_uk: null,
      topics: ['environment'],
      senses: [{ definition_en: 'd', meaning_vi: 'm', example_en: null, synonyms: ['subside'], collocations: [], antonyms: [] }],
    })
  })
  it('adds tags without duplicates or empties', () => {
    expect(addTags(['a'], ' b, A ,, c')).toEqual(['a', 'b', 'c'])
  })
  it('offers only the transitions the API allows', () => {
    expect(statusActions('DRAFT').map((a) => a.to)).toEqual(['IN_REVIEW'])
    expect(statusActions('IN_REVIEW').map((a) => a.to)).toEqual(['PUBLISHED', 'DRAFT'])
    expect(statusActions('PUBLISHED').map((a) => a.to)).toEqual(['ARCHIVED', 'IN_REVIEW'])
    expect(statusActions('ARCHIVED').map((a) => a.to)).toEqual(['DRAFT'])
  })
  it('checks the import file type and size', () => {
    expect(checkImportFile({ name: 'a.csv', size: 10 })).toBeNull()
    expect(checkImportFile({ name: 'a.xlsx', size: 10 })).toBe('type')
    expect(checkImportFile({ name: 'a.csv', size: 3 * 1024 * 1024 })).toBe('size')
    expect(checkImportFile({ name: 'a.txt', size: 0 })).toBe('empty')
  })
})

describe('Admin words list', () => {
  it('lists words, filters by status and searches', async () => {
    const server = mockServer({
      ...admin,
      [`GET ${A}/words`]: () => ({ body: listOf([adminWord(), adminWord({ id: 'W2', headword: 'mitigate', status: 'PUBLISHED' })]) }),
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary')
    expect(await screen.findByRole('heading', { level: 1, name: 'Vocabulary' }, wait)).toBeInTheDocument()
    const link = await screen.findByRole('link', { name: 'abate' }, wait)
    expect(link).toHaveAttribute('href', '/admin/vocabulary/words/W1')
    // The status is text.
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Published').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Export CSV' })).toHaveAttribute('href', expect.stringContaining('/admin/vocabulary/export'))

    await user.selectOptions(screen.getByLabelText('Status'), 'PUBLISHED')
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('/words') && c.path.includes('status=PUBLISHED'))).toBe(true))
    await user.type(screen.getByRole('searchbox', { name: 'Search headwords' }), 'miti')
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('q=miti'))).toBe(true))
  })

  it('shows the empty state', async () => {
    mockServer({ ...admin, [`GET ${A}/words`]: { body: listOf([]) } })
    renderApp('/admin/vocabulary')
    expect(await screen.findByText('No words yet', undefined, wait)).toBeInTheDocument()
  })
})

describe('Admin word editor', () => {
  it('validates required fields before sending, then shows server errors per field', async () => {
    const server = mockServer({
      ...admin,
      [`GET ${A}/topics`]: topicsReply,
      [`POST ${A}/words`]: {
        status: 422,
        body: { message: 'Invalid', code: 'validation_failed', errors: { 'senses.0.definition_en': ['The definition is too vague.'], licence: ['Unknown licence.'] }, request_id: 'r1' },
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/words/new')
    const save = await screen.findByRole('button', { name: 'Save word' }, wait)
    await user.click(save)
    expect(await screen.findByText('Enter the headword.')).toBeInTheDocument()
    expect(screen.getByText('Enter the part of speech.')).toBeInTheDocument()
    expect(screen.getByText('Enter the English definition.')).toBeInTheDocument()
    expect(server.calls.some((c) => c.method === 'POST')).toBe(false)

    await user.type(screen.getByLabelText(/^Headword/), 'abate')
    await user.type(screen.getByLabelText(/^Part of speech/), 'verb')
    await user.type(screen.getByLabelText(/^Definition \(English\)/), 'to become less strong')
    await user.type(screen.getByLabelText(/^Meaning \(Vietnamese\)/), 'giảm bớt')
    await user.type(screen.getByLabelText(/^Source/), 'Original')
    await user.type(screen.getByLabelText(/^Licence/), 'CC0')
    await user.click(await screen.findByRole('checkbox', { name: 'Environment' }, wait))
    await user.click(save)
    await waitFor(() => expect(server.calls.some((c) => c.method === 'POST')).toBe(true))
    expect(server.calls.find((c) => c.method === 'POST')?.body).toMatchObject({ headword: 'abate', pos: 'verb', topics: ['environment'], source: 'Original', licence: 'CC0' })
    expect(await screen.findByText('The definition is too vague.', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Unknown licence.')).toBeInTheDocument()
    expect(screen.getByText('Could not save the word. Check the highlighted fields.')).toBeInTheDocument()
  })

  it('links to the existing word on a duplicate_word conflict', async () => {
    mockServer({
      ...admin,
      [`GET ${A}/topics`]: topicsReply,
      [`POST ${A}/words`]: { status: 409, body: { message: 'Duplicate', code: 'conflict', reason: 'duplicate_word', data: { id: 'W9' }, request_id: 'r2' } },
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/words/new')
    await screen.findByRole('button', { name: 'Save word' }, wait)
    await user.type(screen.getByLabelText(/^Headword/), 'abate')
    await user.type(screen.getByLabelText(/^Part of speech/), 'verb')
    await user.type(screen.getByLabelText(/^Definition \(English\)/), 'd')
    await user.type(screen.getByLabelText(/^Meaning \(Vietnamese\)/), 'm')
    await user.type(screen.getByLabelText(/^Source/), 's')
    await user.type(screen.getByLabelText(/^Licence/), 'l')
    await user.click(screen.getByRole('button', { name: 'Save word' }))
    const link = await screen.findByRole('link', { name: 'Open the existing word' }, wait)
    expect(link).toHaveAttribute('href', '/admin/vocabulary/words/W9')
  })

  it('adds, reorders and removes meanings, and edits tag lists', async () => {
    mockServer({ ...admin, [`GET ${A}/topics`]: topicsReply })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/words/new')
    await screen.findByRole('button', { name: 'Save word' }, wait)
    await user.click(screen.getByRole('button', { name: 'Add meaning' }))
    expect(screen.getByRole('heading', { level: 3, name: 'Meaning 2' })).toBeInTheDocument()
    const defs = screen.getAllByLabelText(/^Definition \(English\)/)
    await user.type(defs[1], 'second')
    await user.click(screen.getByRole('button', { name: 'Move meaning 2 up' }))
    expect(screen.getAllByLabelText(/^Definition \(English\)/)[0]).toHaveValue('second')

    const synonyms = screen.getAllByLabelText('Synonyms')[0]
    await user.type(synonyms, 'subside{Enter}fade,')
    const list = screen.getByRole('list', { name: 'Synonyms' })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['subside', 'fade'])
    await user.click(within(list).getByRole('button', { name: 'Remove subside' }))
    expect(within(screen.getByRole('list', { name: 'Synonyms' })).getAllByRole('listitem')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Remove meaning 1' }))
    expect(screen.queryByRole('heading', { level: 3, name: 'Meaning 2' })).toBeNull()
  })

  it('runs status transitions with the status endpoint', async () => {
    let status: AdminWord['status'] = 'DRAFT'
    const server = mockServer({
      ...admin,
      [`GET ${A}/topics`]: topicsReply,
      [`GET ${A}/words/W1`]: () => ({ body: { data: adminWord({ status }) } }),
      [`POST ${A}/words/W1/status`]: (_url, init) => {
        status = JSON.parse(String(init?.body)).status
        return { body: { data: adminWord({ status }) } }
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/words/W1')
    await user.click(await screen.findByRole('button', { name: 'Submit for review' }, wait))
    await waitFor(() => expect(server.calls.find((c) => c.path.endsWith('/status'))?.body).toEqual({ status: 'IN_REVIEW' }))
    expect(await screen.findByRole('button', { name: 'Publish' }, wait)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back to draft' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(server.calls.filter((c) => c.path.endsWith('/status')).at(-1)?.body).toEqual({ status: 'PUBLISHED' }))
    expect(await screen.findByRole('button', { name: 'Archive' }, wait)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Archive' }))
    expect(await screen.findByRole('button', { name: 'Back to draft' }, wait)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull()
  })

  it('shows the per-field errors of word_not_publishable', async () => {
    mockServer({
      ...admin,
      [`GET ${A}/topics`]: topicsReply,
      [`GET ${A}/words/W1`]: { body: { data: adminWord({ status: 'IN_REVIEW' }) } },
      [`POST ${A}/words/W1/status`]: {
        status: 422,
        body: {
          message: 'Not publishable',
          code: 'validation_failed',
          reason: 'word_not_publishable',
          errors: { senses: ['At least one example is required.'], topics: ['Choose at least one topic.'] },
          request_id: 'r3',
        },
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/words/W1')
    await user.click(await screen.findByRole('button', { name: 'Publish' }, wait))
    expect(await screen.findByText('This word cannot be published yet', undefined, wait)).toBeInTheDocument()
    expect(screen.getAllByText('At least one example is required.').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Choose at least one topic.').length).toBeGreaterThan(0)
  })

  it('disables status actions while there are unsaved changes', async () => {
    mockServer({ ...admin, [`GET ${A}/topics`]: topicsReply, [`GET ${A}/words/W1`]: { body: { data: adminWord() } } })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/words/W1')
    const submit = await screen.findByRole('button', { name: 'Submit for review' }, wait)
    expect(submit).toBeEnabled()
    await user.type(screen.getByLabelText(/^Headword/), 'x')
    expect(submit).toBeDisabled()
    expect(screen.getByText('Save your changes before changing the status.')).toBeInTheDocument()
  })
})

describe('Admin topics', () => {
  it('creates a topic and shows the topic_in_use message when deleting', async () => {
    const server = mockServer({
      ...admin,
      [`GET ${A}/topics`]: topicsReply,
      [`POST ${A}/topics`]: { status: 201, body: { data: { ...topicRow, id: 2, slug: 'health' } } },
      [`DELETE ${A}/topics/1`]: { status: 409, body: { message: 'In use', code: 'conflict', reason: 'topic_in_use', request_id: 'r4' } },
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/topics')
    expect(await screen.findByText('Môi trường', undefined, wait)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'New topic' }))
    const dialog = await screen.findByRole('dialog', { name: 'New topic' })
    await user.click(within(dialog).getByRole('button', { name: 'Save topic' }))
    expect(await within(dialog).findByText('Use 1 to 60 lower-case letters, numbers or hyphens.')).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText(/^Slug/), 'health')
    await user.type(within(dialog).getByLabelText(/^Name \(English\)/), 'Health')
    await user.type(within(dialog).getByLabelText(/^Name \(Vietnamese\)/), 'Sức khỏe')
    await user.click(within(dialog).getByRole('button', { name: 'Save topic' }))
    await waitFor(() => expect(server.calls.find((c) => c.method === 'POST')?.body).toEqual({ slug: 'health', name_en: 'Health', name_vi: 'Sức khỏe', position: 0 }))

    const rowActions = await screen.findAllByRole('button', { name: /Row actions|Actions/ })
    await user.click(rowActions[0])
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete this topic?' })
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('This topic is used by words and cannot be deleted.', undefined, wait)).toBeInTheDocument()
  })
})

describe('Admin decks', () => {
  const deck = (over: Partial<AdminDeck> = {}): AdminDeck => ({
    id: 'D1',
    title: 'Environment core',
    description: null,
    topic: 'environment',
    level: 'B2',
    position: 0,
    status: 'DRAFT',
    words_count: 1,
    cover_url: null,
    words: [{ position: 1, word_id: 'W1', headword: 'abate', pos: 'verb', status: 'PUBLISHED' }],
    ...over,
  })

  it('lists decks and creates one', async () => {
    const server = mockServer({
      ...admin,
      [`GET ${A}/topics`]: topicsReply,
      [`GET ${A}/decks`]: { body: listOf([deck()]) },
      [`POST ${A}/decks`]: { status: 201, body: { data: deck({ id: 'D5', title: 'New one' }) } },
      [`GET ${A}/decks/D5`]: { body: { data: deck({ id: 'D5', title: 'New one', words: [] }) } },
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/decks')
    expect(await screen.findByRole('link', { name: 'Environment core' }, wait)).toHaveAttribute('href', '/admin/vocabulary/decks/D1')
    await user.click(screen.getByRole('button', { name: 'New deck' }))
    const dialog = await screen.findByRole('dialog', { name: 'New system deck' })
    await user.click(within(dialog).getByRole('button', { name: 'Create deck' }))
    expect(await within(dialog).findByText('Enter a deck title.')).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText(/^Title/), 'New one')
    await user.click(within(dialog).getByRole('button', { name: 'Create deck' }))
    await waitFor(() => expect(server.calls.find((c) => c.method === 'POST')?.body).toMatchObject({ title: 'New one', topic: null, level: null }))
    expect(await screen.findByRole('heading', { level: 1, name: 'New one' }, wait)).toBeInTheDocument()
  })

  it('adds and removes words and publishes the deck', async () => {
    let current = deck()
    const server = mockServer({
      ...admin,
      [`GET ${A}/topics`]: topicsReply,
      [`GET ${A}/decks/D1`]: () => ({ body: { data: current } }),
      [`GET ${A}/words`]: { body: listOf([adminWord({ id: 'W2', headword: 'mitigate', status: 'PUBLISHED' })]) },
      [`PUT ${A}/decks/D1/words/W2`]: () => {
        current = deck({ words: [...(current.words ?? []), { position: 2, word_id: 'W2', headword: 'mitigate', pos: 'verb', status: 'PUBLISHED' }] })
        return { status: 204 }
      },
      [`DELETE ${A}/decks/D1/words/W1`]: () => {
        current = deck({ words: (current.words ?? []).filter((w) => w.word_id !== 'W1') })
        return { status: 204 }
      },
      [`POST ${A}/decks/D1/status`]: () => {
        current = deck({ status: 'PUBLISHED' })
        return { body: { data: current } }
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/decks/D1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Environment core' }, wait)).toBeInTheDocument()
    await user.type(screen.getByRole('searchbox', { name: 'Find a word to add' }), 'miti')
    await user.click(await screen.findByRole('button', { name: 'Add mitigate' }, wait))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'PUT' && c.path.endsWith('/words/W2'))).toBe(true))
    await user.click(await screen.findByRole('button', { name: 'Remove abate' }, wait))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/words/W1'))).toBe(true))
    await user.click(screen.getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(server.calls.find((c) => c.path.endsWith('/status'))?.body).toEqual({ status: 'PUBLISHED' }))
    expect(await screen.findByRole('button', { name: 'Archive' }, wait)).toBeInTheDocument()
  })
})

describe('Admin CSV import', () => {
  const report = (over: Partial<ImportReport> = {}): ImportReport => ({
    dry_run: true,
    rows_total: 3,
    rows_with_errors: 1,
    words_total: 2,
    words_valid: 1,
    words_created: 0,
    words_published: 0,
    words_duplicate: 0,
    words_skipped: 1,
    rows: [
      { line: 2, headword: 'abate', pos: 'verb', status: 'ok', errors: [] },
      { line: 3, headword: 'bad', pos: 'noun', status: 'error', errors: ['meaning_vi is required.'] },
      { line: 4, headword: 'bad', pos: 'noun', status: 'skipped', errors: [] },
    ],
    ...over,
  })
  const csv = () => new File(['headword,pos\n'], 'words.csv', { type: 'text/csv' })

  it('rejects a wrong file type and documents the columns', async () => {
    mockServer({ ...admin })
    const user = userEvent.setup({ applyAccept: false })
    renderApp('/admin/vocabulary/import')
    const input = await screen.findByLabelText('CSV file', undefined, wait)
    expect(screen.getByText('CSV or TXT, UTF-8, up to 2 MB and 2000 data rows.')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'CSV columns' }).textContent).toContain('headword')
    expect(screen.getByRole('link', { name: 'Export CSV' })).toBeInTheDocument()
    await user.upload(input, new File(['x'], 'words.xlsx'))
    expect(await screen.findByText('Choose a .csv or .txt file.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check only (dry run)' })).toBeDisabled()
  })

  it('runs a dry run, renders the per-row report and only then allows the import', async () => {
    const server = mockServer({
      ...admin,
      [`POST ${A}/imports`]: (_url, init) => {
        const dry = (init!.body as FormData).get('dry_run') === '1'
        return dry ? { body: { data: report() } } : { status: 201, body: { data: report({ dry_run: false, words_created: 1, words_valid: 1 }) } }
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/import')
    const input = await screen.findByLabelText('CSV file', undefined, wait)
    const importButton = screen.getByRole('button', { name: 'Import' })
    expect(importButton).toBeDisabled()
    await user.upload(input, csv())
    expect(importButton).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Check only (dry run)' }))

    expect(await screen.findByRole('heading', { level: 2, name: 'Check result' }, wait)).toBeInTheDocument()
    expect(server.calls.find((c) => c.path.endsWith('/imports'))?.body).toMatchObject({ dry_run: '1' })
    const table = screen.getByRole('table', { name: 'Import report by row' })
    expect(within(table).getByText('meaning_vi is required.')).toBeInTheDocument()
    expect(within(table).queryByRole('columnheader', { name: 'Warnings' })).toBeNull()
    // Line numbers and text statuses.
    expect(within(table).getByText('2')).toBeInTheDocument()
    expect(within(table).getByText('Error')).toBeInTheDocument()
    expect(within(table).getByText('Skipped')).toBeInTheDocument()
    expect(screen.getByText(/Errors found\. 1 words are valid/)).toBeInTheDocument()
    expect(importButton).toBeEnabled()

    await user.click(importButton)
    expect(await screen.findByRole('heading', { level: 2, name: 'Import result' }, wait)).toBeInTheDocument()
    expect(server.calls.filter((c) => c.path.endsWith('/imports')).at(-1)?.body).toMatchObject({ dry_run: '0' })
    expect(screen.getByText('1 words imported as drafts.')).toBeInTheDocument()
  })

  it('shows the message of an invalid header', async () => {
    mockServer({
      ...admin,
      [`POST ${A}/imports`]: {
        status: 422,
        body: { message: 'Invalid', code: 'validation_failed', reason: 'invalid_header', errors: { file: ['Unknown column x.'] }, request_id: 'r5' },
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/import')
    await user.upload(await screen.findByLabelText('CSV file', undefined, wait), csv())
    await user.click(screen.getByRole('button', { name: 'Check only (dry run)' }))
    expect(await screen.findByText('The header row has missing or unknown columns. Use the column list below.', undefined, wait)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
  })
})
