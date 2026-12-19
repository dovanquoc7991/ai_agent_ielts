import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeReadingDocx, parseReadingDocx, toReferenceTest } from './docxParser'
import { editorToTemplate, gapsIn, gapsToEditor } from './templateGaps'
import { ImportFileError, parseReferenceJson } from './referenceJson'
import { checkDocx, checkJsonFile } from './zipCheck'

const load = (name: string): ArrayBuffer => {
  const b = readFileSync(join(process.cwd(), 'src/features/admin/examImport/fixtures', name))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}

describe('docx parser (reference sample "P2 Buying Time", question paper + key)', () => {
  it('passes the zip pre-check', () => {
    expect(() => checkDocx('p2.docx', load('p2-paper.docx'))).not.toThrow()
    expect(() => checkDocx('p2-key.docx', load('p2-key.docx'))).not.toThrow()
  })

  it('detects part 2 and the three groups with their types', async () => {
    const a = await analyzeReadingDocx(load('p2-paper.docx'))
    expect(a.partNumber).toBe(2)
    expect(a.groups.map((g) => [g.start, g.end, g.detected])).toEqual([
      [14, 20, 'MATCHING_HEADER'],
      [21, 23, 'MATCH_TABLE'],
      [24, 26, 'FILL_BLANKS'],
    ])
  })

  it('builds reference-shaped JSON with answers from the key', async () => {
    const p = await parseReadingDocx(load('p2-paper.docx'), load('p2-key.docx'))
    expect(p.warnings).toEqual([])
    expect(p.title).toBe('Buying Time')
    expect(p.startQuestionNumber).toBe(14)
    expect(p.explanation).not.toBe('')

    const t = toReferenceTest(p, p.partNumber ?? 2)
    expect(t).toMatchObject({ format: 'ielts-single-test', version: 1, type: 'Reading', part_number: 2 })
    expect(t.groups.map((g) => [g.type, g.questions.length])).toEqual([
      ['MATCHING_HEADER', 7],
      ['MATCH_TABLE', 3],
      ['FILL_BLANKS', 3],
    ])
    const [headings, table, blanks] = t.groups
    expect(headings.questions[0]).toMatchObject({ number: 14, answer: 'iv. Two contrasting views on aging' })
    expect(headings.choices?.length).toBeGreaterThanOrEqual(7)
    expect(table.questions.map((q) => q.answer)).toEqual(['C', 'A', 'B'])
    expect(table.choices).toEqual(['A', 'B', 'C', 'D'])
    expect(blanks.questions.map((q) => q.answer)).toEqual([['disease'], ['drugs'], ['wrinkles']])
    expect(blanks.paragraph).toContain('{24}')
    expect(t.passage).not.toContain('<img')
    expect(JSON.stringify(t)).not.toContain('base64')
  })

  it('applies a type override (reports an unrecognised group instead of failing)', async () => {
    const p = await parseReadingDocx(load('p2-paper.docx'), load('p2-key.docx'), { partNumber: 3, kinds: [null, null, 'MCQ'] })
    expect(p.partNumber).toBe(3)
    expect(p.groups).toHaveLength(2)
    expect(p.warnings.map((w) => w.code)).toEqual(['type_not_recognised'])
  })
})

