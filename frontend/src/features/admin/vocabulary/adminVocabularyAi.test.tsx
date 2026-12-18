import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AdminTopic } from '../../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../../test/authHelpers'
import { polyfillDialog, setViewport } from '../../../test/helpers'
import { renderApp } from '../../../test/renderApp'
import { resetThrottlesForTests } from '../../auth/throttle'

const wait = { timeout: 10000 }
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }
const A = '/api/v1/admin/vocabulary'
const PAGE = '/admin/vocabulary/topics/education-learning'
const meta = { requested: 3, dropped: { invalid: 0, duplicate: 0 }, provider: 'fake', model: 'm' }

const topic = (): AdminTopic => ({
  id: 'education-learning', name: 'Education & Learning', name_vi: 'Giáo dục', revision: 'r1',
  levels: [
    { name: 'Basic', band_range: '3.0–4.5', words: [] },
    { name: 'Fundamental', band_range: '5.0–6.0', words: [] },
    { name: 'Advanced', band_range: '6.5–8.0', words: [] },
  ],
})
const topicRoutes = { ...admin, [`GET ${A}/topics/education-learning`]: { body: { data: topic() } } }
const listRoutes = { ...admin, [`GET ${A}/topics`]: { body: { data: [] } } }

const draftWord = (word: string, over: Record<string, unknown> = {}) => ({
  level: 'Basic', word, part_of_speech: 'noun', ipa_uk: null, vietnamese_meaning: `nghĩa ${word}`, english_definition: `about ${word}`,
  examples: [`The ${word} is here.`], duplicate_of: null, ...over,
})
const wordsDraft = (drafts: unknown[]) => ({ [`POST ${A}/ai/words/draft`]: { body: { data: { ...meta, drafts } } } })
const err = (status: number, reason: string, extra: Record<string, unknown> = {}) => ({ status, body: { message: 'x', code: 'x', reason, request_id: 'r', ...extra } })

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  setViewport(1440)
})

async function openWords(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Add words with AI' }, wait))
  const dialog = await screen.findByRole('dialog', { name: 'Add words with AI' })
  await user.click(within(dialog).getByRole('button', { name: 'Generate' }))
  return dialog
}

