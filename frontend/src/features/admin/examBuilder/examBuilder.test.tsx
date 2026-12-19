import { useState } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../i18n'
import { makeUser, mockServer, setXsrfCookie } from '../../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../../test/helpers'
import { renderApp } from '../../../test/renderApp'
import { resetThrottlesForTests } from '../../auth/throttle'
import { paragraphsToHtml, type Paragraph } from './builderLogic'
import { ParagraphsEditor } from './ParagraphsEditor'

const wait = { timeout: 8000 }
const A = '/api/v1/admin'
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }

const part = (n: number, over: Record<string, unknown> = {}) => ({
  exam_set_id: `S${n}`,
  title: `Reading part ${n}`,
  skill: 'READING',
  module: 'ACADEMIC',
  status: 'PUBLISHED',
  version: 1,
  part_number: n,
  label: `Part ${n}`,
  passage: { id: `P${n}`, title: `Passage ${n}`, has_audio: false, duration_ms: null },
  groups_count: 2,
  composable: true,
  ...over,
})

const partsReply = (url: URL) => {
  const n = Number(url.searchParams.get('part_number'))
  const data = n === 2 ? [part(2, { exam_set_id: 'S2d', title: 'Draft part 2', status: 'DRAFT', composable: false }), part(2)] : [part(n)]
  return { body: { data, meta: { current_page: 1, last_page: 1, per_page: 100, total: data.length } } }
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  setViewport(1440)
})
afterEach(() => {
  cleanup()
  resetViewport()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Full test compose', () => {
  it('disables unpublished parts with the reason and composes parts 1-3', async () => {
    const server = mockServer({
      ...admin,
      [`GET ${A}/exam-parts`]: partsReply,
      [`POST ${A}/exam-sets/compose`]: { status: 201, body: { data: { id: 'NEW1', title: 'Full R' } } },
    })
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/new-full')
    const draftPart = await screen.findByRole('radio', { name: /Draft part 2/ }, wait)
    expect(draftPart).toBeDisabled()
    expect(draftPart).toHaveAccessibleName(/not available: draft, publish it first/)

    await user.type(screen.getByLabelText(/Exam title/), 'Full R')
    // Submitting with nothing picked is blocked on the client.
    await user.click(screen.getByRole('button', { name: 'Create full test' }))
    expect(await screen.findByText('Pick a part test for: 1, 2, 3.')).toBeInTheDocument()
    expect(server.calls.some((c) => c.path.endsWith('/compose'))).toBe(false)

    await user.click(screen.getByRole('radio', { name: /Reading part 1/ }))
    const part2 = screen.getAllByRole('radio', { name: /Reading part 2/ }).find((r) => !(r as HTMLInputElement).disabled)
    await user.click(part2 as HTMLElement)
    await user.click(screen.getByRole('radio', { name: /Reading part 3/ }))
    await user.click(screen.getByRole('button', { name: 'Create full test' }))

    await waitFor(() => expect(server.calls.some((c) => c.path.endsWith('/compose'))).toBe(true), wait)
    const body = server.calls.find((c) => c.path.endsWith('/compose'))?.body
    expect(body).toEqual({
      title: 'Full R',
      skill: 'READING',
      parts: [
        { part_number: 1, exam_set_id: 'S1' },
        { part_number: 2, exam_set_id: 'S2' },
        { part_number: 3, exam_set_id: 'S3' },
      ],
    })
  })

  it('shows the translated reason of a 422 and the unpublished parts of a 409', async () => {
    const replies = [
      { status: 422, body: { message: 'x', code: 'validation_failed', reason: 'part_module_mismatch', errors: {} } },
      { status: 409, body: { message: 'x', code: 'conflict', reason: 'part_not_composable', data: { parts: [{ title: 'Reading part 3', status: 'DRAFT' }] } } },
    ]
    mockServer({
      ...admin,
      [`GET ${A}/exam-parts`]: (url) => partsReply(url),
      [`POST ${A}/exam-sets/compose`]: () => replies.shift() ?? replies[0],
    })
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/new-full')
    await user.type(await screen.findByLabelText(/Exam title/, undefined, wait), 'Full R')
    await user.click(await screen.findByRole('radio', { name: /Reading part 1/ }, wait))
    await user.click(screen.getAllByRole('radio', { name: /Reading part 2/ }).find((r) => !(r as HTMLInputElement).disabled) as HTMLElement)
    await user.click(await screen.findByRole('radio', { name: /Reading part 3/ }, wait))
    await user.click(screen.getByRole('button', { name: 'Create full test' }))
    expect(await screen.findByText('The selected parts are for different modules.', undefined, wait)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create full test' }))
    expect(await screen.findByText('These parts are not published', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText(/Reading part 3 \(DRAFT\)/)).toBeInTheDocument()
  })
})

function Harness({ initial, onChange }: { initial: Paragraph[]; onChange?: (p: Paragraph[]) => void }) {
  const [paragraphs, setParagraphs] = useState(initial)
  return (
    <I18nProvider>
      <ParagraphsEditor
        idPrefix="t"
        paragraphs={paragraphs}
        onChange={(p) => {
          setParagraphs(p)
          onChange?.(p)
        }}
      />
    </I18nProvider>
  )
}

describe('Paragraph editor', () => {
  it('adds, reorders with the move buttons and removes paragraphs', async () => {
    let latest: Paragraph[] = []
    const user = userEvent.setup()
    render(
      <Harness
        initial={[
          { uid: 'a', text: 'First' },
          { uid: 'b', text: 'Second' },
        ]}
        onChange={(p) => (latest = p)}
      />,
    )
    expect(screen.getByRole('button', { name: 'Move paragraph 1 up' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Move paragraph 1 down' }))
    expect(latest.map((p) => p.text)).toEqual(['Second', 'First'])
    expect(screen.getByRole('status')).toHaveTextContent('Paragraph 1 moved to position 2.')

    await user.click(screen.getByRole('button', { name: 'Add paragraph' }))
    expect(screen.getAllByRole('textbox')).toHaveLength(3)
    await user.type(screen.getByLabelText('Paragraph 3'), 'Third')
    await user.click(screen.getByRole('button', { name: 'Remove paragraph 1' }))
    expect(latest.map((p) => p.text)).toEqual(['First', 'Third'])
  })

  it('escapes typed text and skips empty paragraphs', () => {
    expect(
      paragraphsToHtml([
        { uid: '1', text: 'a <b>x</b> & y' },
        { uid: '2', text: '   ' },
        { uid: '3', text: 'line1\nline2' },
      ]),
    ).toBe('<p>a &lt;b&gt;x&lt;/b&gt; &amp; y</p><p>line1<br>line2</p>')
  })
})

describe('Part builder', () => {
  it('creates a single Reading part through the import commit and marks it ready', { timeout: 30000 }, async () => {
    const server = mockServer({
      ...admin,
      [`POST ${A}/exam-imports`]: {
        status: 201,
        body: {
          data: {
            dry_run: false,
            created: { passages: 1, groups: 1, questions: 1 },
            passages: [{ id: 'P1', part_number: 2, title: 'Buying Time', group_ids: ['G1'] }],
            exam_set: { id: 'S1', slug: 's', title: 'Buying Time', version: 1 },
          },
        },
      },
      [`PATCH ${A}/passages/P1`]: { body: { data: { id: 'P1' } } },
      [`PUT ${A}/question-groups/G1`]: { body: { data: { id: 'G1' } } },
    })
    const user = userEvent.setup()
    renderApp('/admin/exam-sets/new-part')
    await user.selectOptions(await screen.findByRole('combobox', { name: /^Part/ }, wait), '2')
    await user.type(screen.getByLabelText(/Passage title/), 'Buying Time')
    await user.type(screen.getByLabelText('Paragraph 1'), 'First paragraph')
    await user.click(screen.getByRole('button', { name: 'Add paragraph' }))
    await user.type(screen.getByLabelText('Paragraph 2'), 'Second <paragraph>')

    // Nothing to send without a group.
    await user.click(screen.getByRole('button', { name: 'Create part test' }))
    expect((await screen.findAllByText('Add at least one question group.')).length).toBeGreaterThan(0)

    await user.selectOptions(screen.getByLabelText('Group type'), 'TRUE_FALSE_NOT_GIVEN')
    await user.click(screen.getByRole('button', { name: 'Add group' }))
    expect(screen.getByRole('heading', { name: /Group 1/ })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Statement'), 'The text is long.')
    await user.selectOptions(screen.getByLabelText('Correct answer'), 'TRUE')
    await user.click(screen.getByRole('checkbox', { name: /I confirm that this content is original/ }))
    await user.click(screen.getByRole('button', { name: 'Create part test' }))

    await waitFor(() => expect(server.calls.some((c) => c.method === 'PUT' && c.path.endsWith('/question-groups/G1'))).toBe(true), wait)
    const commit = server.calls.find((c) => c.method === 'POST' && c.path === `${A}/exam-imports`)?.body as {
      skill: string
      confirm_original: boolean
      target: { mode: string }
      parts: { part_number: number; passage: { body: string }; groups: { question_type: string; title: string }[] }[]
    }
    expect(commit).toMatchObject({ skill: 'READING', confirm_original: true, target: { mode: 'new_set' } })
    expect(commit.parts[0].part_number).toBe(2)
    expect(commit.parts[0].passage.body).toBe('<p>First paragraph</p><p>Second &lt;paragraph&gt;</p>')
    expect(commit.parts[0].groups[0]).toMatchObject({ question_type: 'TRUE_FALSE_NOT_GIVEN' })
    expect(server.calls.find((c) => c.method === 'PATCH' && c.path.endsWith('/passages/P1'))?.body).toEqual({ status: 'READY' })
  })
})
