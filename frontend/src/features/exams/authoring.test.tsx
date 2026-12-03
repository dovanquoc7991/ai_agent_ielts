import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminQuestionGroup } from '../../api'
import { enT } from '../../i18n/translate'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { changeType, emptyGroup, fromGroup, newAnswer, toGroupBody, validateGroup, type GroupDraft } from './groupDraft'
import { TemplateField } from './TemplateField'
import { insertAt, nextMarker } from './templateTools'

/* ---------- Sprint 8 refinement: authoring what the sample exam uses ---------- */

const NOW = '2026-12-03T10:00:00+00:00'
const wait = { timeout: 8000 }
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }

const fill = (d: GroupDraft, patch: Partial<GroupDraft>): GroupDraft => ({ ...d, title: 'T', ...patch })
const errorsOf = (d: GroupDraft) => validateGroup(fill(d, {}), enT)

describe('diagram gap position (x / y)', () => {
  const diagram = () => {
    const d = changeType(emptyGroup('LISTENING'), 'PLAN_MAP_DIAGRAM_LABELLING')
    return fill(d, { imageAssetId: 'IMG', options: [{ uid: 'a', label: 'A', text: 'Library' }, { uid: 'b', label: 'B', text: 'Cafe' }] })
  }
  const withXY = (d: GroupDraft, x: string, y: string): GroupDraft => ({ ...d, questions: [{ ...d.questions[0], marker: '1', x, y, answers: [newAnswer('A')] }] })

  it('sends both coordinates as numbers, and none when the position is empty', () => {
    expect(toGroupBody(withXY(diagram(), '18.5', ' 20 ')).questions[0].payload).toEqual({ marker: '1', x: 18.5, y: 20 })
    expect(toGroupBody(withXY(diagram(), '', '')).questions[0].payload).toEqual({ marker: '1' })
  })

  it('round-trips through the saved group', () => {
    const body = toGroupBody(withXY(diagram(), '82', '0'))
    const saved = {
      ...body,
      id: 'G',
      questions: body.questions.map((q, i) => ({ ...q, id: `Q${i}`, position: i + 1, slot_label: null, explanation: null, marks: 1 })),
    } as unknown as AdminQuestionGroup
    const again = fromGroup(saved)
    expect(again.questions[0]).toMatchObject({ x: '82', y: '0', marker: '1' })
    expect(toGroupBody(fill(again, {})).questions[0].payload).toEqual({ marker: '1', x: 82, y: 0 })
  })

  it('accepts 0 to 100 with at most one decimal digit', () => {
    expect(errorsOf(withXY(diagram(), '0', '100'))).toEqual({})
    expect(errorsOf(withXY(diagram(), '99.9', '12.5'))).toEqual({})
    for (const bad of ['101', '-1', '12.25', 'abc', '1e2']) {
      expect(errorsOf(withXY(diagram(), bad, '10'))['questions.0.payload.x'], bad).toBe('Use a number from 0 to 100 with at most one decimal digit.')
    }
  })

  it('needs both coordinates or neither, reporting the missing one on its own field', () => {
    expect(errorsOf(withXY(diagram(), '10', ''))['questions.0.payload.y']).toBe('Enter both X and Y, or clear both.')
    expect(errorsOf(withXY(diagram(), '', '10'))['questions.0.payload.x']).toBe('Enter both X and Y, or clear both.')
    expect(errorsOf(withXY(diagram(), '', ''))).toEqual({})
  })
})

describe('matching column headings', () => {
  const matching = () => fill(changeType(emptyGroup('LISTENING'), 'MATCHING'), {})

  it('are optional, trimmed and only sent when filled', () => {
    expect(toGroupBody(matching()).payload).not.toHaveProperty('items_heading')
    const body = toGroupBody({ ...matching(), itemsHeading: ' People ', optionsHeading: 'Staff Responsibilities' })
    expect(body.payload).toMatchObject({ items_heading: 'People', options_heading: 'Staff Responsibilities' })
  })

  it('round-trip and are limited to 60 characters', () => {
    const body = toGroupBody({ ...matching(), itemsHeading: 'People', optionsHeading: 'Roles' })
    const again = fromGroup({ ...body, id: 'G', questions: [] } as unknown as AdminQuestionGroup)
    expect(again).toMatchObject({ itemsHeading: 'People', optionsHeading: 'Roles' })
    const errors = errorsOf({ ...matching(), itemsHeading: 'x'.repeat(61), optionsHeading: 'y'.repeat(60) })
    expect(errors['payload.items_heading']).toBe('Use 60 characters or fewer.')
    expect(errors['payload.options_heading']).toBeUndefined()
  })
})