describe('docx parser: real Reading Part 1 files (PO content, single part)', () => {
  const text = (html: string) => new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body.textContent ?? ''
  const typesOf = (g: { type: string; questions: { type?: string }[] }) => [g.type, g.questions.length]

  it('01 Manhattan: passage, 2 groups, 16 answers, explanation without the answer list or summary', async () => {
    const paper = load('p1-01-paper.docx')
    const a = await analyzeReadingDocx(paper)
    expect(a.partNumber).toBe(1)
    expect(a.groups.map((g) => [g.start, g.end, g.detected])).toEqual([
      [1, 8, 'TFNG'],
      [9, 16, 'FILL_BLANKS'],
    ])

    const p = await parseReadingDocx(paper, load('p1-01-key.docx'))
    expect(p.warnings.map((w) => w.code)).toEqual(['images_dropped'])
    expect(p.partNumber).toBe(1)
    expect(p.startQuestionNumber).toBe(1)

    // Passage: starts at the title, ends at the last paragraph, keeps bold, no questions / summary / images.
    const passage = text(p.passageHtml).trim()
    expect(passage.startsWith('Manhattan’s Skyscrapers')).toBe(true)
    expect(passage.endsWith('opportunity and ambition.')).toBe(true)
    expect(passage).toContain('In fact, New York City remains one of the world’s great walking cities')
    expect(passage).not.toContain('READING PASSAGE')
    expect(passage).not.toContain('Questions 1')
    expect(passage).not.toContain('SUMMARY')
    expect(p.passageHtml.startsWith('<p style="text-align:center"><strong>Manhattan’s Skyscrapers</strong></p>')).toBe(true)
    expect(p.passageHtml).not.toContain('<img')
    expect(p.passageHtml.match(/<p[ >]/g)?.length).toBeGreaterThanOrEqual(12)

    expect(p.groups.map(typesOf)).toEqual([
      ['TFNG', 8],
      ['FILL_BLANKS', 8],
    ])
    const [tfng, blanks] = p.groups
    expect(tfng.questions[0].question).toBe('Construction of tall buildings in New York City started in the twentieth century.')
    expect(tfng.questions.map((q) => q.answer)).toEqual(['FALSE', 'TRUE', 'FALSE', 'NOT GIVEN', 'NOT GIVEN', 'TRUE', 'NOT GIVEN', 'TRUE'])
    expect(blanks.questions.map((q) => q.answer)).toEqual([
      ['brake'],
      ['steel'],
      ['laws'],
      ['automobile'],
      ['fog'],
      ['surfaces'],
      ['model'],
      ['walking'],
    ])
    expect(blanks.instruction).toContain('ONE WORD ONLY')
    for (let n = 9; n <= 16; n++) expect(blanks.paragraph).toContain(`{${n}}`)
    expect(blanks.paragraph).toContain('Elisha Otis introduced')
    expect(blanks.paragraph).not.toContain('SUMMARY')
    expect(blanks.paragraph).not.toContain('Từ cuối thế kỷ')

    // Explanation: rich HTML from below the answer list.
    expect(p.explanation).toContain('<strong>')
    expect(p.explanation).toContain('Q1.')
    expect(p.explanation).not.toContain('1. FALSE')
    expect(p.explanation).not.toContain('READING PASSAGE 1 [P1-01]')
  })

  it('02 Ice cream: passage bounds, TFNG 1-8 and fill blanks 9-16', async () => {
    const paper = load('p1-02-paper.docx')
    const a = await analyzeReadingDocx(paper)
    expect(a.partNumber).toBe(1)
    expect(a.groups.map((g) => [g.start, g.end, g.detected])).toEqual([
      [1, 8, 'TFNG'],
      [9, 16, 'FILL_BLANKS'],
    ])

    const p = await parseReadingDocx(paper, load('p1-02-key.docx'))
    const passage = text(p.passageHtml).trim()
    expect(passage.startsWith('The history of ice cream')).toBe(true)
    expect(passage.endsWith('to more inventive varieties.')).toBe(true)
    expect(passage).not.toContain('SUMMARY')
    expect(p.groups.map(typesOf)).toEqual([
      ['TFNG', 8],
      ['FILL_BLANKS', 8],
    ])
    expect(p.groups[0].questions.every((q) => ['TRUE', 'FALSE', 'NOT GIVEN'].includes(String(q.answer)))).toBe(true)
    const blanks = p.groups[1]
    expect(blanks.questions.every((q) => Array.isArray(q.answer) && q.answer[0] !== '')).toBe(true)
    for (let n = 9; n <= 16; n++) expect(blanks.paragraph).toContain(`{${n}}`)
    expect(blanks.paragraph).not.toContain('SUMMARY')
    expect(p.explanation).not.toBe('')
  })
})

