import { useEffect, useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { AdminTopic, AdminWord } from '../../../api'
import { ToastProvider } from '../../../components/ui/Toast'
import { makeUser, mockServer, setXsrfCookie } from '../../../test/authHelpers'
import { polyfillDialog, setViewport } from '../../../test/helpers'
import { renderApp } from '../../../test/renderApp'
import { resetThrottlesForTests } from '../../auth/throttle'
import { TopicJsonEditor } from './TopicJsonEditor'
import { locate, parseTopicJson, topicToJson } from './topicJson'

const wait = { timeout: 10000 }
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }
const A = '/api/v1/admin/vocabulary'
const PAGE = '/admin/vocabulary/topics/education-learning'

const word = (id: string, text: string): AdminWord => ({
  id, word: text, part_of_speech: 'noun', ipa_uk: null, vietnamese_meaning: `nghĩa ${text}`, english_definition: `about ${text}`, examples: [`The ${text} is here.`, `My ${text}.`],
})
const topic = (): AdminTopic => ({
  id: 'education-learning', name: 'Education & Learning', name_vi: 'Giáo dục & Học tập', revision: 'r1',
  levels: [
    { name: 'Basic', band_range: '3.0–4.5', words: [word('W1', 'school'), word('W2', 'pupil')] },
    { name: 'Fundamental', band_range: '5.0–6.0', words: [] },
    { name: 'Advanced', band_range: '6.5–8.0', words: [word('W3', 'thesis')] },
  ],
})
const routes = { ...admin, [`GET ${A}/topics/education-learning`]: { body: { data: topic() } } }

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  setViewport(1440)
})

/** The editor alone, with a way to hand it a newer topic. */
function renderEditor(first: ReactNode) {
  let set: (n: ReactNode) => void = () => {}
  function Host() {
    const [node, setNode] = useState(first)
    useEffect(() => {
      set = setNode
    }, [])
    return node
  }
  const router = createMemoryRouter([{ path: '/', element: <Host /> }])
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  )
  return { update: (n: ReactNode) => act(() => set(n)) }
}

describe('topic JSON', () => {
  it('reads one topic, or this topic out of a whole vocabulary file', () => {
    const own = parseTopicJson(topicToJson(topic()), 'education-learning')
    expect(own).toEqual({ id: 'education-learning', levels: topic().levels })
    expect(topicToJson(topic())).not.toContain('r1')
    expect(parseTopicJson(JSON.stringify({ title: 'x', topics: [{ id: 'other', levels: [] }, topic()] }), 'education-learning')).toEqual(own)
    expect(parseTopicJson('{"levels": []}', 'a')).toEqual({ id: 'a', levels: [] })
  })

  it.each([
    ['{', 'invalid'],
    ['[]', 'shape'],
    ['{"id":"a"}', 'shape'],
    ['{"id":"b","levels":[]}', 'otherTopic'],
    ['{"topics":[{"id":"b","levels":[]}]}', 'noTopic'],
  ])('refuses %s', (text, key) => {
    expect(parseTopicJson(text, 'a')).toMatchObject({ problem: { key: `admin.vocabulary.json.${key}` } })
  })

  it('finds the row a server message is about', () => {
    expect(locate('levels.2.words.0.examples.1', topic().levels)).toEqual({ level: 'Advanced', row: 1, word: 'thesis' })
    expect(locate('levels.7.name', [])).toEqual({ level: '#8', row: null, word: null })
    expect(locate('revision', [])).toBeNull()
  })
})