describe('template markers with markup', () => {
  const completion = (template: string, count = 3) => {
    const d = changeType(emptyGroup('LISTENING'), 'NOTE_TABLE_FLOWCHART_COMPLETION')
    return fill(d, { maxWords: '2', template, questions: Array.from({ length: count }, () => ({ ...d.questions[0], answers: [newAnswer('x')] })) })
  }

  it('finds markers inside cells, list items and next to tags', () => {
    const t = '<table><tr><td><strong>Fee:</strong> [[1]]</td><td>[[2]]</td></tr></table><ul><li>Call [[3]]</li></ul>'
    expect(errorsOf(completion(t))['payload.template']).toBeUndefined()
  })

  it('still reports a marker outside the group and a duplicate, through the markup', () => {
    expect(errorsOf(completion('<p>[[4]]</p>'))['payload.template']).toBe('Gap [[4]] does not match a question in this group.')
    expect(errorsOf(completion('<li>[[1]]</li><li>[[1]]</li>'))['payload.template']).toBe('Gap [[1]] is used more than once.')
  })

  it('rejects a marker that a tag cuts through', () => {
    for (const split of ['[[<b>1</b>]]', '[<b>[1]]</b>', '[[1<em>]]</em>']) {
      expect(errorsOf(completion(`<p>${split}</p>`))['payload.template'], split).toMatch(/must not be split by a tag/)
    }
  })

  it('sends the markup as typed', () => {
    const html = '<h3>Fees</h3><table><tr><td colspan="2">[[1]]</td></tr></table>'
    expect(toGroupBody(completion(html)).payload).toMatchObject({ template: html })
  })
})

describe('template helpers', () => {
  it('suggests the smallest unused marker', () => {
    expect(nextMarker('', 3)).toBe(1)
    expect(nextMarker('a [[1]] b [[3]]', 3)).toBe(2)
    expect(nextMarker('[[1]] [[2]] [[3]]', 3)).toBeNull()
  })

  it('inserts at the selection and puts the caret after the text', () => {
    expect(insertAt('abcdef', 2, 4, 'XY')).toEqual({ value: 'abXYef', caret: 4 })
    expect(insertAt('abc', 99, 99, '!')).toEqual({ value: 'abc!', caret: 4 })
  })
})

describe('TemplateField', () => {
  function Harness({ initial = '', count = 2 }: { initial?: string; count?: number }) {
    const [value, setValue] = useState(initial)
    return <TemplateField id="tpl" value={value} onChange={setValue} questionCount={count} />
  }
  const area = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: /text with gaps/i })

  it('lists the allowed tags in its hint', () => {
    render(<Harness />)
    expect(screen.getByText(/Simple HTML is allowed: p, br, strong, em, ul, ol, li, h3, h4, dl, dt, dd, table, thead, tbody, tr, th, td/)).toBeInTheDocument()
  })

  it('inserts snippets and the next unused gap at the cursor', async () => {
    const user = userEvent.setup()
    render(<Harness initial="Call  now" />)
    area().setSelectionRange(5, 5)
    await user.click(screen.getByRole('button', { name: 'Next gap [[1]]' }))
    expect(area().value).toBe('Call [[1]] now')
    expect(area().selectionStart).toBe(10)
    expect(screen.getByRole('button', { name: 'Next gap [[2]]' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'Bullet list' }))
    expect(area().value).toContain('<ul>\n<li></li>')
    await user.click(screen.getByRole('button', { name: 'Heading' }))
    await user.click(screen.getByRole('button', { name: 'Definition list' }))
    await user.click(screen.getByRole('button', { name: 'Table 3x3' }))
    expect(area().value).toContain('<h3>Heading</h3>')
    expect(area().value).toContain('<dl>')
    expect(area().value.match(/<td><\/td>/g)).toHaveLength(6)
    expect(area().value.match(/<th><\/th>/g)).toHaveLength(3)

    await user.click(screen.getByRole('button', { name: 'Next gap [[2]]' }))
    expect(screen.getByRole('button', { name: 'All gaps used' })).toBeDisabled()
  })

  it('previews the markup read-only, with each marker as a dashed numbered gap, and never renders unsafe markup', () => {
    render(
      <Harness initial={'<h3>Fees</h3><table><thead><tr><th colspan="2">Item</th></tr></thead><tbody><tr><td>Hall</td><td>[[1]]</td></tr></tbody></table><ul><li>Call [[2]]</li></ul><script>alert(1)</script><p onclick="x()">Hi</p>'} />,
    )
    const preview = screen.getByRole('region', { name: 'Preview (read only)' })
    expect(preview.querySelector('.ex-tpl h3')?.textContent).toBe('Fees')
    expect(preview.querySelector('th')?.getAttribute('colspan')).toBe('2')
    expect(Array.from(preview.querySelectorAll('.ex-gap')).map((g) => g.textContent)).toEqual(['1', '2'])
    expect(preview.querySelector('td .ex-gap')).not.toBeNull()
    expect(preview.querySelector('li .ex-gap')).not.toBeNull()
    expect(preview.querySelector('script')).toBeNull()
    expect(preview.querySelector('p')?.hasAttribute('onclick')).toBe(false)
    expect(preview.querySelector('input, textarea')).toBeNull()
  })

  it('has no preview for an empty template, and keeps the line breaks of a plain one', () => {
    const { unmount } = render(<Harness />)
    expect(screen.queryByRole('region', { name: 'Preview (read only)' })).not.toBeInTheDocument()
    unmount()
    render(<Harness initial={'Name: [[1]]\nAge: [[2]]'} />)
    const plain = screen.getByRole('region', { name: 'Preview (read only)' })
    expect(plain.querySelector('.ex-tpl')).not.toBeNull()
    expect(plain.querySelector('.ex-tpl--markup')).toBeNull()
  })
})

