import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'

const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }
const wait = { timeout: 5000 }
const NOW = '2026-12-02T10:00:00+00:00'
const page = (data: unknown[], extra: Record<string, unknown> = {}) => ({
  data,
  links: {},
  meta: { current_page: 1, per_page: 15, total: data.length, last_page: 1, ...extra },
})

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  // jsdom has no object URLs; the authorized media preview creates one from the Blob.
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() }))
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const groupRow = (over: Record<string, unknown> = {}) => ({
  id: 'G1',
  lineage_id: 'L1',
  revision: 1,
  skill: 'READING',
  module: 'ACADEMIC',
  question_type: 'MULTIPLE_CHOICE_SINGLE',
  passage_id: null,
  passage: null,
  title: 'Capital cities',
  instruction: null,
  payload: [],
  scoring_mode: 'ORDERED',
  status: 'READY',
  is_frozen: false,
  frozen_at: null,
  source: 'Course team',
  original_content_confirmed_at: NOW,
  questions_count: 1,
  questions: [
    {
      id: 'Q1',
      position: 1,
      marks: 1,
      slot_label: null,
      payload: { prompt: 'Which is the capital?', options: [{ label: 'A', text: 'Paris' }, { label: 'B', text: 'Rome' }] },
      answers: [{ value: 'A', is_primary: true }],
      explanation: null,
    },
  ],
  created_at: NOW,
  updated_at: NOW,
  ...over,
})

describe('question bank lists', () => {
  it('lists groups with revision, frozen and status badges and sends the filters to the API', async () => {
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/question-groups': {
        body: page([groupRow({ revision: 2, is_frozen: true }), groupRow({ id: 'G2', title: 'Rivers', status: 'DRAFT', questions_count: 4 })], { last_page: 3, total: 40 }),
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/question-bank?tab=groups')
    expect(await screen.findByRole('link', { name: 'Capital cities' }, wait)).toHaveAttribute('href', '/admin/question-bank/groups/G1')
    expect(screen.getByText('Revision 2')).toBeInTheDocument()
    expect(screen.getByText('Frozen')).toBeInTheDocument()
    expect(screen.getByText('Draft', { selector: '.badge' })).toBeInTheDocument()
    expect(server.calls.find((c) => c.path.startsWith('/api/v1/admin/question-groups'))?.path).toContain('latest_only=1')

    await user.selectOptions(screen.getByLabelText('Skill'), 'READING')
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('skill=READING'))).toBe(true), wait)
    await user.click(screen.getByRole('button', { name: /next/i }))
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('page=2'))).toBe(true), wait)
    await user.click(screen.getByRole('checkbox', { name: /show all revisions/i }))
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('latest_only=0'))).toBe(true), wait)
  })

  it('shows an empty state with a create action', async () => {
    mockServer({ ...admin, 'GET /api/v1/admin/passages': { body: page([]) } })
    renderApp('/admin/question-bank')
    expect(await screen.findByText('No passages yet', undefined, wait)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Create passage' }).length).toBeGreaterThan(0)
  })

  it('archives a passage only after confirmation', async () => {
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/passages': {
        body: page([{ id: 'P1', revision: 1, skill: 'READING', module: 'BOTH', title: 'Tides', status: 'READY', is_frozen: false, groups_count: 2, updated_at: NOW }]),
      },
      'POST /api/v1/admin/passages/P1/archive': { body: { data: { id: 'P1' } } },
    })
    const user = userEvent.setup()
    renderApp('/admin/question-bank')
    await screen.findByRole('link', { name: 'Tides' }, wait)
    await user.click(screen.getAllByRole('button', { name: /row actions/i })[0])
    await user.click(await screen.findByRole('menuitem', { name: 'Archive' }))
    expect(server.count('POST', '/api/v1/admin/passages/P1/archive')).toBe(0)
    const dialog = await screen.findByRole('alertdialog', { name: 'Archive this item?' })
    await user.click(within(dialog).getByRole('button', { name: 'Archive' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/passages/P1/archive')).toBe(1), wait)
  })

  it('shows the 403 page when the admin API refuses a detail request', async () => {
    mockServer({ ...admin, 'GET /api/v1/admin/question-groups/G1': { status: 403, body: { message: 'Forbidden', code: 'forbidden' } } })
    renderApp('/admin/question-bank/groups/G1')
    expect(await screen.findByRole('heading', { name: "You don't have access to this page" }, wait)).toBeInTheDocument()
  })

  it('keeps a customer out of the question bank without calling the admin API', async () => {
    const server = mockServer({ 'GET /api/v1/me': { body: { data: makeUser({ role: 'CUSTOMER' }) } } })
    renderApp('/admin/question-bank')
    expect(await screen.findByRole('heading', { level: 1, name: "You don't have access to this page" }, wait)).toBeInTheDocument()
    expect(server.calls.some((c) => c.path.startsWith('/api/v1/admin'))).toBe(false)
  })
})