describe('Admin vocabulary: add a topic', () => {
  it('checks the form, suggests the slug from the name and creates the topic', async () => {
    const server = mockServer({ ...listRoutes, [`POST ${A}/topics`]: { status: 201, body: { data: { id: 'travel-tourism', name: 'Travel & Tourism', name_vi: 'Du lịch', words_count: 0, levels: [] } } } })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary')
    await user.click(await screen.findByRole('button', { name: 'Add topic' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Add a topic' })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(within(dialog).getAllByText('This field is required.')).toHaveLength(3)
    expect(server.calls.some((c) => c.method === 'POST')).toBe(false)

    fireEvent.change(within(dialog).getByLabelText(/^Name \(English\)/), { target: { value: 'Travel & Tourism' } })
    expect(within(dialog).getByLabelText(/^Slug/)).toHaveValue('travel-tourism')
    fireEvent.change(within(dialog).getByLabelText(/^Name \(Vietnamese\)/), { target: { value: 'Du lịch' } })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add a topic' })).toBeNull(), wait)
    expect(server.calls.find((c) => c.method === 'POST')?.body).toEqual({ slug: 'travel-tourism', name: 'Travel & Tourism', name_vi: 'Du lịch' })
  }, 20000)

  it('shows the server error on the slug', async () => {
    mockServer({ ...listRoutes, [`POST ${A}/topics`]: { status: 422, body: { message: 'Invalid', errors: { slug: ['This slug is already taken.'] }, request_id: 'r' } } })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary')
    await user.click(await screen.findByRole('button', { name: 'Add topic' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Add a topic' })
    fireEvent.change(within(dialog).getByLabelText(/^Name \(English\)/), { target: { value: 'Travel' } })
    fireEvent.change(within(dialog).getByLabelText(/^Name \(Vietnamese\)/), { target: { value: 'Du lịch' } })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('This slug is already taken.', undefined, wait)).toBeInTheDocument()
  }, 20000)
})

describe('Admin vocabulary: topics with AI', () => {
  it('edits the drafts and saves the selected ones, reporting each failure', async () => {
    let n = 0
    const server = mockServer({
      ...listRoutes,
      [`POST ${A}/ai/topics/draft`]: { body: { data: { ...meta, drafts: [
        { slug: 'travel', name: 'Travel', name_vi: 'Du lịch' },
        { slug: 'food', name: 'Food', name_vi: 'Ẩm thực' },
        { slug: 'sport', name: 'Sport', name_vi: 'Thể thao' },
      ] } } },
      [`POST ${A}/topics`]: () => (n++ === 0
        ? { status: 201, body: { data: { id: 'travel-trips', name: 'Travel', name_vi: 'Du lịch', words_count: 0, levels: [] } } }
        : { status: 422, body: { message: 'Invalid', errors: { slug: ['This slug is already taken.'] }, request_id: 'r' } }),
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary')
    await user.click(await screen.findByRole('button', { name: 'Suggest topics with AI' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Suggest topics with AI' })
    expect(within(dialog).getByText(/can contain mistakes/)).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText(/^Theme/), { target: { value: 'Daily life' } })
    await user.click(within(dialog).getByRole('button', { name: 'Generate' }))
    const drafts = await within(dialog).findAllByRole('group', { name: /Topic draft/ }, wait)
    expect(drafts).toHaveLength(3)
    expect(server.calls.find((c) => c.path.endsWith('/ai/topics/draft'))?.body).toEqual({ theme: 'Daily life', count: 5 })

    fireEvent.change(within(drafts[0]).getByLabelText(/^Slug/), { target: { value: 'travel-trips' } })
    await user.click(within(drafts[2]).getByRole('checkbox'))
    await user.click(within(dialog).getByRole('button', { name: 'Save 2 selected' }))
    expect(await within(dialog).findByText('Topics saved: 1. Failed: 1.', undefined, wait)).toBeInTheDocument()
    expect(within(drafts[0]).getByText('Saved.')).toBeInTheDocument()
    expect(within(drafts[1]).getByText('This slug is already taken.')).toBeInTheDocument()
    expect(server.calls.filter((c) => c.method === 'POST' && c.path === `${A}/topics`).map((c) => c.body)).toEqual([
      { slug: 'travel-trips', name: 'Travel', name_vi: 'Du lịch' },
      { slug: 'food', name: 'Food', name_vi: 'Ẩm thực' },
    ])
  }, 30000)
})

describe('Admin vocabulary: words with AI', () => {
  it('flags duplicates, sends only the selected drafts and reports created and skipped words', async () => {
    const server = mockServer({
      ...topicRoutes,
      ...wordsDraft([
        draftWord('school'),
        draftWord('pupil', { duplicate_of: { id: 'W7', word: 'pupil', part_of_speech: 'noun', topic: 'Family' } }),
        draftWord('thesis', { level: 'Advanced', ipa_uk: '/ˈθiːsɪs/' }),
      ]),
      [`POST ${A}/topics/education-learning/words/bulk`]: { status: 201, body: { data: { created: [{ index: 0, id: 'W1', word: 'school' }], skipped: [{ index: 1, word: 'thesis', reason: 'duplicate_word', message: 'Already in this topic.' }] } } },
    })
    const user = userEvent.setup()
    renderApp(PAGE)
    const dialog = await openWords(user)
    const drafts = await within(dialog).findAllByRole('group', { name: /Word draft/ }, wait)
    expect(drafts).toHaveLength(3)
    expect(server.calls.find((c) => c.path.endsWith('/ai/words/draft'))?.body).toEqual({ topic_slug: 'education-learning', count: 10 })
    expect(within(drafts[1]).getByText(/already exists as "pupil" \(noun\) in Family/)).toBeInTheDocument()
    expect(within(drafts[0]).getByRole('checkbox', { name: 'Include' })).toBeChecked()
    expect(within(drafts[1]).getByRole('checkbox', { name: 'Include' })).not.toBeChecked()

    fireEvent.change(within(drafts[0]).getByLabelText(/^Vietnamese meaning/), { target: { value: 'trường học' } })
    expect(within(dialog).getByRole('button', { name: 'Save 2 selected' })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save 2 selected' }))
    expect(await within(dialog).findByText('Words saved: 1. Skipped: 1.', undefined, wait)).toBeInTheDocument()
    expect(within(drafts[2]).getByText('Already in this topic.')).toBeInTheDocument()

    const body = server.calls.find((c) => c.path.endsWith('/words/bulk'))?.body as { words: Record<string, unknown>[] }
    expect(body.words.map((w) => w.word)).toEqual(['school', 'thesis'])
    expect(body.words[0]).toEqual({ level: 'Basic', word: 'school', part_of_speech: 'noun', ipa_uk: null, vietnamese_meaning: 'trường học', english_definition: 'about school', examples: ['The school is here.'] })
    expect(body.words.some((w) => 'duplicate_of' in w)).toBe(false)
  }, 30000)

  it('sends nothing when a selected draft is incomplete', async () => {
    const server = mockServer({ ...topicRoutes, ...wordsDraft([draftWord('school', { examples: [] })]) })
    const user = userEvent.setup()
    renderApp(PAGE)
    const dialog = await openWords(user)
    await within(dialog).findAllByRole('group', { name: /Word draft/ }, wait)
    await user.click(within(dialog).getByRole('button', { name: 'Save 1 selected' }))
    expect(within(dialog).getByText('This field is required.')).toBeInTheDocument()
    expect(server.calls.some((c) => c.path.endsWith('/words/bulk'))).toBe(false)
  }, 20000)

  it('puts a 422 on the row and field it is about', async () => {
    mockServer({
      ...topicRoutes,
      ...wordsDraft([draftWord('school'), draftWord('pupil')]),
      [`POST ${A}/topics/education-learning/words/bulk`]: { status: 422, body: { message: 'Invalid', errors: { 'words.1.part_of_speech': ['The part of speech is too long.'] }, request_id: 'r' } },
    })
    const user = userEvent.setup()
    renderApp(PAGE)
    const dialog = await openWords(user)
    const drafts = await within(dialog).findAllByRole('group', { name: /Word draft/ }, wait)
    await user.click(within(dialog).getByRole('button', { name: 'Save 2 selected' }))
    expect(await within(drafts[1]).findByText('The part of speech is too long.', undefined, wait)).toBeInTheDocument()
    expect(within(drafts[0]).queryByText('The part of speech is too long.')).toBeNull()
  }, 20000)

  it.each([
    [503, 'ai_disabled', /switched off/, true],
    [422, 'provider_not_configured', /not configured/, true],
    [502, 'invalid_output', /could not be read/, false],
  ])('explains the AI error %s %s', async (status, reason, text, link) => {
    mockServer({ ...topicRoutes, [`POST ${A}/ai/words/draft`]: err(status, reason) })
    const user = userEvent.setup()
    renderApp(PAGE)
    const dialog = await openWords(user)
    expect(await within(dialog).findByText(text, undefined, wait)).toBeInTheDocument()
    const settings = within(dialog).queryByRole('link', { name: 'Open the AI settings' })
    if (link) expect(settings).toHaveAttribute('href', '/admin/ai-settings')
    else expect(settings).toBeNull()
  }, 20000)

  it('shows the provider diagnostics as plain text', async () => {
    mockServer({ ...topicRoutes, [`POST ${A}/ai/words/draft`]: err(422, 'provider_rejected', { detail: { http_status: 403, vendor_code: 'PERMISSION_DENIED', message: '<b>bad</b> key', keys_tried: 2 } }) })
    const user = userEvent.setup()
    renderApp(PAGE)
    const dialog = await openWords(user)
    const detail = await within(dialog).findByLabelText('Details', undefined, wait)
    expect(detail).toHaveTextContent('HTTP 403 · PERMISSION_DENIED · 2 key(s) tried')
    expect(detail).toHaveTextContent('<b>bad</b> key')
    expect(detail.querySelector('b')).toBeNull()
  }, 20000)

  it('warns before closing drafts that are not saved, but not once they are', async () => {
    mockServer({
      ...topicRoutes,
      ...wordsDraft([draftWord('school')]),
      [`POST ${A}/topics/education-learning/words/bulk`]: { status: 201, body: { data: { created: [{ index: 0, id: 'W1', word: 'school' }], skipped: [] } } },
    })
    const user = userEvent.setup()
    renderApp(PAGE)
    const dialog = await openWords(user)
    await within(dialog).findAllByRole('group', { name: /Word draft/ }, wait)
    await user.click(within(dialog).getAllByRole('button', { name: 'Close' }).at(-1)!)
    const confirm = await screen.findByRole('alertdialog')
    expect(within(confirm).getByText('Close without saving?')).toBeInTheDocument()
    await user.click(within(confirm).getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByRole('dialog', { name: 'Add words with AI' })).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Save 1 selected' }))
    await within(dialog).findByText('Words saved: 1. Skipped: 0.', undefined, wait)
    await user.click(within(dialog).getAllByRole('button', { name: 'Close' }).at(-1)!)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add words with AI' })).toBeNull(), wait)
    expect(screen.queryByRole('alertdialog')).toBeNull()
  }, 30000)
})