describe('docx parser: Word formatting is preserved (not cleaned)', () => {
  const html = (h: string) => new DOMParser().parseFromString(`<body>${h}</body>`, 'text/html').body
  const parse = (k: string) => parseReadingDocx(load(`p1-${k}-paper.docx`), load(`p1-${k}-key.docx`))

  it('01: the Strong-styled title stays bold and centred, the Emphasis subtitle stays italic', async () => {
    const p = await parse('01')
    const body = html(p.passageHtml)
    expect(body.querySelector('p:first-child > strong')?.textContent).toBe('Manhattan’s Skyscrapers')
    expect(body.querySelector('p:first-child')?.getAttribute('style')).toBe('text-align:center')
    expect(body.querySelector('em')?.textContent).toContain('The rise of New York')
    expect(p.passageHtml).not.toMatch(/\uE000|\uE001/)
  })

  it('01: fill-blank template keeps its table, bold gaps and heading alignment, with gaps 9..16', async () => {
    const t = (await parse('01')).groups[1].paragraph ?? ''
    const body = html(t)
    expect(body.querySelectorAll('table tr').length).toBeGreaterThanOrEqual(8)
    expect(body.querySelector('p')?.getAttribute('style')).toBe('text-align:center')
    for (let n = 9; n <= 16; n++) expect(t).toContain(`{${n}}`)
    expect(t).not.toMatch(/<a /)
  })

  it('02: fill-blank template keeps nested bullet lists and bold headings, with gaps 9..16', async () => {
    const t = (await parse('02')).groups[1].paragraph ?? ''
    const body = html(t)
    expect(body.querySelectorAll('ul').length).toBeGreaterThanOrEqual(3)
    expect(body.querySelector('ul ul li')).not.toBeNull()
    expect(body.querySelectorAll('li strong').length).toBeGreaterThanOrEqual(8)
    for (let n = 9; n <= 16; n++) expect(t).toContain(`{${n}}`)
  })

  it('explanations keep underline and highlight', async () => {
    for (const k of ['01', '02']) {
      const p = await parse(k)
      expect(p.explanation).toContain('<u>')
      expect(p.explanation).toContain('<mark>')
      expect(p.explanation).toContain('<strong>')
    }
  })

  it('gap markers round-trip between the template and the editor chips', () => {
    const tpl = '<p>Elisha <strong>[[1]]</strong> and [[2]].</p>'
    const editor = gapsToEditor(tpl)
    expect(editor).toContain('data-gap="1"')
    expect(editor).not.toContain('[[1]]')
    expect(editorToTemplate(editor)).toBe(tpl)
    expect([...gapsIn(editor)]).toEqual([1, 2])
    expect([...gapsIn(editorToTemplate(editor).replace('[[2]]', ''))]).toEqual([1])
  })
})

describe('pre-checks', () => {
  const code = (fn: () => void) => {
    try {
      fn()
    } catch (e) {
      return e instanceof ImportFileError ? e.code : 'other'
    }
    return null
  }

  it('rejects wrong extensions, oversize files and non-zip content', () => {
    expect(code(() => checkDocx('a.txt', load('p2-paper.docx')))).toBe('file_not_docx')
    expect(code(() => checkDocx('a.docx', new ArrayBuffer(11 * 1024 * 1024)))).toBe('file_too_large')
    expect(code(() => checkDocx('a.docx', new TextEncoder().encode('not a zip at all, just text').buffer as ArrayBuffer))).toBe('docx_invalid')
    expect(code(() => checkJsonFile({ name: 'a.docx', size: 10 }))).toBe('file_not_json')
    expect(code(() => checkJsonFile({ name: 'a.json', size: 3 * 1024 * 1024 }))).toBe('file_too_large')
  })

  it('rejects a zip whose central directory declares too many entries', () => {
    const real = new Uint8Array(load('p2-paper.docx')).slice()
    const view = new DataView(real.buffer)
    for (let i = real.length - 22; i >= 0; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        view.setUint16(i + 10, 600, true)
        break
      }
    }
    expect(code(() => checkDocx('a.docx', real.buffer as ArrayBuffer))).toBe('docx_too_many_entries')
  })
})