/* ---------- The editor pages ---------- */

const mediaPage = {
  data: [{ id: 'IMG-000001', kind: 'IMAGE', status: 'READY', original_name: 'map.png', mime_type: 'image/png', size_bytes: 10, created_at: NOW, updated_at: NOW }],
  links: {},
  meta: { current_page: 1, per_page: 50, total: 1, last_page: 1 },
}
const options = [{ label: 'A', text: 'Library' }, { label: 'B', text: 'Cafe' }]
const question = (id: string, position: number, payload: Record<string, unknown>, answer: string) => ({
  id,
  position,
  marks: 1,
  slot_label: null,
  payload,
  answers: [{ value: answer, is_primary: true }],
  explanation: null,
})
const groupRow = (over: Record<string, unknown> = {}) => ({
  id: 'G9',
  lineage_id: 'L9',
  revision: 1,
  skill: 'LISTENING',
  module: 'BOTH',
  question_type: 'PLAN_MAP_DIAGRAM_LABELLING',
  passage_id: null,
  passage: null,
  title: 'Map',
  instruction: null,
  payload: { image_asset_id: 'IMG-000001', options },
  scoring_mode: 'ORDERED',
  status: 'DRAFT',
  is_frozen: false,
  frozen_at: null,
  source: 'Course team',
  original_content_confirmed_at: NOW,
  questions: [question('Q1', 1, { marker: '1', x: 18, y: 20 }, 'A'), question('Q2', 2, { marker: '2' }, 'B')],
  created_at: NOW,
  updated_at: NOW,
  ...over,
})

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() }))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const stubImageBox = () =>
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100, x: 0, y: 0, toJSON: () => ({}) })