/* ---------- One editor per question-type family ---------- */

type Fill = (user: ReturnType<typeof userEvent.setup>) => unknown
const text = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

interface FamilyCase {
  name: string
  skill?: string
  type?: string
  fill: Fill
  body: Record<string, unknown>
  errorPath: string
}

const FAMILIES: FamilyCase[] = [
  {
    name: 'single choice',
    fill: async (user) => {
      text('Question text', 'Which is the capital?')
      text('Text of option 1', 'Paris')
      text('Text of option 2', 'Rome')
      await user.selectOptions(screen.getByLabelText('Correct answer'), 'B')
    },
    body: {
      question_type: 'MULTIPLE_CHOICE_SINGLE',
      payload: {},
      questions: [{ payload: { prompt: 'Which is the capital?', options: [{ label: 'A', text: 'Paris' }, { label: 'B', text: 'Rome' }] }, answers: [{ value: 'B' }], marks: 1 }],
    },
    errorPath: 'questions.0.payload.prompt',
  },
  {
    name: 'multiple answers',
    type: 'MULTIPLE_CHOICE_MULTI',
    fill: async (user) => {
      text('Question text', 'Pick two')
      text('Text of option 1', 'one')
      text('Text of option 2', 'two')
      text('Text of option 3', 'three')
      await user.selectOptions(screen.getByLabelText('Correct answer 1'), 'A')
      await user.selectOptions(screen.getByLabelText('Correct answer 2'), 'C')
    },
    body: { question_type: 'MULTIPLE_CHOICE_MULTI', payload: { prompt: 'Pick two', select_count: 2 } },
    errorPath: 'payload.select_count',
  },
  {
    name: 'true / false / not given',
    type: 'TRUE_FALSE_NOT_GIVEN',
    fill: async (user) => {
      text('Statement', 'The sky is green.')
      await user.selectOptions(screen.getByLabelText('Correct answer'), 'FALSE')
    },
    body: { question_type: 'TRUE_FALSE_NOT_GIVEN', questions: [{ payload: { statement: 'The sky is green.' }, answers: [{ value: 'FALSE' }] }] },
    errorPath: 'questions.0.payload.statement',
  },
  {
    name: 'matching',
    skill: 'LISTENING',
    type: 'MATCHING',
    fill: async (user) => {
      text('Text of option 1', 'Library')
      text('Text of option 2', 'Cafe')
      text('Item to match', 'Quiet study')
      await user.selectOptions(screen.getByLabelText('Correct answer'), 'A')
    },
    body: {
      question_type: 'MATCHING',
      payload: { options_reusable: true, options: [{ label: 'A', text: 'Library' }, { label: 'B', text: 'Cafe' }] },
      questions: [{ payload: { prompt: 'Quiet study' }, answers: [{ value: 'A' }] }],
    },
    errorPath: 'payload.options',
  },
  {
    name: 'completion',
    type: 'SHORT_ANSWER',
    fill: () => {
      text('Question text', 'Who ran?')
      text('Maximum words per answer', '2')
      text('Accepted answer 1', 'the fox')
    },
    body: { question_type: 'SHORT_ANSWER', payload: { max_words: 2 }, questions: [{ payload: { prompt: 'Who ran?' }, answers: [{ value: 'the fox' }] }] },
    errorPath: 'questions.0.answers',
  },
  {
    name: 'diagram',
    type: 'DIAGRAM_LABEL_COMPLETION',
    fill: async (user) => {
      await screen.findByRole('option', { name: /diagram\.png/ })
      await user.selectOptions(screen.getByLabelText(/^Image or diagram/), 'IMG-000001')
      text('Maximum words per answer', '1')
      text('Marker on the image', '7')
      text('Accepted answer 1', 'valve')
    },
    body: {
      question_type: 'DIAGRAM_LABEL_COMPLETION',
      payload: { image_asset_id: 'IMG-000001', max_words: 1 },
      questions: [{ payload: { marker: '7' }, answers: [{ value: 'valve' }] }],
    },
    errorPath: 'payload.image_asset_id',
  },
  {
    name: 'writing',
    skill: 'WRITING',
    fill: () => text('Task prompt', 'Describe the chart.'),
    body: { skill: 'WRITING', question_type: 'WRITING_TASK_1_ACADEMIC', payload: { min_words: 150 }, questions: [{ payload: { prompt: 'Describe the chart.' }, answers: [] }] },
    errorPath: 'payload.min_words',
  },
  {
    name: 'speaking',
    skill: 'SPEAKING',
    fill: () => {
      text('Topic (optional)', 'Home')
      text('Question', 'Where do you live?')
    },
    body: { skill: 'SPEAKING', question_type: 'SPEAKING_PART_1', payload: { topic: 'Home' }, questions: [{ payload: { prompt: 'Where do you live?' }, answers: [] }] },
    errorPath: 'questions.0.payload.prompt',
  },
]