describe('Admin vocabulary', () => {
  it('lists the fixed topics with their word counts and no way to add or delete one', async () => {
    const { levels, ...head } = topic()
    mockServer({ ...admin, [`GET ${A}/topics`]: { body: { data: [{ ...head, words_count: 3, levels: levels.map((l) => ({ ...l, words_count: l.words.length })) }] } } })
    renderApp('/admin/vocabulary')
    expect(await screen.findByRole('link', { name: 'Education & Learning' }, wait)).toHaveAttribute('href', PAGE)
    const row = screen.getByRole('row', { name: /Education & Learning/ })
    expect(within(row).getAllByRole('cell').map((c) => c.textContent).slice(-4)).toEqual(['2', '0', '1', '3'])
    expect(within(screen.getByRole('main')).queryByRole('button', { name: /new|add|delete/i })).toBeNull()
  })

  it('adds a word to the open level after checking the required fields', async () => {
    const server = mockServer({ ...routes, [`POST ${A}/topics/education-learning/words`]: { status: 201, body: { data: word('W9', 'teacher') } } })
    const user = userEvent.setup()
    renderApp(`${PAGE}?tab=fundamental`)
    await user.click((await screen.findAllByRole('button', { name: 'Add word' }, wait))[0])
    const dialog = await screen.findByRole('dialog', { name: 'Add a word' })
    expect(within(dialog).getByLabelText(/^Level/)).toHaveValue('Fundamental')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(within(dialog).getAllByText('This field is required.')).toHaveLength(5)
    expect(server.calls.some((c) => c.method === 'POST')).toBe(false)

    const type = (label: RegExp, value: string) => fireEvent.change(within(dialog).getByLabelText(label), { target: { value } })
    type(/^Word/, ' teacher ')
    type(/^Part of speech/, 'noun')
    type(/^Vietnamese meaning/, 'giáo viên')
    type(/^English definition/, 'a person who teaches')
    type(/^Example 2/, 'The teacher is kind.')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add a word' })).toBeNull(), wait)
    expect(server.calls.find((c) => c.method === 'POST')?.body).toEqual({
      level: 'Fundamental', word: 'teacher', part_of_speech: 'noun', ipa_uk: null, vietnamese_meaning: 'giáo viên', english_definition: 'a person who teaches', examples: ['The teacher is kind.'],
    })
  }, 20000)

  it('edits and deletes a word, showing what the server refuses', async () => {
    const server = mockServer({
      ...routes,
      [`PUT ${A}/words/W1`]: { status: 422, body: { message: 'Invalid', reason: 'duplicate_word', errors: { word: ['"pupil" (noun) already exists in Education & Learning.'] }, request_id: 'r' } },
      [`DELETE ${A}/words/W1`]: { status: 204 },
    })
    const user = userEvent.setup()
    renderApp(PAGE)
    const row = async () => screen.findByRole('row', { name: /school/ }, wait)
    const choose = async (name: string) => {
      const direct = within(await row()).queryByRole('button', { name: new RegExp(`^${name}`) })
      if (direct) return user.click(direct)
      await user.click(within(await row()).getByRole('button'))
      return user.click(await screen.findByRole('menuitem', { name }))
    }
    await choose('Edit')
    const dialog = await screen.findByRole('dialog', { name: 'Edit the word' })
    expect(within(dialog).getByLabelText(/^Example 1/)).toHaveValue('The school is here.')
    fireEvent.change(within(dialog).getByLabelText(/^Word/), { target: { value: 'pupil' } })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText(/already exists in Education/, undefined, wait)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await choose('Delete')
    const confirm = await screen.findByRole('alertdialog')
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'DELETE')).toBe(true), wait)
  }, 20000)

  it('checks JSON first, lists the changes and then saves them', async () => {
    let puts = 0
    const server = mockServer({ ...routes, [`PUT ${A}/topics/education-learning`]: () => {
      const report = { added: ['teacher'], updated: [], deleted: ['pupil', 'thesis'], unchanged: 1 }
      return { body: { data: puts++ ? { ...report, topic: { ...topic(), revision: 'r2', levels: [{ name: 'Basic', band_range: '3.0–4.5', words: [word('W1', 'school')] }] } } : report } }
    } })
    const user = userEvent.setup()
    renderApp(`${PAGE}?tab=json`)
    const area = await screen.findByLabelText(/^Words of this topic as JSON/, undefined, wait)
    expect(JSON.parse((area as HTMLTextAreaElement).value).levels[0].words[0]).toEqual(word('W1', 'school'))

    fireEvent.change(area, { target: { value: '{ oops' } })
    await user.click(screen.getByRole('button', { name: 'Check the changes' }))
    expect(await screen.findByText(/This is not valid JSON/)).toBeInTheDocument()
    expect(server.calls.some((c) => c.method === 'PUT')).toBe(false)

    const levels = [{ name: 'Basic', words: [word('W1', 'school')] }]
    fireEvent.change(area, { target: { value: JSON.stringify({ levels }) } })
    expect(screen.queryByRole('button', { name: 'Save the changes' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Check the changes' }))
    expect(await screen.findByText('Deleted (2):', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText(/pupil, thesis/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save the changes' }))
    await waitFor(() => expect(server.calls.filter((c) => c.method === 'PUT').map((c) => c.body)).toEqual([
      { id: 'education-learning', levels, revision: 'r1', dry_run: true },
      { id: 'education-learning', levels, revision: 'r1', dry_run: false },
    ]), wait)

    // The editor goes on from what was stored, and a further edit needs a new check.
    await waitFor(() => expect((area as HTMLTextAreaElement).value).not.toContain('pupil'), wait)
    fireEvent.change(area, { target: { value: '{"levels": []}' } })
    expect(screen.queryByRole('button', { name: 'Save the changes' })).toBeNull()
  }, 20000)

  it('keeps what was typed when a newer version of the topic arrives', async () => {
    const next = { ...topic(), revision: 'r2', name: 'Newer name' }
    const ui = (data: AdminTopic) => <TopicJsonEditor topic={data} />
    mockServer(admin)
    const { update } = renderEditor(ui(topic()))
    const area = screen.getByLabelText(/^Words of this topic as JSON/)
    update(ui(next))
    expect((area as HTMLTextAreaElement).value).toContain('Newer name')
    fireEvent.change(area, { target: { value: 'my text' } })
    update(ui({ ...topic(), revision: 'r3' }))
    expect(area).toHaveValue('my text')
  })

  it('names the word of each JSON problem, and says when the topic was changed by someone else', async () => {
    let stale = false
    mockServer({
      ...routes,
      [`PUT ${A}/topics/education-learning`]: () =>
        stale
          ? { status: 409, body: { message: 'Changed', reason: 'stale', request_id: 'r' } }
          : { status: 422, body: { message: 'Invalid', errors: { 'levels.2.words.0.examples': ['The levels.2.words.0.examples field is required.'] }, request_id: 'r' } },
    })
    const user = userEvent.setup()
    renderApp(`${PAGE}?tab=json`)
    await user.click(await screen.findByRole('button', { name: 'Check the changes' }, wait))
    expect(await screen.findByText('Advanced, word 1 (thesis): The examples field is required.', undefined, wait)).toBeInTheDocument()
    stale = true
    await user.click(screen.getByRole('button', { name: 'Check the changes' }))
    expect(await screen.findByText(/Someone changed this topic/, undefined, wait)).toBeInTheDocument()
  }, 20000)

  it('says when a topic does not exist', async () => {
    mockServer({ ...admin, [`GET ${A}/topics/nope`]: { status: 404, body: { message: 'Not found', request_id: 'r' } } })
    renderApp('/admin/vocabulary/topics/nope')
    expect(await screen.findByText('This topic does not exist.', undefined, wait)).toBeInTheDocument()
  })
})