describe('reference JSON containers', () => {
  const one = {
    format: 'ielts-single-test',
    type: 'Reading',
    title: 'T',
    part_number: 2,
    id: 99,
    created_at: 'x',
    groups: [{ type: 'FILL_BLANKS', section_id: 5, questions: [{ number: 1, answers: ['a', 'b'] }] }, { type: 'TFNG', questions: [{ number: 2, answers: ['TRUE'] }] }],
  }

  it('accepts a single object, an array and { tests }, keeps extra fields and normalizes answers[]', () => {
    for (const raw of [one, [one, one], { tests: [one] }]) {
      const tests = parseReferenceJson(JSON.stringify(raw))
      expect(tests.length).toBe(Array.isArray(raw) ? 2 : 1)
      expect(tests[0].id).toBe(99)
      expect(tests[0].groups[0].section_id).toBe(5)
      expect(tests[0].groups[0].questions[0].answer).toEqual(['a', 'b'])
      expect(tests[0].groups[1].questions[0].answer).toBe('TRUE')
    }
  })

  it('reports invalid input with a code', () => {
    const c = (text: string) => {
      try {
        parseReferenceJson(text)
      } catch (e) {
        return (e as ImportFileError).code
      }
      return null
    }
    expect(c('{nope')).toBe('json_invalid')
    expect(c('[]')).toBe('json_empty')
    expect(c(JSON.stringify({ ...one, format: 'x' }))).toBe('json_format')
    expect(c(JSON.stringify({ ...one, type: 'Writing' }))).toBe('json_type')
    expect(c(JSON.stringify({ ...one, title: ' ' }))).toBe('json_title')
    expect(c(JSON.stringify({ ...one, groups: null }))).toBe('json_groups')
    expect(c(JSON.stringify({ ...one, part_number: 9 }))).toBe('json_part')
  })
})

describe('docx parser: "57 p1 Health in the wild" (options box before the type is known)', () => {
  const paper = () => load('p1-57-paper.docx')
  const key = () => load('p1-57-key.docx')
  const OPTIONS = ['A. mineral', 'B. plants', 'C. unpleasant', 'D. toxic', 'E. clay tablets', 'F. nutritional', 'G. geophagy', 'H. harmless']

  it('flags Questions 10-13 as ambiguous and extracts the A-H box (a one-cell table)', async () => {
    const a = await analyzeReadingDocx(paper())
    expect(a.groups.map((g) => [g.start, g.end, g.detected, g.ambiguity !== null])).toEqual([
      [1, 4, 'TFNG', false],
      [5, 9, 'FILL_BLANKS', false],
      [10, 13, 'DRAG_DROP', true],
    ])
    expect(a.groups[2].ambiguity).toEqual({ candidates: ['FILL_BLANKS', 'DRAG_DROP'], suggested: 'DRAG_DROP', options: OPTIONS })
  })

  it('reads the "Question n: ... Answer: x" key, with the option letter as a hint', async () => {
    const p = await parseReadingDocx(paper(), key(), { kinds: [null, null, 'DRAG_DROP'] })
    expect(p.warnings.map((w) => w.code)).toEqual(['images_dropped'])
    expect(p.groups.map((g) => [g.type, g.questions.length])).toEqual([['TFNG', 4], ['FILL_BLANKS', 5], ['DRAG_DROP', 4]])
    expect(p.groups[0].questions.map((q) => q.answer)).toEqual(['TRUE', 'FALSE', 'NOT GIVEN', 'TRUE'])
    expect(p.groups[1].questions.map((q) => q.answer)).toEqual([['pith'], ['terpenes'], ['alkaloid'], ['drug'], ['unpleasant']])
    expect(p.groups[2].choices).toEqual(OPTIONS)
    expect(p.groups[2].questions.map((q) => q.answer)).toEqual(['G. geophagy', 'D. toxic', 'E. clay tablets', 'C. unpleasant'])
    expect(p.groups[2].paragraph).toContain('{13}')
    expect(p.groups[2].paragraph).not.toContain('mineral')
  })

  it('fill-blank choice sends no word bank, keeps the answers as words and drops the box from the text', async () => {
    const p = await parseReadingDocx(paper(), key(), { kinds: [null, null, 'FILL_BLANKS'] })
    const g = p.groups[2]
    expect(g.type).toBe('FILL_BLANKS')
    expect(g.choices).toBeUndefined()
    expect(g.paragraph).not.toContain('mineral')
    expect(g.paragraph).toContain('{10}')
    expect(g.questions.map((q) => q.answer)).toEqual([['geophagy'], ['toxic'], ['clay tablets', 'tablets'], ['unpleasant']])
  })
})