describe('question group editor (one editor per family)', () => {
  it.each(FAMILIES)('$name: saves the family payload, and shows a server error on its field', async ({ skill, type, fill, body, errorPath }) => {
    let posts = 0
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/media': {
        body: page([{ id: 'IMG-000001', kind: 'IMAGE', status: 'READY', original_name: 'diagram.png', mime_type: 'image/png', size_bytes: 10, created_at: NOW, updated_at: NOW }]),
      },
      'POST /api/v1/admin/question-groups': () => {
        posts += 1
        return posts === 1
          ? { status: 422, body: { message: 'Invalid', code: 'validation_failed', errors: { [errorPath]: ['Server says no.'] } } }
          : { status: 201, body: { data: groupRow({ id: 'NEW' }) } }
      },
      'GET /api/v1/admin/question-groups/NEW': { body: { data: groupRow({ id: 'NEW' }) } },
    })
    const user = userEvent.setup()
    renderApp('/admin/question-bank/groups/new')
    await screen.findByRole('heading', { level: 1, name: 'Create question group' }, wait)
    if (skill) await user.selectOptions(screen.getByLabelText(/^Skill/), skill)
    if (type) await user.selectOptions(screen.getByLabelText(/^Question type/), type)
    text(/^Title/, 'A group')
    await fill(user)

    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findAllByText('Server says no.', undefined, wait)).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posts).toBe(2), wait)
    const sent = server.calls.filter((c) => c.method === 'POST' && c.path === '/api/v1/admin/question-groups').at(-1)?.body
    expect(sent).toMatchObject({ title: 'A group', status: 'DRAFT', confirm_original: false, ...body })
  })

  it('validates on the client first: nothing is sent until the required fields are filled', async () => {
    const server = mockServer({ ...admin })
    const user = userEvent.setup()
    renderApp('/admin/question-bank/groups/new')
    await screen.findByRole('heading', { level: 1, name: 'Create question group' }, wait)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findAllByText('Enter a title.')).length).toBeGreaterThan(0)
    expect(server.count('POST', '/api/v1/admin/question-groups')).toBe(0)
  })

  it('warns before leaving with unsaved changes', async () => {
    mockServer({ ...admin })
    const user = userEvent.setup()
    renderApp('/admin/question-bank/groups/new')
    await screen.findByRole('heading', { level: 1, name: 'Create question group' }, wait)
    text(/^Title/, 'Draft in progress')
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    await user.click(screen.getAllByRole('link', { name: 'Question bank' })[0])
    expect(await screen.findByRole('alertdialog', { name: 'Discard changes?' }, wait)).toBeInTheDocument()
  })
})