describe('map editor: position picker', () => {
  const boot = (file: 'ok' | 'missing' = 'ok') => {
    let puts = 0
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/media': { body: mediaPage },
      ...(file === 'ok' ? { 'GET /api/v1/admin/media/IMG-000001/file': { body: { bytes: true } } } : {}),
      'GET /api/v1/admin/question-groups/G9': { body: { data: groupRow() } },
      'PUT /api/v1/admin/question-groups/G9': () => {
        puts += 1
        return { body: { data: groupRow() } }
      },
    })
    return { server, puts: () => puts }
  }
  const field = (label: string, index: number) => screen.getAllByLabelText<HTMLInputElement>(label)[index]

  it('shows the questions as numbered pins, a click places the selected question, the inputs and Clear work', async () => {
    const { server } = boot()
    const user = userEvent.setup()
    renderApp('/admin/question-bank/groups/G9')
    expect(await screen.findByRole('button', { name: /^Question 1 at 18% across, 20% down/ }, wait)).toHaveTextContent('1')
    // The second question has no position yet, so it has no pin.
    expect(screen.queryByRole('button', { name: /^Question 2 at/ })).not.toBeInTheDocument()
    stubImageBox()

    // The selected question is the one that is edited; a click on the image places it.
    await user.click(screen.getByRole('radio', { name: 'Question 2' }))
    fireEvent.click(document.querySelector('.ex-pins') as HTMLElement, { clientX: 100, clientY: 25 })
    expect(field('X (% across)', 1).value).toBe('50')
    expect(field('Y (% down)', 1).value).toBe('25')
    expect(screen.getByRole('button', { name: /^Question 2 at 50% across, 25% down/ })).toHaveAttribute('aria-pressed', 'true')

    // Clicking the pin of another question selects it; the next click moves that one.
    await user.click(screen.getByRole('button', { name: /^Question 1 at/ }))
    fireEvent.click(document.querySelector('.ex-pins') as HTMLElement, { clientX: 33, clientY: 7 })
    expect(field('X (% across)', 0).value).toBe('16.5')
    expect(field('Y (% down)', 0).value).toBe('7')

    // The keyboard path: the number inputs move the pin.
    await user.clear(field('X (% across)', 0))
    await user.type(field('X (% across)', 0), '30.5')
    expect(screen.getByRole('button', { name: /^Question 1 at 30.5% across, 7% down/ })).toBeInTheDocument()

    // Clear removes the pin and both values.
    await user.click(screen.getByRole('button', { name: 'Clear the position of question 2' }))
    expect(field('X (% across)', 1).value).toBe('')
    expect(field('Y (% down)', 1).value).toBe('')
    expect(screen.queryByRole('button', { name: /^Question 2 at/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear the position of question 2' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(server.count('PUT', '/api/v1/admin/question-groups/G9')).toBe(1), wait)
    const sent = server.calls.find((c) => c.method === 'PUT')?.body as { questions: { payload: Record<string, unknown> }[] }
    expect(sent.questions[0].payload).toEqual({ marker: '1', x: 30.5, y: 7 })
    expect(sent.questions[1].payload).toEqual({ marker: '2' })
  })

  it('does not send a half position and says which coordinate is missing', async () => {
    const { server, puts } = boot()
    const user = userEvent.setup()
    renderApp('/admin/question-bank/groups/G9')
    await screen.findByRole('button', { name: /^Question 1 at/ }, wait)
    await user.clear(field('Y (% down)', 0))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findAllByText('Enter both X and Y, or clear both.')).length).toBeGreaterThan(0)
    expect(puts()).toBe(0)
    expect(server.count('PUT', '/api/v1/admin/question-groups/G9')).toBe(0)
  })

  it('maps the server errors of the coordinates onto their fields', async () => {
    mockServer({
      ...admin,
      'GET /api/v1/admin/media': { body: mediaPage },
      'GET /api/v1/admin/media/IMG-000001/file': { body: { bytes: true } },
      'GET /api/v1/admin/question-groups/G9': { body: { data: groupRow() } },
      'PUT /api/v1/admin/question-groups/G9': { status: 422, body: { message: 'Invalid', code: 'validation_failed', errors: { 'questions.1.payload.x': ['Server: x is wrong.'] } } },
    })
    const user = userEvent.setup()
    renderApp('/admin/question-bank/groups/G9')
    await screen.findByRole('button', { name: /^Question 1 at/ }, wait)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const messages = await screen.findAllByText('Server: x is wrong.', undefined, wait)
    expect(messages.length).toBeGreaterThan(0)
    expect(field('X (% across)', 1)).toHaveAttribute('aria-invalid', 'true')
  })

  it('still works with the inputs when the image does not load', async () => {
    boot('missing')
    const user = userEvent.setup()
    renderApp('/admin/question-bank/groups/G9')
    expect(await screen.findByText(/preview could not be loaded|could not be loaded/i, undefined, wait)).toBeInTheDocument()
    expect(document.querySelector('.ex-pins')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Question 1 at/ })).not.toBeInTheDocument()
    await user.type(field('X (% across)', 1), '40')
    await user.type(field('Y (% down)', 1), '60')
    expect(field('X (% across)', 1).value).toBe('40')
  })
})

describe('matching editor: column headings', () => {
  it('loads, edits and saves the two headings', async () => {
    const server = mockServer({
      ...admin,
      'GET /api/v1/admin/question-groups/G7': {
        body: {
          data: groupRow({
            id: 'G7',
            question_type: 'MATCHING',
            title: 'Who does what',
            payload: { options, options_reusable: false, items_heading: 'People', options_heading: 'Staff Responsibilities' },
            questions: [question('Q1', 1, { prompt: 'Maria' }, 'A'), question('Q2', 2, { prompt: 'Tom' }, 'B')],
          }),
        },
      },
      'PUT /api/v1/admin/question-groups/G7': { body: { data: groupRow({ id: 'G7' }) } },
    })
    const user = userEvent.setup()
    renderApp('/admin/question-bank/groups/G7')
    const items = await screen.findByLabelText<HTMLInputElement>('Heading above the items', undefined, wait)
    const opts = screen.getByLabelText<HTMLInputElement>('Heading above the options')
    expect(items.value).toBe('People')
    expect(opts.value).toBe('Staff Responsibilities')
    expect(items).toHaveAttribute('maxlength', '60')
    expect(screen.getAllByText(/At most 60 characters/).length).toBe(2)

    await user.clear(items)
    await user.clear(opts)
    await user.type(opts, 'Duties')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(server.count('PUT', '/api/v1/admin/question-groups/G7')).toBe(1), wait)
    const sent = server.calls.find((c) => c.method === 'PUT')?.body as { payload: Record<string, unknown> } | undefined
    const payload = sent?.payload
    expect(payload).toEqual({ options, options_reusable: false, options_heading: 'Duties' })
  })
})
