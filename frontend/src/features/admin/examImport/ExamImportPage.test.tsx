import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie } from '../../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../../test/helpers'
import { renderApp } from '../../../test/renderApp'
import { resetThrottlesForTests } from '../../auth/throttle'

const wait = { timeout: 8000 }
const A = '/api/v1/admin'
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }

const referenceTest = (over: Record<string, unknown> = {}) => ({
  format: 'ielts-single-test',
  version: 1,
  type: 'Reading',
  title: 'Buying Time',
  part_number: 2,
  time: 20,
  explanation: '',
  passage: '<p>Text</p>',
  isBasic: false,
  backgroundImageURL: '',
  groups: [{ type: 'FILL_BLANKS', instruction: '<p>Complete</p>', paragraph: '<p>{1}</p>', questions: [{ number: 1, answer: ['drugs'] }] }],
  ...over,
})
const jsonFile = (data: unknown, name = 'test.json') => new File([JSON.stringify(data)], name, { type: 'application/json' })

const draft = (over: Record<string, unknown> = {}) => ({
  skill: 'READING',
  module: 'BOTH',
  issues: [],
  parts: [
    {
      index: 0,
      importable: true,
      part_number: 2,
      passage: { title: 'Buying Time', body: '<p>Text</p>', transcript: null, audio_asset_id: null },
      source: 'import:abc',
      duplicate: null,
      issues: [
        { severity: 'WARNING', code: 'explanation_dropped', path: 'parts.0', params: {}, message: 'English only text' },
        { severity: 'INFO', code: 'time_ignored', path: 'parts.0', params: {}, message: 'x' },
      ],
      groups: [
        {
          index: 0,
          source_type: 'FILL_BLANKS',
          skipped: false,
          detected_type: 'SUMMARY_COMPLETION',
          question_type: 'SUMMARY_COMPLETION',
          alternatives: ['SENTENCE_COMPLETION'],
          title: 'Questions 1-1 Summary completion',
          instruction: 'Complete',
          payload: { schema_version: 1 },
          questions: [{ payload: {}, answers: [{ value: 'drugs' }] }],
          reference_numbers: { first: 1, last: 1 },
        },
      ],
      ...over,
    },
  ],
})

const result = (dry: boolean) => ({
  dry_run: dry,
  created: { passages: 1, groups: 1, questions: 1 },
  passages: dry ? [] : [{ id: 'P1', part_number: 2, title: 'Buying Time', group_ids: ['G1'] }],
  exam_set: null,
})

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