describe('QB-10 originality confirmation', () => {
  it('shows the copyright note and the confirmation, and sends confirm_original', async () => {
    const server = mockServer({ ...admin, 'POST /api/v1/admin/question-groups': { status: 201, body: { data: groupRow({ id: 'NEW' }) } }, 'GET /api/v1/admin/question-groups/NEW': { body: { data: groupRow({ id: 'NEW' }) } } })
    const user = userEvent.setup()
    renderApp('/admin/question-bank/groups/new')
    await screen.findByRole('heading', { level: 1, name: 'Create question group' }, wait)
    expect(screen.getByText(/Do not copy real IELTS exam material/)).toBeInTheDocument()
    text(/^Title/, 'Mine')
    text('Question text', 'Q?')
    text('Text of option 1', 'a')
    text('Text of option 2', 'b')
    await user.selectOptions(screen.getByLabelText('Correct answer'), 'A')
    text('Source', 'Written by the course team')
    await user.click(screen.getByRole('checkbox', { name: /I confirm this is original content/ }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/question-groups')).toBe(1), wait)
    const sent = server.calls.find((c) => c.method === 'POST')?.body
    expect(sent).toMatchObject({ source: 'Written by the course team', confirm_original: true })
  })

  it('a frozen revision must be confirmed again: the box is cleared, saving creates a new revision', async () => {
    let puts = 0
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/question-groups/G1': { body: { data: groupRow({ is_frozen: true, frozen_at: NOW }), meta: { usage: [{ exam_set_id: 'S1', title: 'Set A', version: 1, status: 'PUBLISHED' }] } } },
      'PUT /api/v1/admin/question-groups/G1': () => {
        puts += 1
        return puts === 1
          ? { status: 422, body: { message: 'Invalid', code: 'validation_failed', errors: { confirm_original: ['Confirm that the content is original.'] } } }
          : { status: 201, body: { data: groupRow({ id: 'G1-R2', revision: 2 }), meta: { revised: true, revised_from: 'G1' } } }
      },
      'GET /api/v1/admin/question-groups/G1-R2': { body: { data: groupRow({ id: 'G1-R2', revision: 2 }) } },
    })
    const user = userEvent.setup()
    renderApp('/admin/question-bank/groups/G1')
    expect(await screen.findByText('This revision is frozen', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText(/does not inherit the confirmation/)).toBeInTheDocument()
    expect(screen.getByText('Used in 1 exam version(s).')).toBeInTheDocument()
    const box = screen.getByRole('checkbox', { name: /I confirm this is original content/ })
    expect(box).not.toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Save as new revision' }))
    expect((await screen.findAllByText('Confirm that the content is original.', undefined, wait)).length).toBeGreaterThan(0)
    expect(server.calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ confirm_original: false })

    await user.click(box)
    await user.click(screen.getByRole('button', { name: 'Save as new revision' }))
    await waitFor(() => expect(puts).toBe(2), wait)
    expect(server.calls.filter((c) => c.method === 'PUT').at(-1)?.body).toMatchObject({ confirm_original: true })
    await waitFor(() => expect(server.count('GET', '/api/v1/admin/question-groups/G1-R2')).toBeGreaterThan(0), wait)
  })

  it('links to the latest revision when the server says a newer one exists', async () => {
    mockServer({
      ...admin,
      'GET /api/v1/admin/question-groups/G1': { body: { data: groupRow() } },
      'PUT /api/v1/admin/question-groups/G1': { status: 409, body: { message: 'Newer', code: 'conflict', reason: 'newer_revision_exists', data: { latest_revision_id: 'G1-R3' } } },
    })
    const user = userEvent.setup()
    renderApp('/admin/question-bank/groups/G1')
    await screen.findByRole('heading', { level: 1, name: 'Edit Capital cities' }, wait)
    text(/^Title/, 'Capital cities 2')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('link', { name: /newer revision exists/i }, wait)).toHaveAttribute('href', '/admin/question-bank/groups/G1-R3')
  })
})

/* ---------- Media ---------- */