describe('docx parser: "Buying Time" Reading Part 2 against the PO spec', () => {
  const text = (html: string) => new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body.textContent ?? ''
  const HEADINGS = [
    'i. Lifestyle choices that could help us to live longer',
    'ii. The process of aging in individual cells',
    'iii. Research into telomerase and its effects',
    'iv. Two contrasting views on aging',
    'v. Medication would only have a limited effect on controlling aging',
    'vi. The focus of future research',
    'vii. A research focus on extending healthy life rather than life itself',
    'viii. Medical uses of telomerase',
  ]

  it('takes the passage from the title line to the last sentence, with a heading slot above each lettered paragraph', async () => {
    const p = await parseReadingDocx(load('p2-paper.docx'), load('p2-key.docx'))
    expect(p.partNumber).toBe(2)
    expect(p.passageHtml.startsWith('<p><strong>Buying Time</strong></p>')).toBe(true)
    expect(text(p.passageHtml)).not.toMatch(/READING PASSAGE|Read the text|Questions 14|List of Headings/)
    expect(text(p.passageHtml).trim().endsWith('therefore help us to lengthen our healthy lives.')).toBe(true)
    // The paper repeats "17" above paragraph G: the slots are still 14..20 in order, each above its bold letter.
    expect(Array.from(p.passageHtml.matchAll(/<p>\{(\d+)\}<\/p><p>(?:<[^>]+>)*<strong>([A-G])<\/strong>/g)).map((m) => `${m[1]}${m[2]}`)).toEqual([
      '14A', '15B', '16C', '17D', '18E', '19F', '20G',
    ])
    expect(p.passageHtml).not.toContain('[A]')
  })

  it('builds the three groups with the exact instructions and the key answers', async () => {
    const p = await parseReadingDocx(load('p2-paper.docx'), load('p2-key.docx'))
    expect(p.warnings).toEqual([])
    expect(p.groups.map((g) => [g.type, g.questions.length])).toEqual([['MATCHING_HEADER', 7], ['MATCH_TABLE', 3], ['FILL_BLANKS', 3]])
    const [headings, researchers, sentences] = p.groups
    expect(headings.choices).toEqual(HEADINGS)
    expect(text(headings.instruction ?? '')).toContain('List of Headings')
    expect(headings.questions.map((q) => q.number)).toEqual([14, 15, 16, 17, 18, 19, 20])
    expect(headings.questions.every((q) => HEADINGS.includes(String(q.answer)))).toBe(true)
    expect(text(researchers.instruction ?? '')).toBe('Choose the correct researcher, A–D, for each statement.')
    expect(researchers.choices).toEqual(['A', 'B', 'C', 'D'])
    expect(text(researchers.imgContent ?? '')).toContain('Elizabeth Blackburn')
    for (const name of ['List of Researchers', 'Elizabeth Blackburn', 'Dr Michael Fossil', 'Dr Elissa Appel', 'Dr Christian Werner']) expect(text(researchers.imgContent ?? '')).toContain(name)
    expect(text(researchers.imgContent ?? '')).not.toMatch(/Consuming too much food/)
    expect(researchers.questions.map((q) => [q.number, q.answer])).toEqual([[21, 'C'], [22, 'A'], [23, 'B']])
    expect(text(sentences.instruction ?? '')).toBe('Complete the sentences. Write ONE WORD ONLY from the text for each answer.')
    expect(sentences.questions.map((q) => q.answer)).toEqual([['disease'], ['drugs'], ['wrinkles']])
  })
})