describe('Exam import page', () => {
  it('imports a references JSON file: translated issues, type change, dry run, commit', async () => {
    const server = mockServer({
      ...admin,
      [`POST ${A}/exam-imports/convert`]: { body: { data: draft() } },
      [`POST ${A}/exam-imports`]: (_url, init) => {
        const dry = JSON.parse(String(init?.body)).dry_run === true
        return { status: dry ? 200 : 201, body: { data: result(dry) } }
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/exam-import')
    await user.upload(await screen.findByLabelText('JSON file', undefined, wait), jsonFile([referenceTest()]))
    await user.click(screen.getByRole('button', { name: 'Read file' }))

    expect(await screen.findByText('The explanation text is not imported.', undefined, wait)).toBeInTheDocument()
    expect(screen.queryByText('English only text')).not.toBeInTheDocument()
    expect(screen.getByText('Warnings (1)')).toBeInTheDocument()
    const convertBody = server.calls.find((c) => c.path.endsWith('/convert'))?.body as { skill: string; parts: { format: string }[] }
    expect(convertBody.skill).toBe('READING')
    expect(convertBody.parts[0].format).toBe('ielts-single-test')

    // Nothing can be sent before the originality statement and the check.
    expect(screen.getByRole('button', { name: 'Check before importing' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()

    await user.selectOptions(screen.getByLabelText('Question type of Questions 1-1 Summary completion'), 'SENTENCE_COMPLETION')
    await waitFor(() => {
      const bodies = server.calls.filter((c) => c.path.endsWith('/convert')).map((c) => c.body as { type_overrides?: Record<string, string> })
      expect(bodies.at(-1)?.type_overrides).toEqual({ '0.0': 'SENTENCE_COMPLETION' })
    }, wait)

    await user.click(screen.getByRole('checkbox', { name: /original/ }))
    await user.click(screen.getByRole('button', { name: 'Check before importing' }))
    expect(await screen.findByText(/The check passed: 1 passage/, undefined, wait)).toBeInTheDocument()
    expect(server.calls.filter((c) => c.path === `${A}/exam-imports`)).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Import' }))
    expect(await screen.findByRole('link', { name: 'Open passage: Buying Time' }, wait)).toHaveAttribute('href', '/admin/question-bank/passages/P1')
    const commits = server.calls.filter((c) => c.path === `${A}/exam-imports`)
    expect(commits).toHaveLength(2)
    const final = commits[1].body as { confirm_original: boolean; dry_run?: boolean; target: { mode: string }; parts: { groups: { question_type: string }[] }[] }
    expect(final).toMatchObject({ confirm_original: true, mark_ready: true, target: { mode: 'bank' } })
    expect(final.dry_run).toBeUndefined()
    expect(final.parts[0].groups[0].question_type).toBe('SUMMARY_COMPLETION')
  })

  it('shows the duplicate warning on 409 import_duplicate and sends allow_duplicate after consent', async () => {
    const server = mockServer({
      ...admin,
      [`POST ${A}/exam-imports/convert`]: { body: { data: draft() } },
      [`POST ${A}/exam-imports`]: (_url, init) => {
        const body = JSON.parse(String(init?.body))
        if (!body.allow_duplicate) {
          return { status: 409, body: { message: 'dup', code: 'conflict', reason: 'import_duplicate', data: { duplicates: [{ part_number: 2, passage_id: 'P9', title: 'Buying Time' }] } } }
        }
        return { status: body.dry_run ? 200 : 201, body: { data: result(!!body.dry_run) } }
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/exam-import')
    await user.upload(await screen.findByLabelText('JSON file', undefined, wait), jsonFile(referenceTest()))
    await user.click(screen.getByRole('button', { name: 'Read file' }))
    await user.click(await screen.findByRole('checkbox', { name: /original/ }, wait))
    await user.click(screen.getByRole('button', { name: 'Check before importing' }))
    expect(await screen.findByText('This content was already imported', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Part 2 matches an existing passage: Buying Time.')).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Import it again anyway' }))
    await user.click(screen.getByRole('button', { name: 'Check before importing' }))
    expect(await screen.findByText(/The check passed/, undefined, wait)).toBeInTheDocument()
    expect(server.calls.at(-1)?.body).toMatchObject({ allow_duplicate: true, dry_run: true })
  })

  it('Listening: Word is unavailable and audio is uploaded through the media endpoint', { timeout: 20000 }, async () => {
    const listening = draft({
      part_number: 1,
      passage: { title: 'Library', body: null, transcript: 'script', audio_asset_id: null },
    }).parts[0]
    const withAudio = { ...draft(), skill: 'LISTENING', parts: [{ ...listening, passage: { ...listening.passage, audio_asset_id: 'M1' } }] }
    let converts = 0
    const server = mockServer({
      ...admin,
      [`POST ${A}/exam-imports/convert`]: () => ({ body: { data: converts++ === 0 ? { ...draft(), skill: 'LISTENING', parts: [listening] } : withAudio } }),
      [`POST ${A}/media`]: { status: 201, body: { data: { id: 'M1', kind: 'AUDIO' } } },
    })
    const user = userEvent.setup()
    renderApp('/admin/exam-import')
    await user.click(await screen.findByRole('radio', { name: 'Listening' }, wait))
    expect(screen.getByRole('radio', { name: /Word/ })).toBeDisabled()
    await user.upload(screen.getByLabelText('JSON file'), jsonFile(referenceTest({ type: 'Listening', part_number: 1, audio_url: 'x.mp3' })))
    await user.click(screen.getByRole('button', { name: 'Read file' }))

    const audio = await screen.findByLabelText(/Audio file/, undefined, wait)
    expect(audio).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /original/ }))
    await user.upload(audio, new File(['x'], 'p1.mp3', { type: 'audio/mpeg' }))
    await user.click(screen.getByRole('button', { name: 'Upload audio' }))
    expect(await screen.findByText('Audio attached.', undefined, wait)).toBeInTheDocument()
    expect(server.calls.some((c) => c.path === `${A}/media` && c.method === 'POST')).toBe(true)
    const last = server.calls.filter((c) => c.path.endsWith('/convert')).at(-1)?.body as { parts: { audio_asset_id?: string }[] }
    expect(last.parts[0].audio_asset_id).toBe('M1')
  })

  it('rejects a wrong file type and an unrelated JSON file with a translated message', async () => {
    mockServer({ ...admin })
    const user = userEvent.setup({ applyAccept: false })
    renderApp('/admin/exam-import')
    const input = await screen.findByLabelText('JSON file', undefined, wait)
    await user.upload(input, new File(['x'], 'notes.txt'))
    await user.click(screen.getByRole('button', { name: 'Read file' }))
    expect(await screen.findByText('Choose a .json file.')).toBeInTheDocument()
    await user.upload(input, jsonFile({ hello: 1 }))
    await user.click(screen.getByRole('button', { name: 'Read file' }))
    expect(await screen.findByText(/this is not a references test file/)).toBeInTheDocument()
  })

  it('reads the Word sample, confirms detected types, then converts reference-shaped JSON', async () => {
    const server = mockServer({ ...admin, [`POST ${A}/exam-imports/convert`]: { body: { data: draft() } } })
    const dir = join(process.cwd(), 'src/features/admin/examImport/fixtures')
    const docx = (name: string, as: string) =>
      new File([readFileSync(join(dir, name))], as, { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
    const user = userEvent.setup({ applyAccept: false })
    renderApp('/admin/exam-import')
    await user.click(await screen.findByRole('radio', { name: /Word/ }, wait))
    await user.upload(screen.getByLabelText(/Question paper/), docx('p2-paper.docx', 'paper.docx'))
    await user.upload(screen.getByLabelText(/Answer key/), docx('p2-key.docx', 'key.docx'))
    await user.click(screen.getByRole('button', { name: 'Read file' }))

    expect(await screen.findByRole('heading', { name: 'Confirm what was detected' }, wait)).toBeInTheDocument()
    expect(screen.getByLabelText('Part number')).toHaveValue('2')
    expect(screen.getByLabelText(/Question type \(Questions 14-20\)/)).toHaveValue('MATCHING_HEADER')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() => expect(server.calls.some((c) => c.path.endsWith('/convert'))).toBe(true), wait)
    const body = server.calls.find((c) => c.path.endsWith('/convert'))?.body as { parts: { format: string; part_number: number; groups: { type: string }[] }[] }
    expect(body.parts[0]).toMatchObject({ format: 'ielts-single-test', part_number: 2 })
    expect(body.parts[0].groups.map((g) => g.type)).toEqual(['MATCHING_HEADER', 'MATCH_TABLE', 'FILL_BLANKS'])
  })

  describe('review and preview of the p1-01 Word files', () => {
    type RefGroup = { type: string; instruction?: string; paragraph?: string; questions: { number: number; question?: string; answer?: string | string[] }[] }
    /** Stands in for the server converter: same payload shapes (statement / template with [[k]] gaps / answers). */
    const serverDraft = (body: { skill: string; module: string; parts: { title: string; part_number: number; passage: string; groups: RefGroup[] }[] }) => ({
      skill: body.skill,
      module: body.module,
      issues: [],
      parts: body.parts.map((p, index) => ({
        index,
        importable: true,
        part_number: p.part_number,
        passage: { title: p.title, body: p.passage, transcript: null, audio_asset_id: null },
        source: 'import:x',
        duplicate: null,
        issues: [],
        groups: p.groups.map((g, gi) => {
          const tri = g.type === 'TFNG'
          return {
            index: gi,
            source_type: g.type,
            skipped: false,
            detected_type: tri ? 'TRUE_FALSE_NOT_GIVEN' : 'SENTENCE_COMPLETION',
            question_type: tri ? 'TRUE_FALSE_NOT_GIVEN' : 'SENTENCE_COMPLETION',
            alternatives: [],
            title: tri ? 'Questions 1-8' : 'Questions 9-16',
            instruction: g.instruction ?? '',
            payload: tri ? {} : { max_words: 1, template: (g.paragraph ?? '').replace(/\{(\d+)\}/g, (_m, n) => `[[${Number(n) - g.questions[0].number + 1}]]`) },
            questions: g.questions.map((q) => {
              const raw = Array.isArray(q.answer) ? q.answer[0] : (q.answer ?? '')
              return tri
                ? { payload: { statement: q.question }, answers: [{ value: raw.replace(' ', '_') }] }
                : { payload: {}, answers: [{ value: raw }] }
            }),
            reference_numbers: { first: g.questions[0].number, last: g.questions.at(-1)?.number },
          }
        }),
      })),
    })

    async function openReview() {
      const server = mockServer({
        ...admin,
        [`POST ${A}/exam-imports/convert`]: (_url, init) => ({ body: { data: serverDraft(JSON.parse(String(init?.body))) } }),
      })
      const dir = join(process.cwd(), 'src/features/admin/examImport/fixtures')
      const docx = (name: string) => new File([readFileSync(join(dir, name))], name, { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
      const user = userEvent.setup({ applyAccept: false })
      renderApp('/admin/exam-import')
      await user.click(await screen.findByRole('radio', { name: /Word/ }, wait))
      await user.upload(screen.getByLabelText(/Question paper/), docx('p1-01-paper.docx'))
      await user.upload(screen.getByLabelText(/Answer key/), docx('p1-01-key.docx'))
      await user.click(screen.getByRole('button', { name: 'Read file' }))
      await user.click(await screen.findByRole('button', { name: 'Continue' }, wait))
      await screen.findByRole('heading', { name: 'Review' }, wait)
      return { server, user }
    }

    it('shows each statement and gap sentence with its answer, and counts per group', { timeout: 30000 }, async () => {
      await openReview()
      const tfng = await screen.findByRole('table', { name: 'Questions and answers of Questions 1-8' }, wait)
      const rows = within(tfng).getAllByRole('row')
      expect(rows).toHaveLength(9)
      expect(within(rows[1]).getByText('Construction of tall buildings in New York City started in the twentieth century.')).toBeInTheDocument()
      expect(within(rows[1]).getByLabelText(/Answer 1 of/)).toHaveValue('FALSE')
      expect(within(rows[4]).getByLabelText(/Answer 4 of/)).toHaveValue('NOT_GIVEN')

      const blanks = screen.getByRole('table', { name: 'Questions and answers of Questions 9-16' })
      const gapRows = within(blanks).getAllByRole('row')
      expect(gapRows).toHaveLength(9)
      expect(within(gapRows[1]).getByText(/\[ 1 \]/)).toBeInTheDocument()
      expect(within(gapRows[1]).getByLabelText(/Answer 1 of/)).toHaveValue('brake')
      expect(within(gapRows[8]).getByLabelText(/Answer 8 of/)).toHaveValue('walking')
      expect(screen.getAllByText('8 questions, 8 answers')).toHaveLength(2)
    })

    it('flags a cleared answer with text, and previews the part with answers hidden until asked', { timeout: 30000 }, async () => {
      const { user } = await openReview()
      const tfng = await screen.findByRole('table', { name: 'Questions and answers of Questions 1-8' }, wait)
      await user.clear(within(tfng).getByLabelText(/Answer 2 of/))
      expect(within(tfng).getByText('Answer missing')).toBeInTheDocument()
      expect(screen.getByText('8 questions, 7 answers')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Preview' }))
      const preview = screen.getByRole('group', { name: 'Preview of part 1' })
      expect(within(preview).getByText(/In fact, New York City remains one of the world/)).toBeInTheDocument()
      expect(within(preview).getByRole('heading', { name: 'Questions 1–8' })).toBeInTheDocument()
      expect(within(preview).getByRole('heading', { name: 'Questions 9–16' })).toBeInTheDocument()
      expect(within(preview).getByText('Construction of tall buildings in New York City started in the twentieth century.')).toBeInTheDocument()
      expect(within(preview).queryAllByRole('radio', { checked: true })).toHaveLength(0)
      expect(within(preview).queryByDisplayValue('brake')).not.toBeInTheDocument()

      await user.click(screen.getByRole('checkbox', { name: 'Show answers' }))
      expect(within(preview).getAllByRole('radio', { checked: true })).toHaveLength(7)
      expect(within(preview).getByDisplayValue('brake')).toBeInTheDocument()
    })
  })
})

describe('Word import: Reading Part 2 heading slots in the preview', () => {
  it('shows the numbers 14-20 above the lettered paragraphs of the passage', { timeout: 30000 }, async () => {
    // Stands in for the server: a "{n}" marker before a paragraph with a bold letter gives that question its paragraph.
    const serverDraft = (body: { parts: { title: string; part_number: number; passage: string; groups: { questions: { number: number }[] }[] }[] }) => {
      const part = body.parts[0]
      const blocks = part.passage.match(/<p[^>]*>.*?<\/p>/gs) ?? []
      const letterFor: Record<number, string> = {}
      blocks.forEach((b, i) => {
        const n = /^<p>\{(\d+)\}<\/p>$/.exec(b)?.[1]
        const letter = /^<p[^>]*><strong>([A-Z])<\/strong>/.exec(blocks[i + 1] ?? '')?.[1]
        if (n && letter) letterFor[Number(n)] = letter
      })
      const group = part.groups[0]
      return {
        skill: 'READING',
        module: 'BOTH',
        issues: [],
        parts: [
          {
            index: 0,
            importable: true,
            part_number: 2,
            passage: { title: part.title, body: blocks.filter((b) => !/^<p>\{\d+\}<\/p>$/.test(b)).join(''), transcript: null, audio_asset_id: null },
            source: 'import:x',
            duplicate: null,
            issues: [],
            groups: [
              {
                index: 0,
                source_type: 'MATCHING_HEADER',
                skipped: false,
                detected_type: 'MATCHING_HEADINGS',
                question_type: 'MATCHING_HEADINGS',
                alternatives: [],
                title: 'Questions 14-20 Matching headings',
                instruction: '',
                payload: { options: [{ label: 'i', text: 'First' }, { label: 'ii', text: 'Second' }], options_reusable: false },
                questions: group.questions.map((q) => ({ payload: { prompt: `Paragraph ${letterFor[q.number]}`, paragraph: letterFor[q.number] }, answers: [{ value: 'i' }] })),
                reference_numbers: { first: 14, last: 20 },
              },
            ],
          },
        ],
      }
    }
    mockServer({ ...admin, [`POST ${A}/exam-imports/convert`]: (_url, init) => ({ body: { data: serverDraft(JSON.parse(String(init?.body))) } }) })
    const dir = join(process.cwd(), 'src/features/admin/examImport/fixtures')
    const docx = (name: string) => new File([readFileSync(join(dir, name))], name, { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
    const user = userEvent.setup({ applyAccept: false })
    renderApp('/admin/exam-import')
    await user.click(await screen.findByRole('radio', { name: /Word/ }, wait))
    await user.upload(screen.getByLabelText(/Question paper/), docx('p2-paper.docx'))
    await user.upload(screen.getByLabelText(/Answer key/), docx('p2-key.docx'))
    await user.click(screen.getByRole('button', { name: 'Read file' }))
    await user.click(await screen.findByRole('button', { name: 'Continue' }, wait))
    await screen.findByRole('heading', { name: 'Review' }, wait)
    await user.click(screen.getByRole('button', { name: 'Preview' }))

    const preview = screen.getByRole('group', { name: 'Preview of part 2' })
    const slots = Array.from(preview.querySelectorAll('.xp-passage .xp-headslot'))
    expect(slots).toHaveLength(7)
    expect(slots.map((s) => s.textContent?.trim())).toEqual(['14', '15', '16', '17', '18', '19', '20'])
    // Each slot sits right above its paragraph, which starts with the bold letter.
    expect(slots.map((s) => s.nextElementSibling?.textContent?.trim().charAt(0))).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G'])
  })
})

describe('Word import: a group with blanks and an options box needs a decision', () => {
  const wordFile = (name: string) =>
    new File([readFileSync(join(process.cwd(), 'src/features/admin/examImport/fixtures', name))], name, {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    })

  async function readHealthInTheWild() {
    const server = mockServer({ ...admin, [`POST ${A}/exam-imports/convert`]: { body: { data: draft() } } })
    const user = userEvent.setup({ applyAccept: false })
    renderApp('/admin/exam-import')
    await user.click(await screen.findByRole('radio', { name: /Word/ }, wait))
    await user.upload(screen.getByLabelText(/Question paper/), wordFile('p1-57-paper.docx'))
    await user.upload(screen.getByLabelText(/Answer key/), wordFile('p1-57-key.docx'))
    await user.click(screen.getByRole('button', { name: 'Read file' }))
    await screen.findByRole('heading', { name: 'Confirm what was detected' }, wait)
    return { server, user }
  }
  const convertGroups = (server: ReturnType<typeof mockServer>) =>
    (server.calls.find((c) => c.path.endsWith('/convert'))?.body as { parts: { groups: { type: string; choices?: string[]; questions: { answer: unknown }[] }[] }[] }).parts[0].groups

  it('blocks Continue until the admin chooses, then sends the options as the word bank for drag and drop', { timeout: 30000 }, async () => {
    const { server, user } = await readHealthInTheWild()
    expect(screen.getByRole('group', { name: /Choose the question type for Questions 10-13/ })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Options found in the file' })).toBeInTheDocument()
    expect(screen.getByText('toxic')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Fill in the blank/ })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: /Drag and drop/ })).not.toBeChecked()
    expect(screen.getByText(/Still to decide: 10-13/)).toBeInTheDocument()
    const next = screen.getByRole('button', { name: 'Continue' })
    expect(next).toBeDisabled()

    await user.click(screen.getByRole('radio', { name: /Drag and drop/ }))
    expect(next).toBeEnabled()
    await user.click(next)
    await waitFor(() => expect(server.calls.some((c) => c.path.endsWith('/convert'))).toBe(true), wait)
    const groups = convertGroups(server)
    expect(groups.map((g) => g.type)).toEqual(['TFNG', 'FILL_BLANKS', 'DRAG_DROP'])
    expect(groups[2].choices).toHaveLength(8)
    expect(groups[2].choices?.[0]).toBe('A. mineral')
    expect(groups[2].questions.map((q) => q.answer)).toEqual(['G. geophagy', 'D. toxic', 'E. clay tablets', 'C. unpleasant'])
  })

  it('fill in the blank sends no word bank', { timeout: 30000 }, async () => {
    const { server, user } = await readHealthInTheWild()
    await user.click(screen.getByRole('radio', { name: /Fill in the blank/ }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() => expect(server.calls.some((c) => c.path.endsWith('/convert'))).toBe(true), wait)
    const groups = convertGroups(server)
    expect(groups[2].type).toBe('FILL_BLANKS')
    expect(groups[2].choices).toBeUndefined()
  })
})