describe('media', () => {
  const media = {
    id: 'M1',
    kind: 'AUDIO',
    status: 'READY',
    mime_type: 'audio/mpeg',
    size_bytes: 2048,
    duration_ms: 1000,
    width: null,
    height: null,
    sha256: 'abc',
    original_name: 'section1.mp3',
    alt_text: null,
    source: 'Course team',
    original_content_confirmed_at: NOW,
    file_url: '/api/v1/admin/media/M1/file',
    created_at: NOW,
    updated_at: NOW,
  }

  it('uploads multipart data with the originality confirmation and shows the copyright note', async () => {
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/media': { body: page([]) },
      'POST /api/v1/admin/media': { status: 201, body: { data: media } },
    })
    const user = userEvent.setup()
    renderApp('/admin/question-bank?tab=media')
    await user.click((await screen.findAllByRole('button', { name: 'Upload media' }, wait))[0])
    const dialog = await screen.findByRole('dialog', { name: 'Upload media' })
    expect(within(dialog).getByText(/Do not copy real IELTS exam material/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Upload media' }))
    expect(await within(dialog).findByText('Choose a file to upload.')).toBeInTheDocument()
    expect(server.count('POST', '/api/v1/admin/media')).toBe(0)
    await user.upload(within(dialog).getByLabelText(/^File/), new File(['x'], 'section1.mp3', { type: 'audio/mpeg' }))
    await user.click(within(dialog).getByRole('checkbox', { name: /I confirm this is original content/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Upload media' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/media')).toBe(1), wait)
    expect(server.calls.find((c) => c.method === 'POST')?.body).toMatchObject({ kind: 'AUDIO', confirm_original: '1' })
  })

  it('previews through the authorized file endpoint and explains media_in_use on delete', async () => {
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/media/M1': { body: { data: media } },
      'GET /api/v1/admin/media/M1/file': { body: { bytes: true } },
      'DELETE /api/v1/admin/media/M1': { status: 409, body: { message: 'In use', code: 'conflict', reason: 'media_in_use' } },
    })
    const user = userEvent.setup()
    renderApp('/admin/question-bank/media/M1')
    await screen.findByRole('heading', { level: 1, name: /section1\.mp3/ }, wait)
    await waitFor(() => expect(server.count('GET', '/api/v1/admin/media/M1/file')).toBe(1), wait)
    await user.click(screen.getByRole('button', { name: 'Delete media' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete this file?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete media' }))
    expect(await screen.findByText(/used by a passage or a question group/i, undefined, wait)).toBeInTheDocument()
  })
})

/* ---------- Exam sets, composer, validate, publish, preview ---------- */

const groupRef = (id: string, title: string, over: Record<string, unknown> = {}) => ({
  id,
  title,
  skill: 'READING',
  question_type: 'SHORT_ANSWER',
  revision: 1,
  status: 'READY',
  is_frozen: false,
  questions_count: 3,
  ...over,
})

const versionOf = (over: Record<string, unknown> = {}) => ({
  version: 1,
  status: 'DRAFT',
  is_current: false,
  immutable: false,
  allowed_modes: ['SKILL_TEST'],
  config: [],
  notes: null,
  published_at: null,
  content_hash: null,
  sections: [
    {
      skill: 'READING',
      position: 1,
      title: 'Reading',
      config: [],
      parts: [
        {
          position: 1,
          label: 'Passage 1',
          instruction: null,
          passage: null,
          items: [
            { position: 1, number_start: 1, number_end: 3, group: groupRef('G1', 'First group') },
            { position: 2, number_start: 4, number_end: 6, group: groupRef('G2', 'Second group') },
          ],
        },
      ],
    },
  ],
  created_at: NOW,
  updated_at: NOW,
  ...over,
})

const setOf = (over: Record<string, unknown> = {}) => ({
  id: 'S1',
  slug: 'set-a',
  title: 'Set A',
  kind: 'SKILL_TEST',
  skill: 'READING',
  module: 'ACADEMIC',
  status: 'DRAFT',
  current_version: null,
  versions: [{ version: 1, status: 'DRAFT', published_at: null }],
  created_at: NOW,
  updated_at: NOW,
  ...over,
})

const composerServer = (extra: Parameters<typeof mockServer>[0] = {}, version = versionOf(), set = setOf()) =>
  mockServer({
    ...admin,
    'GET /api/v1/admin/exam-sets/S1': { body: { data: set } },
    'GET /api/v1/admin/exam-sets/S1/versions/1': { body: { data: version } },
    ...extra,
  })

describe('exam sets', () => {
  it('lists sets with status and current version', async () => {
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/exam-sets': { body: page([setOf({ status: 'PUBLISHED', current_version: { version: 2, status: 'PUBLISHED', published_at: NOW } })]) },
    })
    renderApp('/admin/exam-sets')
    expect(await screen.findByRole('link', { name: 'Set A' }, wait)).toHaveAttribute('href', '/admin/exam-sets/S1')
    expect(screen.getByText('Version 2')).toBeInTheDocument()
    expect(screen.getByText('Published', { selector: '.badge' })).toBeInTheDocument()
    expect(server.count('GET', '/api/v1/admin/exam-sets')).toBe(1)
  })

  it('creates a set from the form', async () => {
    const server = mockServer({
      ...admin,
      'POST /api/v1/admin/exam-sets': { status: 201, body: { data: setOf() } },
      'GET /api/v1/admin/exam-sets/S1': { body: { data: setOf() } },
    })
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/new')
    await screen.findByRole('heading', { level: 1, name: 'Create exam set' }, wait)
    text(/^Title/, 'Set A')
    await user.selectOptions(screen.getByLabelText(/^Skill/), 'READING')
    await user.click(screen.getByRole('button', { name: /^(Save|Create exam set)$/ }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/exam-sets')).toBe(1), wait)
    expect(server.calls.find((c) => c.method === 'POST')?.body).toMatchObject({ title: 'Set A', kind: 'SKILL_TEST', skill: 'READING' })
  })
})

describe('exam set cover image (ADR-018)', () => {
  const png = (size = 1000) => new File([new Uint8Array(size)], 'cover.png', { type: 'image/png' })

  it('on create, previews the picked image, uploads it right after the set is saved, then opens the set', async () => {
    const server = mockServer({
      ...admin,
      'POST /api/v1/admin/exam-sets': { status: 201, body: { data: setOf() } },
      'POST /api/v1/admin/exam-sets/S1/thumbnail': { body: { data: setOf({ thumbnail_url: 'https://cdn.test/s1.png' }) } },
      'GET /api/v1/admin/exam-sets/S1': { body: { data: setOf({ thumbnail_url: 'https://cdn.test/s1.png' }) } },
    })
    const user = userEvent.setup()
    const { router } = renderApp('/admin/exam-sets/new')
    await screen.findByRole('heading', { level: 1, name: 'Create exam set' }, wait)
    text(/^Title/, 'Set A')
    await user.selectOptions(screen.getByLabelText(/^Skill/), 'READING')
    await user.upload(screen.getByLabelText('Choose image'), png())
    expect(screen.getByRole('img', { name: 'Cover image preview' })).toHaveAttribute('src', 'blob:preview')
    await user.click(screen.getByRole('button', { name: /^(Save|Create exam set)$/ }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/exam-sets/S1/thumbnail')).toBe(1), wait)
    const upload = server.calls.find((c) => c.path === '/api/v1/admin/exam-sets/S1/thumbnail')
    expect((upload?.body as Record<string, unknown>).thumbnail).toBeInstanceOf(File)
    // The set is created before the image is sent.
    const order = server.calls.filter((c) => c.method === 'POST').map((c) => c.path)
    expect(order).toEqual(['/api/v1/admin/exam-sets', '/api/v1/admin/exam-sets/S1/thumbnail'])
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/exam-sets/S1'), wait)
  })

  it('keeps the created set and says the upload failed when the image is refused', async () => {
    mockServer({
      ...admin,
      'POST /api/v1/admin/exam-sets': { status: 201, body: { data: setOf() } },
      'POST /api/v1/admin/exam-sets/S1/thumbnail': {
        status: 422,
        body: { message: 'Invalid', code: 'validation_failed', errors: { thumbnail: ['The image could not be read.'] } },
      },
      'GET /api/v1/admin/exam-sets/S1': { body: { data: setOf() } },
    })
    const user = userEvent.setup()
    const { router } = renderApp('/admin/exam-sets/new')
    await screen.findByRole('heading', { level: 1, name: 'Create exam set' }, wait)
    text(/^Title/, 'Set A')
    await user.selectOptions(screen.getByLabelText(/^Skill/), 'READING')
    await user.upload(screen.getByLabelText('Choose image'), png())
    await user.click(screen.getByRole('button', { name: /^(Save|Create exam set)$/ }))
    expect(await screen.findByText(/The exam set was created, but the cover image was not uploaded: The image could not be read\./, undefined, wait)).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/exam-sets/S1'), wait)
  })

  it('checks type and size on the client, and uploads or removes the image on the set page', async () => {
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/exam-sets/S1': { body: { data: setOf({ thumbnail_url: 'https://cdn.test/s1.png' }) } },
      'POST /api/v1/admin/exam-sets/S1/thumbnail': { body: { data: setOf({ thumbnail_url: 'https://cdn.test/s1-new.png' }) } },
      'DELETE /api/v1/admin/exam-sets/S1/thumbnail': { body: { data: setOf({ thumbnail_url: null }) } },
    })
    const user = userEvent.setup({ applyAccept: false })
    renderApp('/admin/exam-sets/S1')
    expect(await screen.findByRole('img', { name: 'Cover image preview' }, wait)).toHaveAttribute('src', 'https://cdn.test/s1.png')
    // The visible button is the control; the hidden file input is not a tab stop.
    expect(screen.getByLabelText('Choose image')).toHaveAttribute('tabindex', '-1')

    await user.upload(screen.getByLabelText('Choose image'), new File(['x'], 'cover.gif', { type: 'image/gif' }))
    expect(screen.getByText('Use a PNG or JPG image.')).toBeInTheDocument()
    await user.upload(screen.getByLabelText('Choose image'), png(2048 * 1024 + 1))
    expect(screen.getByText('The image must be 2 MB or smaller.')).toBeInTheDocument()
    expect(server.count('POST', '/api/v1/admin/exam-sets/S1/thumbnail')).toBe(0)

    await user.upload(screen.getByLabelText('Choose image'), png())
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/exam-sets/S1/thumbnail')).toBe(1), wait)

    await user.click(screen.getByRole('button', { name: 'Remove image' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Remove the cover image?' }, wait)
    await user.click(within(dialog).getByRole('button', { name: 'Remove image' }))
    await waitFor(() => expect(server.count('DELETE', '/api/v1/admin/exam-sets/S1/thumbnail')).toBe(1), wait)
  })
})

describe('exam set detail without versions', () => {
  // The only draft version can be deleted, leaving a set with no versions (or an API without the `versions` key).
  it.each([
    ['an empty list', { versions: [] }],
    ['no versions key', { versions: undefined }],
  ])('shows an empty state and a "Create new draft version" action (%s)', async (_label, over) => {
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/exam-sets/S1': { body: { data: setOf(over) } },
      'POST /api/v1/admin/exam-sets/S1/versions': { status: 201, body: { data: versionOf({ version: 1 }) } },
      'GET /api/v1/admin/exam-sets/S1/versions/1': { body: { data: versionOf() } },
    })
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/S1')
    expect(await screen.findByText('No versions yet.', undefined, wait)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^Open draft version/ })).not.toBeInTheDocument()
    // The set is unlocked (no published version), so the structural fields stay editable.
    expect(screen.getByLabelText(/^Title/)).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Create new draft version' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/exam-sets/S1/versions')).toBe(1), wait)
    await waitFor(() => expect(server.count('GET', '/api/v1/admin/exam-sets/S1/versions/1')).toBeGreaterThan(0), wait)
  })
})

describe('exam composer', () => {
  it('reorders items and saves the order as references only', async () => {
    let body: unknown
    const server = composerServer({
      'PATCH /api/v1/admin/exam-sets/S1/versions/1': (_u: URL, init?: RequestInit) => {
        body = JSON.parse(String(init?.body))
        return { body: { data: versionOf() } }
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/S1/versions/1')
    await screen.findByText('First group', undefined, wait)
    expect(screen.getByRole('button', { name: 'Save version' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Move group 1 down' }))
    expect(screen.getByText('Save your changes to validate or publish.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save version' }))
    await waitFor(() => expect(server.count('PATCH', '/api/v1/admin/exam-sets/S1/versions/1')).toBe(1), wait)
    expect((body as { sections: { parts: { items: unknown[] }[] }[] }).sections[0].parts[0].items).toEqual([{ question_group_id: 'G2' }, { question_group_id: 'G1' }])
  })

  it('adds a section and a part', async () => {
    composerServer()
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/S1/versions/1')
    await screen.findByText('First group', undefined, wait)
    await user.click(screen.getByRole('button', { name: 'Add section' }))
    expect(await screen.findByRole('region', { name: 'Section 2' })).toBeInTheDocument()
    await user.click(within(screen.getByRole('region', { name: 'Section 2' })).getByRole('button', { name: 'Add part' }))
    expect(screen.getAllByLabelText('Part label').length).toBeGreaterThanOrEqual(3)
  })

  it('is read-only for a published version and offers a new draft version', async () => {
    const server = composerServer(
      { 'POST /api/v1/admin/exam-sets/S1/versions': { status: 201, body: { data: versionOf({ version: 2 }) } }, 'GET /api/v1/admin/exam-sets/S1/versions/2': { body: { data: versionOf({ version: 2 }) } } },
      versionOf({ status: 'PUBLISHED', immutable: true, is_current: true, published_at: NOW }),
      setOf({ status: 'PUBLISHED', versions: [{ version: 1, status: 'PUBLISHED', published_at: NOW }] }),
    )
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/S1/versions/1')
    expect(await screen.findByText('This version is Published and read-only', undefined, wait)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save version' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add section' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Move group 1 down' })).not.toBeInTheDocument()
    expect(screen.getByText('First group')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create new draft version' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/exam-sets/S1/versions')).toBe(1), wait)
    await waitFor(() => expect(server.count('GET', '/api/v1/admin/exam-sets/S1/versions/2')).toBeGreaterThan(0), wait)
  })

  it('validate (dry run) lists problems by path and jumps to the item', async () => {
    composerServer({
      'GET /api/v1/admin/exam-sets/S1/versions/1/validate': {
        body: { data: { valid: false, issues: { 'sections.0.parts.0.items.1': ['Group has no answer key.'], allowed_modes: ['Choose a mode.'] } } },
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/S1/versions/1')
    await screen.findByText('First group', undefined, wait)
    await user.click(screen.getByRole('button', { name: 'Validate' }))
    expect(await screen.findByText('2 problem(s) block publishing', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Group has no answer key.')).toBeInTheDocument()
    expect(screen.getByText('Section 1 > Part 1 > Item 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Go to Section 1 > Part 1 > Item 2' }))
    expect(document.activeElement?.id).toBe('ex-item-0-0-1')
  })

  it('shows a success message when validation passes', async () => {
    composerServer({ 'GET /api/v1/admin/exam-sets/S1/versions/1/validate': { body: { data: { valid: true, issues: {} } } } })
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/S1/versions/1')
    await screen.findByText('First group', undefined, wait)
    await user.click(screen.getByRole('button', { name: 'Validate' }))
    expect(await screen.findByText('No problems found', undefined, wait)).toBeInTheDocument()
  })

  it('publishes only after the confirmation dialog', async () => {
    const server = composerServer({ 'POST /api/v1/admin/exam-sets/S1/versions/1/publish': { body: { data: versionOf({ status: 'PUBLISHED', immutable: true }) } } })
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/S1/versions/1')
    await screen.findByText('First group', undefined, wait)
    await user.click(screen.getByRole('button', { name: 'Publish' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Publish version 1?' })
    expect(within(dialog).getByText(/freezes this version/)).toBeInTheDocument()
    expect(server.count('POST', '/api/v1/admin/exam-sets/S1/versions/1/publish')).toBe(0)
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(server.count('POST', '/api/v1/admin/exam-sets/S1/versions/1/publish')).toBe(0)

    await user.click(screen.getByRole('button', { name: 'Publish' }))
    await user.click(within(await screen.findByRole('alertdialog', { name: 'Publish version 1?' })).getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(server.count('POST', '/api/v1/admin/exam-sets/S1/versions/1/publish')).toBe(1), wait)
  })

  it('shows the per-path problems when publishing fails validation', async () => {
    composerServer({
      'POST /api/v1/admin/exam-sets/S1/versions/1/publish': {
        status: 422,
        body: { message: 'Invalid', code: 'validation_failed', reason: 'publish_validation_failed', errors: { 'sections.0.parts.0.items.0': ['The group is a draft.'] } },
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/S1/versions/1')
    await screen.findByText('First group', undefined, wait)
    await user.click(screen.getByRole('button', { name: 'Publish' }))
    await user.click(within(await screen.findByRole('alertdialog', { name: 'Publish version 1?' })).getByRole('button', { name: 'Publish' }))
    expect(await screen.findByText('1 problem(s) block publishing', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('The group is a draft.')).toBeInTheDocument()
    expect(screen.getByText('Section 1 > Part 1 > Item 1')).toBeInTheDocument()
  })

  it('shows a clear message for a 403 on the version', async () => {
    mockServer({ ...admin, 'GET /api/v1/admin/exam-sets/S1': { status: 403, body: { message: 'Forbidden', code: 'forbidden' } }, 'GET /api/v1/admin/exam-sets/S1/versions/1': { status: 403, body: { message: 'Forbidden', code: 'forbidden' } } })
    renderApp('/admin/exam-sets/S1/versions/1')
    expect(await screen.findByRole('heading', { name: "You don't have access to this page" }, wait)).toBeInTheDocument()
  })
})

describe('exam preview', () => {
  const previewBody = (keys: boolean) => ({
    data: {
      is_preview: true,
      mode: 'SKILL_TEST',
      exam: { id: 'S1', title: 'Set A', kind: 'SKILL_TEST', skill: 'READING', module: 'ACADEMIC', version: 1, version_status: 'DRAFT', allowed_modes: ['SKILL_TEST', 'FULL_MOCK'] },
      config: { timer: { scope: 'none' } },
      sections: [
        {
          skill: 'READING',
          title: 'Reading',
          position: 1,
          config: [],
          parts: [
            {
              label: 'Passage 1',
              position: 1,
              instruction: null,
              passage: { id: 'P1', skill: 'READING', title: 'Tides', body: '<p>Tides move.</p><script>alert(1)</script>', audio: null },
              items: [
                {
                  position: 1,
                  number_start: 1,
                  number_end: 2,
                  group: {
                    id: 'G1',
                    skill: 'READING',
                    question_type: 'SHORT_ANSWER',
                    title: 'Short answers',
                    instruction: 'No more than two words.',
                    scoring_mode: 'ORDERED',
                    payload: { max_words: 2 },
                    passage_id: 'P1',
                    questions: [
                      { id: 'Q1', position: 1, marks: 1, slot_label: null, payload: { prompt: 'What moves?' }, ...(keys ? { key: { answers: [{ value: 'tides', is_primary: true }], explanation: null } } : {}) },
                      { id: 'Q2', position: 2, marks: 1, slot_label: null, payload: { prompt: 'What else?' }, ...(keys ? { key: { answers: [{ value: 'waves', is_primary: true }], explanation: null } } : {}) },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
    },
  })

  it('is labelled as a preview with numbered questions, hides keys by default and requests them on demand', async () => {
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/exam-sets/S1/versions/1/preview': (url) => ({ body: previewBody(url.searchParams.get('include_keys') === '1') }),
    })
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/S1/versions/1/preview')
    expect(await screen.findByText('Preview - no attempt is created', undefined, wait)).toBeInTheDocument()
    expect(await screen.findByText('What moves?', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('1', { selector: '.ex-pq__num' })).toBeInTheDocument()
    expect(screen.getByText('2', { selector: '.ex-pq__num' })).toBeInTheDocument()
    expect(screen.getByText('Tides move.')).toBeInTheDocument()
    // The passage's <script> must not survive; the TinyMCE loader that TinyEditor appends in earlier tests is allowed.
    expect(document.querySelector('script:not([src="/tinymce/tinymce.min.js"])')).toBeNull()
    expect(screen.queryByText('Answer:')).not.toBeInTheDocument()
    expect(server.calls.find((c) => c.path.includes('/preview'))?.path).not.toContain('include_keys=1')

    await user.click(screen.getByRole('checkbox', { name: /show answer keys/i }))
    expect((await screen.findAllByText('Answer:', undefined, wait)).length).toBe(2)
    expect(screen.getByText(/tides/, { selector: '.ex-key' })).toBeInTheDocument()
    expect(server.calls.some((c) => c.path.includes('include_keys=1'))).toBe(true)
  })

  it('sends the chosen mode', async () => {
    const server = mockServer({ ...admin, 'GET /api/v1/admin/exam-sets/S1/versions/1/preview': { body: previewBody(false) } })
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/S1/versions/1/preview')
    await screen.findByText('What moves?', undefined, wait)
    await user.selectOptions(screen.getByLabelText('Mode'), 'FULL_MOCK')
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('mode=FULL_MOCK'))).toBe(true), wait)
  })
})
