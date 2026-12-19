/**
 * Browser port of the references importer `docx-test-parser.ts` (docs/architecture/EXAM_IMPORT.md section 1.2).
 *
 * Parses two Word files (question paper + answer key) of an IELTS Reading part into the references
 * single-test JSON shape (`ielts-single-test`). The same heuristics as the reference are kept so both
 * sites read the same files; differences from the reference (PO decision 2026-12-19, ADR-022):
 * - images are dropped and counted (`images_dropped` warning), text colour, font and size are not kept (not in the server allow-list);
 * - parser warnings are structured `{code, params}` (translated in the UI) instead of English strings;
 * - `mammoth` is loaded lazily, so it is not part of the main bundle.
 * The result is only a draft: the server validates and sanitizes it.
 */
import { TEST_JSON_FORMAT, TEST_JSON_VERSION, type ReferenceGroup, type ReferenceTest } from './referenceJson'

export interface ParserWarning {
  code: string
  params?: Record<string, string | number>
}

export interface ParsedReadingTest {
  title: string
  partNumber: number | null
  startQuestionNumber: number | null
  passageHtml: string
  explanation: string
  groups: ReferenceGroup[]
  warnings: ParserWarning[]
}

interface Block {
  html: string
  lines: string[]
  isTable: boolean
}

interface MammothElement {
  type: string
  children?: MammothElement[]
  styleId?: string | null
  styleName?: string | null
  isBold?: boolean
  alignment?: string | null
  indent?: { start?: string; hanging?: string; firstLine?: string }
  numbering?: unknown
  value?: string
}

interface GroupHeader {
  start: number
  end: number
  rest: string
  label: string
}

type AnswerKey = Map<number, string>

const GROUP_HEADER = /^questions?\s+(\d{1,3})(?:\s*(?:[-–—]|to|and|&)\s*(\d{1,3}))?\b[\s:.,–-]*(.*)$/i
const LONE_LETTER = /^[A-J][.)]?$/
const LABELLED_OPTION = /^([A-J])[.)]\s*(\S.*)$/
const MATCHING_OPTION = /^([A-J])[.)]?\s+(\S.*)$/
const BLANK_RUN = '[.…_]{3,}'
/** Key line "Question 10: <statement> Answer: geophagy  (G)"; the last "Answer:" wins. */
const QUESTION_ANSWER_LINE = /^\s*question\s+(\d{1,3})\s*[:.\-–]\s*.*\banswer\s*:\s*(\S.*)$/i
/** "TRUEMoreover, ..." (the explanation starts right after the answer): keep only the TRUE/FALSE/NOT GIVEN/YES/NO token. */
const GLUED_TRI_STATE = /^(NOT GIVEN|TRUE|FALSE|YES|NO)(?=\s*[A-Z][a-z]).*$/

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim() // \s also matches non-breaking spaces

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const paragraphs = (lines: string[]) => lines.map((l) => `<p>${esc(l)}</p>`).join('')

const range = (start: number, end: number) => Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i)

function replaceTextRange(root: ParentNode, start: number, end: number, replacement: string) {
  const nodes: Text[] = []
  const collect = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      nodes.push(node as Text)
      return
    }
    node.childNodes.forEach(collect)
  }
  collect(root as Node)

  let offset = 0
  let inserted = false
  for (const node of nodes) {
    const nodeStart = offset
    const nodeEnd = nodeStart + node.data.length
    offset = nodeEnd
    if (nodeEnd <= start || nodeStart >= end) continue

    const localStart = Math.max(0, start - nodeStart)
    const localEnd = Math.min(node.data.length, end - nodeStart)
    if (!inserted) {
      node.data = node.data.slice(0, localStart) + replacement + node.data.slice(localEnd)
      inserted = true
    } else {
      node.data = node.data.slice(localEnd)
    }
  }
}

function transformFillBlankHtml(html: string, start: number, end: number, sequence: { next: number }): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  const root = doc.body
  const getText = () => root.textContent ?? ''

  const label = getText().match(/^\s*(\d{1,3})[.)]?\s+(?=\D)/)
  if (label && Number(label[1]) >= start && Number(label[1]) <= end) {
    sequence.next = Number(label[1])
    const labelStart = label.index ?? 0
    replaceTextRange(root, labelStart, labelStart + label[0].length, label[0].replace(label[0].trim(), ''))
  }

  const text = getText()
  const blankPattern = /(?:(\d{1,3})\s*)?([.…_]{3,})/g
  const replacements: { start: number; end: number; value: string }[] = []
  for (const match of text.matchAll(blankPattern)) {
    const explicitNumber = match[1] ? Number(match[1]) : null
    const number = explicitNumber !== null && explicitNumber >= start && explicitNumber <= end ? explicitNumber : sequence.next
    sequence.next = number + 1
    const matchStart = match.index ?? 0
    replacements.push({ start: matchStart, end: matchStart + match[0].length, value: `{${number}}` })
  }

  replacements.reverse().forEach(({ start: from, end: to, value }) => replaceTextRange(root, from, to, value))
  return root.innerHTML
}

function originalChoiceListHtml(blocks: Block[], title: string, choiceCount: number): string {
  const start = blocks.findIndex((block) => block.lines.some((line) => line.toLowerCase() === title.toLowerCase()))
  if (start < 0) return ''

  const selected: Block[] = []
  for (const block of blocks.slice(start)) {
    selected.push(block)
    const optionCount = mergeLabels(selected.flatMap((item) => item.lines)).filter((line) => LABELLED_OPTION.test(line)).length
    if (optionCount >= choiceCount) break
  }
  return selected.map((block) => block.html).join('')
}

/**
 * A legend written as a Word table (a title row, then one row per option: "A." | name) as one paragraph per row, so
 * each option stays on one line ("A. Elizabeth Blackburn") once the server turns the HTML into text; paragraphs
 * inside cells would otherwise split the letter from its words. Anything that is not a table is kept as is.
 */
function legendRowsHtml(html: string): string {
  if (!/<table/i.test(html)) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const rows = Array.from(doc.querySelectorAll('tr')).map((row) => {
    const cells = Array.from(row.cells).map((cell) => cell.innerHTML.replace(/<\/?p\b[^>]*>/gi, ' ').replace(/\s+/g, ' ').trim())
    return `<p>${cells.filter(Boolean).join(' ')}</p>`
  })
  return rows.join('') + Array.from(doc.body.children).filter((el) => el.tagName !== 'TABLE').map((el) => el.outerHTML).join('')
}

// ---------------------------------------------------------------- reading docx

/**
 * Paragraph alignment and indentation are not reachable from a mammoth style map, so the transform tags
 * each such paragraph with an invisible marker run ("\uE000<n>\uE001"); `applyParagraphStyles` turns it into
 * an inline style (only the safe properties the editor and the server sanitizer allow) and removes it.
 */
const MARKER = /\uE000(\d+)\uE001/
const ALIGN: Record<string, string> = { center: 'center', right: 'right', end: 'right', both: 'justify', justify: 'justify' }
const PLAIN_PARAGRAPH_STYLES = new Set(['', 'normal', 'normal (web)', 'body text', 'list paragraph'])

const PLAIN_RUN = {
  styleId: null,
  styleName: null,
  isBold: false,
  isItalic: false,
  isUnderline: false,
  isStrikethrough: false,
  isAllCaps: false,
  isSmallCaps: false,
  verticalAlignment: 'baseline',
  highlight: null,
  font: null,
  fontSize: null,
}

const twipsToPt = (twips: string | number | undefined) => (twips === undefined ? 0 : Math.round(Number(twips) / 2) / 10)

function paragraphCss(element: MammothElement): string {
  const css: string[] = []
  const align = ALIGN[(element.alignment ?? '').toLowerCase()]
  if (align) css.push(`text-align:${align}`)
  const start = twipsToPt(element.indent?.start)
  if (start > 0) css.push(`margin-left:${start}pt`)
  const hanging = twipsToPt(element.indent?.hanging)
  const firstLine = twipsToPt(element.indent?.firstLine)
  if (hanging > 0) css.push(`text-indent:-${hanging}pt`)
  else if (firstLine > 0) css.push(`text-indent:${firstLine}pt`)
  return css.join(';')
}

function makeParagraphTagger(styles: string[]) {
  const tag = (element: MammothElement): MammothElement => {
    const children = element.children?.map(tag)
    const out = children ? { ...element, children } : { ...element }
    if (out.type === 'paragraph' && !out.numbering && children?.length && PLAIN_PARAGRAPH_STYLES.has((out.styleName ?? '').toLowerCase())) {
      const css = paragraphCss(out)
      if (css) {
        styles.push(css)
        const marker: MammothElement = {
          type: 'run',
          // Every run property is explicit: mammoth treats an undefined highlight as a highlighted run.
          ...PLAIN_RUN,
          children: [{ type: 'text', value: `\uE000${styles.length - 1}\uE001` }],
        }
        out.children = [marker, ...children]
      }
    }
    return out
  }
  return tag
}

function applyParagraphStyles(root: HTMLElement, styles: string[]) {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const found: Text[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (MARKER.test((n as Text).data)) found.push(n as Text)
  for (const node of found) {
    const css = styles[Number(node.data.match(MARKER)![1])]
    const block = node.parentElement
    if (block && block !== root && css) block.setAttribute('style', css)
    node.data = node.data.replace(MARKER, '')
  }
}

interface ReadResult {
  blocks: Block[]
  imageCount: number
}

async function readBlocks(buffer: ArrayBuffer): Promise<ReadResult> {
  const mammoth = await import('mammoth')
  let imageCount = 0
  const paragraphStyles: string[] = []
  const { value } = await mammoth.convertToHtml(
    // The browser build reads `arrayBuffer`; the node build (used by Vitest) reads `buffer`.
    { arrayBuffer: buffer, buffer } as { arrayBuffer: ArrayBuffer },
    {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      transformDocument: makeParagraphTagger(paragraphStyles) as any,
      // Named character styles (the title of the real files is "Strong"), underline and highlight are not mapped
      // by mammoth's defaults; bold/italic/strike/sup/sub/lists/tables/headings are.
      styleMap: ["r[style-name='Strong'] => strong", "r[style-name='Emphasis'] => em", 'u => u', 'strike => s', 'highlight => mark'],
      // Images are not imported (ADR-022): never embed the bytes, only count them.
      convertImage: mammoth.images.imgElement(async () => {
        imageCount += 1
        return { src: '' }
      }),
    },
  )
  const doc = new DOMParser().parseFromString(`<body>${value}</body>`, 'text/html')
  doc.querySelectorAll('img').forEach((img) => img.remove())
  applyParagraphStyles(doc.body, paragraphStyles)
  // Word bookmarks come out as empty `<a id>`; they carry nothing for the editor or the server.
  doc.querySelectorAll('a:not([href])').forEach((a) => a.replaceWith(...Array.from(a.childNodes)))

  const blocks = Array.from(doc.body.children).map((el) => {
    const isTable = el.tagName === 'TABLE'
    const copy = el.cloneNode(true) as Element
    copy.querySelectorAll('br').forEach((br) => br.replaceWith(' '))
    // Several paragraphs in one cell (an options box) must not run together ("unpleasantD").
    copy.querySelectorAll('td p, th p').forEach((p) => p.append(' '))
    const cellSelector = isTable ? 'td,th' : el.matches('ul,ol') ? 'li' : null
    const parts = cellSelector ? Array.from(copy.querySelectorAll(cellSelector)).map((c) => c.textContent) : [copy.textContent]
    return { html: el.outerHTML, isTable, lines: parts.map(clean).filter(Boolean) }
  })
  return { blocks, imageCount }
}

/** The "SUMMARY, P1-01: ..." box after the question groups is an extra (PO decision): never imported. */
function dropTrailingSummary(blocks: Block[]): Block[] {
  const firstHeader = blocks.findIndex((b) => headerOf(b) !== null)
  if (firstHeader < 0) return blocks
  const at = blocks.findIndex((b, i) => i > firstHeader && /^summary\b/i.test(b.lines[0] ?? ''))
  return at < 0 ? blocks : blocks.slice(0, at)
}

function headerOf(block: Block): GroupHeader | null {
  const first = block.lines[0]
  const m = first?.match(GROUP_HEADER)
  if (!m) return null
  const rest = clean(m[3])
  return {
    start: Number(m[1]),
    end: m[2] ? Number(m[2]) : Number(m[1]),
    rest,
    label: clean(first.slice(0, first.length - m[3].length)).replace(/[:.,\s]+$/, ''),
  }
}

// ------------------------------------------------------------------- answer key

/** "27 I — loans 28 G — x 36 YES 37 NOT GIVEN" on a single line -> [[27, "I — loans"], ...] */
function splitInlineAnswers(line: string): [number, string][] | null {
  const starts = Array.from(line.matchAll(/(?<![\d.])(\d{1,3})\s+(?=(?:[A-J]\s*[—–-]\s|(?:YES|NO|NOT GIVEN|TRUE|FALSE|NG)\b))/gi))
  if (starts.length < 2 || starts[0].index !== 0) return null
  return starts.map((m, i) => {
    const from = (m.index ?? 0) + m[0].length
    const to = starts[i + 1]?.index ?? line.length
    return [Number(m[1]), clean(line.slice(from, to))] as [number, string]
  })
}

function parseKey(blocks: Block[]): { answers: AnswerKey; title: string; explanation: string } {
  const answers: AnswerKey = new Map()
  const set = (n: number, v: string, replace = false) => {
    if (v && (replace || !answers.has(n))) answers.set(n, clean(v))
  }

  const ingest = (n1: number, n2: number | null, raw: string) => {
    const v = raw.replace(/^answers?(?:\s*key)?\s*[:-]?\s*/i, '').trim()
    if (n2 !== null && n2 > n1 && n2 - n1 < 10) {
      const items = v.split(/\s*(?:,|&|\band\b|\/)\s*|\s+/).filter(Boolean)
      if (items.length === n2 - n1 + 1) {
        items.forEach((item, i) => set(n1 + i, item))
        return
      }
    }
    set(n1, v)
  }

  const ingestNumberedCells = (raw: string) => {
    const entries = Array.from(raw.matchAll(/(\d{1,3})[.)]\s*/g))
    entries.forEach((entry, index) => {
      const number = Number(entry[1])
      const answerStart = (entry.index ?? 0) + entry[0].length
      const answerEnd = entries[index + 1]?.index ?? raw.length
      const answer = raw.slice(answerStart, answerEnd).trim()
      if (answer) set(number, answer)
    })
  }

  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index]
    if (block.isTable) continue
    for (const line of block.lines) {
      const detail = line.match(/^\s*(\d{1,3})\b.*?\banswer\s*key\s*[:-]\s*(.+)$/i)
      if (detail) {
        set(Number(detail[1]), clean(detail[2]), true)
        continue
      }
      const labelled = line.match(QUESTION_ANSWER_LINE)
      if (labelled) set(Number(labelled[1]), clean(labelled[2]).replace(GLUED_TRI_STATE, '$1'), true)
    }
  }

  const summaryPattern = /(\d{1,3})\s+(?=[ivxlcdm]{1,6}\s*[.)]|[a-h]\s*[.)]|[a-z])/gi
  const ingestSummary = (raw: string) => {
    const text = raw.replace(/^\s*answer\s*keys?\s*[|:–-]?\s*/i, '').trim()
    const entries = Array.from(text.matchAll(summaryPattern))
    entries.forEach((entry, index) => {
      const number = Number(entry[1])
      const valueStart = (entry.index ?? 0) + entry[0].length
      const valueEnd = entries[index + 1]?.index ?? text.length
      const answer = text.slice(valueStart, valueEnd).replace(/^[|:–-]\s*/, '').trim()
      if (answer) set(number, answer)
    })
  }

  for (const block of blocks) {
    if (block.isTable) {
      block.lines.forEach((cell, i) => {
        if (/^\d{1,3}$/.test(cell) && block.lines[i + 1] && !/^\d{1,3}$/.test(block.lines[i + 1])) {
          ingest(Number(cell), null, block.lines[i + 1])
        }
        ingestNumberedCells(cell)
        ingestSummary(cell)
      })
      continue
    }
    for (const line of block.lines) {
      if (/^\s*\d{1,3}\b.*?\banswer\s*key\s*[:-]/i.test(line) || QUESTION_ANSWER_LINE.test(line)) continue
      const inline = splitInlineAnswers(line)
      if (inline) {
        inline.forEach(([number, value]) => set(number, value))
        continue
      }
      if (/answer\s*keys?\b/i.test(line)) ingestSummary(line)
      if (Array.from(line.matchAll(/\d{1,3}[.)]\s*/g)).length > 1) {
        ingestNumberedCells(line)
        continue
      }
      const m = line.match(/^(\d{1,3})(?:\s*[-–&,]\s*(\d{1,3}))?\s*[.):\-–]?\s+(.+)$/)
      if (m) ingest(Number(m[1]), m[2] ? Number(m[2]) : null, m[3])
    }
  }

  const firstLine = blocks.flatMap((b) => b.lines)[0] ?? ''
  const t = firstLine.match(/^[^:\d][^:]{0,24}:\s*(.+)$/)
  return {
    answers,
    title: t ? clean(t[1]) : '',
    explanation: explanationBlocks(blocks)
      .map((block) => block.html)
      .join(''),
  }
}

/** The solution text below a leading numbered answer list ("1. FALSE" ...); the whole file when there is no such list. */
function explanationBlocks(blocks: Block[]): Block[] {
  let runEnd = -1
  let count = 0
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]
    if (b.lines.length === 0) continue
    if (!b.isTable && b.lines.length === 1 && /^\d{1,3}\s*[.)]\s*\S/.test(b.lines[0])) {
      count += 1
      runEnd = i
    } else if (count >= 3) {
      break
    } else {
      count = 0
      runEnd = -1
    }
  }
  return count >= 3 ? blocks.slice(runEnd + 1).filter((b) => b.lines.length > 0) : blocks
}

// ---------------------------------------------------------------------- helpers

function isItemLine(line: string, start: number, end: number): boolean {
  if (/^list of\b/i.test(line) || LONE_LETTER.test(line) || LABELLED_OPTION.test(line)) return true
  if (new RegExp(BLANK_RUN).test(line)) return true
  const m = line.match(/^(\d{1,3})[.)]?(?:\s|$)/)
  return !!m && Number(m[1]) >= start && Number(m[1]) <= end
}

/** Heading + any instruction text that precedes the first question item. */
function splitInstruction(blocks: Block[], hdr: GroupHeader, cue?: RegExp): { instruction: string; rest: Block[] } {
  const lines: string[] = []
  let i = 1
  for (; i < blocks.length; i++) {
    const b = blocks[i]
    if (b.lines.length === 0) continue
    if (cue ? !cue.test(b.lines[0]) : b.isTable || b.lines.some((l) => isItemLine(l, hdr.start, hdr.end))) break
    lines.push(...b.lines)
  }
  return {
    instruction: paragraphs([hdr.rest, ...lines].filter(Boolean)),
    rest: blocks.slice(i),
  }
}

function numberedItems(lines: string[], start: number, end: number): Map<number, string> {
  const map = new Map<number, string>()
  lines.forEach((line, i) => {
    const m = line.match(/^(\d{1,3})[.)]?(?:\s+(.*))?$/)
    if (!m) return
    const n = Number(m[1])
    if (n < start || n > end || map.has(n)) return
    let text = m[2] ?? ''
    const next = lines[i + 1]
    if (!text && next && !/^\d{1,3}[.)]?$/.test(next)) text = next
    map.set(n, text.trim())
  })
  return map
}

/** "A." followed by its text on the next line -> "A. text". */
function mergeLabels(lines: string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const next = lines[i + 1]
    if (LONE_LETTER.test(line) && next && !LONE_LETTER.test(next)) {
      out.push(`${line.replace(/[.)]$/, '')}. ${next}`)
      i++
    } else {
      out.push(line)
    }
  }
  return out
}

function matchingOptions(lines: string[]): string[] {
  return mergeLabels(lines).flatMap((line) => {
    const markers = Array.from(line.matchAll(/([A-H])[.)]?\s+(?=[A-Z])/g))
    return markers.flatMap((marker, index) => {
      const start = (marker.index ?? 0) + marker[0].length
      const end = markers[index + 1]?.index ?? line.length
      const text = line.slice(start, end).trim()
      return text ? [`${marker[1]}. ${text}`] : []
    })
  })
}

function matchingGrid(blocks: Block[], start: number, end: number) {
  for (const block of blocks) {
    if (!block.isTable) continue
    const table = new DOMParser().parseFromString(block.html, 'text/html').querySelector('table')
    if (!table) continue
    const rows = Array.from(table.rows).map((row) => Array.from(row.cells).map((cell) => clean(cell.textContent)))
    const header = rows.find((row) => {
      const letters = row.slice(1).filter((cell) => /^[A-H][.)]?$/.test(cell))
      return letters.length >= 3 && letters.length === row.length - 1
    })
    if (!header) continue

    const choices = header.slice(1).map((cell) => cell.match(/^([A-H])/)![1])
    const questions = rows.flatMap((row) => {
      const item = row[0]?.match(/^(\d{1,3})[.)]?\s+(.+)$/)
      if (!item || row.length !== choices.length + 1) return []
      const number = Number(item[1])
      return number >= start && number <= end ? [{ number, question: item[2].trim() }] : []
    })
    if (questions.length > 0) return { choices, questions }
  }
  return null
}

function resolveChoice(value: string | undefined, choices: string[]): string {
  if (!value) return ''
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
  const exact = choices.find((c) => norm(c) === norm(value))
  if (exact) return exact
  const label = (s: string) => s.match(/^([A-Za-z]+|\d+)\s*[.)]?(?:\s|$)/)?.[1]?.toLowerCase()
  const wanted = label(value)
  return wanted ? (choices.find((c) => label(c) === wanted) ?? '') : ''
}

/** The key may repeat the option letter after the word: "geophagy  (G)", also with an arrow in between. */
const OPTION_LETTER_HINT = /[^\p{L}\p{N})]*\([A-J]\)\s*$/u

/** "(clay) tablets" -> "clay tablets" and "tablets": the bracketed word is optional. */
function withOptionalWords(answer: string): string[] {
  const m = answer.match(/^(.*?)\(([^)]+)\)(.*)$/)
  if (!m) return [answer]
  return [clean(m[1] + m[2] + m[3]), clean(m[1] + m[3])].filter(Boolean)
}

/** A drag-and-drop answer: the option letter in the key ("geophagy (G)"), else the label or the words of an option. */
function resolveDragAnswer(value: string | undefined, choices: string[]): string {
  const hint = value?.match(/\(([A-J])\)\s*$/)?.[1]
  const byHint = hint ? choices.find((c) => c.startsWith(`${hint}.`)) : undefined
  if (byHint) return byHint
  const direct = resolveChoice(value, choices)
  if (direct) return direct
  const words = (s: string) => s.toLowerCase().replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()
  const wanted = words((value ?? '').replace(OPTION_LETTER_HINT, ''))
  return wanted ? (choices.find((c) => words(c.replace(/^[A-J][.)]\s*/, '')) === wanted) ?? '') : ''
}

function normalizeTriState(value: string | undefined, yesNo: boolean): string | null {
  const u = (value ?? '').toUpperCase().replace(/[^A-Z ]/g, '').trim()
  if (['NG', 'NOT GIVEN', 'NOTGIVEN'].includes(u)) return 'NOT GIVEN'
  if (yesNo) return u === 'Y' || u === 'YES' ? 'YES' : u === 'N' || u === 'NO' ? 'NO' : null
  return u === 'T' || u === 'TRUE' ? 'TRUE' : u === 'F' || u === 'FALSE' ? 'FALSE' : null
}

// ----------------------------------------------------------------- group builders

export type GroupKind = 'MATCHING_HEADER' | 'TFNG' | 'YNNG' | 'MATCH_TABLE' | 'DRAG_DROP' | 'FILL_BLANKS' | 'MULTI' | 'MCQ'

export const GROUP_KINDS: readonly GroupKind[] = [
  'MATCHING_HEADER',
  'TFNG',
  'YNNG',
  'MATCH_TABLE',
  'DRAG_DROP',
  'FILL_BLANKS',
  'MULTI',
  'MCQ',
]

const DRAG_CUE = /drag\s*(?:and|&)\s*drop|using the list of (?:words|phrases|options)/

/** Matches "A." "B." ... in sequence (starting at `firstLetter`) inside one line. */
function labelledChain(line: string, firstLetter: string) {
  const out: { letter: string; at: number; textAt: number }[] = []
  let expected = firstLetter
  for (const m of line.matchAll(/(?:^|\s|(?<=[a-z]))([A-J])[.)]\s*(?=\S)/g)) {
    if (m[1] !== expected) continue
    const index = m.index ?? 0
    out.push({ letter: m[1], at: index + (m[0].length - m[0].trimStart().length), textAt: index + m[0].length })
    expected = String.fromCharCode(expected.charCodeAt(0) + 1)
  }
  return out
}

/**
 * Options written without punctuation ("A   mineral    B   plants"), as in a Word options box whose cells or
 * tab stops were flattened. Only a chain that starts the line counts.
 */
function bareChain(line: string, firstLetter: string) {
  const out: { letter: string; at: number; textAt: number }[] = []
  let expected = firstLetter
  for (const m of line.matchAll(/(?:^|\s)([A-J])\s+(?=\S)/g)) {
    if (m[1] !== expected) continue
    const index = m.index ?? 0
    out.push({ letter: m[1], at: index + (m[0].length - m[0].trimStart().length), textAt: index + m[0].length })
    expected = String.fromCharCode(expected.charCodeAt(0) + 1)
  }
  return out[0]?.at === 0 ? out : []
}

interface OptionScan {
  options: string[]
  /** At least one option had no "." or ")" after its letter. */
  bare: boolean
  /** Every line gave at least one option. */
  allConsumed: boolean
}

/** Lettered words/phrases (A, B, C ... in sequence, starting `offset` letters after A), possibly many on one line. */
function scanOptions(lines: string[], offset = 0): OptionScan {
  const options: string[] = []
  let bare = false
  let allConsumed = true
  for (const line of mergeLabels(lines)) {
    const first = String.fromCharCode(65 + offset + options.length)
    let chain = labelledChain(line, first)
    if (chain.length === 0) {
      const loose = bareChain(line, first)
      // A lone "A developing country ..." is a sentence; a lone short "A mineral" or a continuation is an option.
      if (loose.length > 1 || (loose.length === 1 && (options.length > 0 || line.split(' ').length <= 6))) {
        chain = loose
        bare = true
      }
    }
    if (chain.length === 0) allConsumed = false
    chain.forEach((item, i) => {
      const text = line.slice(item.textAt, chain[i + 1]?.at ?? line.length).trim()
      if (text) options.push(`${item.letter}. ${text}`)
    })
  }
  return { options, bare, allConsumed }
}

/** Lettered words/phrases for drag & drop: "A. foo   B. bar" or, without punctuation, "A foo   B bar". */
function dragOptions(lines: string[]): string[] {
  const scan = scanOptions(lines)
  return scan.options.length >= (scan.bare ? 3 : 2) ? scan.options : []
}

/** Blocks (after the heading) that only hold the option list: they are not part of the question text. */
function optionBlocks(blocks: Block[]): Set<Block> {
  const found = new Set<Block>()
  let count = 0
  let bare = false
  for (const block of blocks.slice(1)) {
    if (block.lines.length === 0) continue
    const scan = scanOptions(block.lines, count)
    if (scan.options.length === 0 || !scan.allConsumed) continue
    found.add(block)
    count += scan.options.length
    bare = bare || scan.bare
  }
  return count >= (bare ? 3 : 2) ? found : new Set()
}

/** "A. x B. y C. z" on one line -> separate lines. */
function expandInlineOptions(lines: string[]): string[] {
  return lines.flatMap((line) => {
    const chain = labelledChain(line, 'A')
    if (chain.length < 2) return [line]
    const parts = chain.map((item, i) => `${item.letter}. ${line.slice(item.textAt, chain[i + 1]?.at ?? line.length).trim()}`)
    const prefix = line.slice(0, chain[0].at).trim()
    return prefix ? [prefix, ...parts] : parts
  })
}

function detectKind(blocks: Block[]): GroupKind | null {
  const hdr = headerOf(blocks[0])!
  const lines = blocks.flatMap((b) => b.lines)
  const instructionText = clean([hdr.rest, ...lines.slice(1, 6)].join(' ')).toLowerCase()

  if (lines.some((l) => /^list of headings/i.test(l))) return 'MATCHING_HEADER'
  if (/not given/.test(instructionText)) {
    return /\byes\b/.test(instructionText) && /\bno\b/.test(instructionText) ? 'YNNG' : 'TFNG'
  }

  const listAt = lines.findIndex((l) => /^list of\b/i.test(l))
  const grid = matchingGrid(blocks, hdr.start, hdr.end)
  const hasDottedBlanks = lines.some((line) => new RegExp(BLANK_RUN).test(line))
  const matchingPrompt = clean([hdr.rest, ...(listAt >= 0 ? lines.slice(0, listAt) : lines.slice(0, 6))].join(' '))
  const isMatching = /\bmatch(?:es|ed|ing)?\b/i.test(matchingPrompt)

  if (grid && listAt >= 0 && isMatching) return 'MATCH_TABLE'
  if (DRAG_CUE.test(instructionText) && dragOptions(lines).length > 0) return 'DRAG_DROP'
  if (listAt >= 0 && isMatching && (hasDottedBlanks || !grid)) return 'DRAG_DROP'
  if (hasDottedBlanks) return 'FILL_BLANKS'

  const tableLetters = blocks.some((b) => b.isTable && b.lines.filter((l) => /^[A-H]$/.test(l)).length >= 3)
  if (listAt >= 0 || tableLetters) return 'MATCH_TABLE'

  const optionLines = expandInlineOptions(mergeLabels(lines))
  if (optionLines.some((l) => LABELLED_OPTION.test(l))) {
    return /choose\s+(two|three|four|2|3|4)\b/.test(instructionText) ? 'MULTI' : 'MCQ'
  }
  return null
}

/**
 * A group with gaps AND a lettered option list (a word box) can be a fill-in-the-blank (type the word) or a
 * drag-and-drop (pick from the options). The importer does not choose: the admin must.
 */
export interface GroupAmbiguity {
  candidates: GroupKind[]
  /** Only a hint for the form; never applied without the admin's choice. */
  suggested: GroupKind
  /** The option list found in the file, "A. text". */
  options: string[]
}

function ambiguityOf(blocks: Block[]): GroupAmbiguity | null {
  const hdr = headerOf(blocks[0])!
  const lines = blocks.flatMap((b) => b.lines)
  const instructionText = clean([hdr.rest, ...lines.slice(1, 6)].join(' ')).toLowerCase()
  const detected = detectKind(blocks)
  // An explicit "drag and drop" or a "List of ..." legend already says what the question is.
  if (detected !== 'FILL_BLANKS' && detected !== 'DRAG_DROP') return null
  if (/drag\s*(?:and|&)\s*drop/.test(instructionText) || lines.some((l) => /^list of\b/i.test(l))) return null
  if (!lines.some((line) => new RegExp(BLANK_RUN).test(line))) return null
  const options = dragOptions(lines)
  if (options.length < 2) return null
  return { candidates: ['FILL_BLANKS', 'DRAG_DROP'], suggested: DRAG_CUE.test(instructionText) ? 'DRAG_DROP' : 'FILL_BLANKS', options }
}

export interface DetectedGroup {
  start: number
  end: number
  /** Heading + the first few lines of the group, for the admin to recognise it. */
  preview: string
  detected: GroupKind | null
  /** Set when the admin has to choose the type (see GroupAmbiguity); `detected` is then only the suggestion. */
  ambiguity: GroupAmbiguity | null
}

function chunkQuestionBlocks(questionBlocks: Block[]): { firstHeader: number; chunks: Block[][] } {
  const firstHeader = questionBlocks.findIndex((b) => headerOf(b) !== null)
  const chunks: Block[][] = []
  if (firstHeader >= 0) {
    for (const block of questionBlocks.slice(firstHeader)) {
      if (headerOf(block)) chunks.push([block])
      else chunks[chunks.length - 1].push(block)
    }
  }
  return { firstHeader, chunks }
}

function detectPartNumber(questionBlocks: Block[], firstHeader: number, startQuestion: number | null): number | null {
  const preface = firstHeader >= 0 ? questionBlocks.slice(0, firstHeader) : questionBlocks
  for (const block of preface) {
    const m = block.lines[0]?.match(/reading\s+(?:passage|part|section)\s+(\d)/i)
    if (m) return Number(m[1])
  }
  if (startQuestion === null) return null
  return startQuestion >= 27 ? 3 : startQuestion >= 14 ? 2 : 1
}

export interface ReadingDocxAnalysis {
  partNumber: number | null
  groups: DetectedGroup[]
}

/** First pass: find the part and the question groups, with a best guess of each group's type. */
export async function analyzeReadingDocx(questionDoc: ArrayBuffer): Promise<ReadingDocxAnalysis> {
  const questionBlocks = dropTrailingSummary((await readBlocks(questionDoc)).blocks)
  const { firstHeader, chunks } = chunkQuestionBlocks(questionBlocks)
  const startQuestion = chunks.length ? headerOf(chunks[0][0])!.start : null
  return {
    partNumber: detectPartNumber(questionBlocks, firstHeader, startQuestion),
    groups: chunks.map((chunk) => {
      const hdr = headerOf(chunk[0])!
      const preview = clean([hdr.label, hdr.rest, ...chunk.slice(1).flatMap((b) => b.lines)].filter(Boolean).join(' '))
      return {
        start: hdr.start,
        end: hdr.end,
        preview: preview.length > 220 ? `${preview.slice(0, 220)}…` : preview,
        detected: detectKind(chunk),
        ambiguity: ambiguityOf(chunk),
      }
    }),
  }
}

function buildGroup(blocks: Block[], key: AnswerKey, warnings: ParserWarning[], forced?: GroupKind): ReferenceGroup | null {
  const hdr = headerOf(blocks[0])!
  const { start, end } = hdr
  const where = `${start}-${end}`
  const warn = (code: string, params: Record<string, string | number> = {}) => warnings.push({ code, params: { where, ...params } })
  const lines = blocks.flatMap((b) => b.lines)
  const head = splitInstruction(blocks, hdr)
  const missing = (n: number) => warn('answer_missing', { n })
  const unrecognised = (n: number) => warn('answer_unrecognised', { n, answer: key.get(n) ?? '' })
  const keyIssue = (n: number) => {
    if (key.has(n)) unrecognised(n)
    else missing(n)
  }
  const detected = detectKind(blocks)
  const kind = forced ?? detected

  // --- List of Headings
  const headingsAt = lines.findIndex((l) => /^list of headings/i.test(l))
  if (kind === 'MATCHING_HEADER') {
    const headingBlock = blocks.find((block) => block.lines.some((line) => /^list of headings/i.test(line)))
    const choices = mergeLabels(lines.slice(headingsAt + 1)).filter((l) => /^(?:[ivxlcdm]{1,6}|\d{1,2}|[A-Z])[.)]\s*\S/i.test(l))
    const questions = range(start, end).map((n) => {
      const answer = resolveChoice(key.get(n), choices)
      if (!answer) keyIssue(n)
      return { number: n, type: 'MATCHING_HEADER', question: '', answer }
    })
    const instruction = headingBlock ? `${head.instruction}${headingBlock.html}` : head.instruction
    return { type: 'MATCHING_HEADER', instruction, choices, paragraph: '', questions }
  }

  // --- TRUE/FALSE/NOT GIVEN and YES/NO/NOT GIVEN
  if (kind === 'TFNG' || kind === 'YNNG') {
    const yesNo = kind === 'YNNG'
    const items = numberedItems(lines, start, end)
    const questions = range(start, end).map((n) => {
      const answer = normalizeTriState(key.get(n), yesNo)
      if (!answer) keyIssue(n)
      if (!items.get(n)) warn('statement_missing', { n })
      return { number: n, type: kind, question: items.get(n) ?? '', answer: answer ?? 'NOT GIVEN' }
    })
    return { type: kind, instruction: head.instruction, questions }
  }

  const listAt = lines.findIndex((l) => /^list of\b/i.test(l))
  const listBlockIndex = blocks.findIndex((block) => block.lines.some((line) => /^list of\b/i.test(line)))
  const listOptions = listAt >= 0 ? matchingOptions(lines.slice(listAt)) : []
  const grid = matchingGrid(blocks, start, end)
  const matchingPrompt = clean([hdr.rest, ...(listAt >= 0 ? lines.slice(0, listAt) : lines.slice(0, 6))].join(' '))

  // Matrix-style matching tables are answered by selecting a column per row.
  const gridMatching = !!grid && listAt >= 0 && /\bmatch(?:es|ed|ing)?\b/i.test(matchingPrompt)
  if (kind === 'MATCH_TABLE' && grid && (gridMatching || (forced && detected !== 'MATCH_TABLE'))) {
    const choiceBlock = blocks.find((block) => block.lines.some((line) => /^list of\b/i.test(line)))
    const questions = range(start, end).map((number) => {
      const item = grid.questions.find((question) => question.number === number)
      const answer = resolveChoice(key.get(number), grid.choices)
      if (!item) warn('statement_missing', { n: number })
      if (!answer) keyIssue(number)
      return { number, type: 'MATCH_TABLE', question: item?.question ?? '', answer }
    })
    return { type: 'MATCH_TABLE', instruction: head.instruction, choices: grid.choices, imgContent: legendRowsHtml(choiceBlock?.html ?? ''), questions }
  }

  // An explicit matching prompt with lettered choices and text blanks is drag-and-drop.
  if (kind === 'DRAG_DROP') {
    const choices = listOptions.length > 0 ? listOptions : dragOptions(lines)
    if (choices.length === 0) warn('choices_unreadable')
    // Without a "List of ..." legend, only the instruction sentence precedes the passage; a title
    // such as "Tourism - an ideal export?" belongs to the paragraph.
    const body =
      listAt >= 0
        ? splitInstruction(blocks, hdr)
        : splitInstruction(blocks, hdr, /^(complete|choose|use |using|write|answer|fill|drag|look at|from the|do not|you may|in boxes)/i)
    const instruction = listAt >= 0 ? head.instruction : body.instruction
    let removeFollowingOptionText = false
    const optionsBox = optionBlocks(blocks)
    const paragraphBlocks = body.rest.filter((block) => {
      if (optionsBox.has(block)) return false
      const blockIndex = blocks.indexOf(block)
      if (blockIndex === listBlockIndex || block.lines.some((line) => /^list of\b/i.test(line))) {
        removeFollowingOptionText = false
        return false
      }

      const isQuestionItem = block.lines.some((line) => {
        const item = line.match(/^(\d{1,3})[.)]?(?:\s|$)/)
        return item && Number(item[1]) >= start && Number(item[1]) <= end
      })
      if (isQuestionItem) {
        removeFollowingOptionText = false
        return true
      }
      if (removeFollowingOptionText) {
        removeFollowingOptionText = false
        return false
      }

      const isLetterTable = blockIndex > listBlockIndex && block.isTable && block.lines.some((line) => /^[A-H][.)]?(?:\s|$)/.test(line))
      if (isLetterTable) return false

      const isOptionBlock =
        block.lines.length > 0 &&
        block.lines.every(
          (line) =>
            // Un-punctuated "A word" is only an option inside a "List of ..." legend; otherwise it
            // could be an ordinary sentence starting with "A " (e.g. "A developing country ...").
            (listAt >= 0 ? MATCHING_OPTION.test(line) : LABELLED_OPTION.test(line)) || LONE_LETTER.test(line),
        )
      if (isOptionBlock) {
        removeFollowingOptionText = block.lines.some((line) => LONE_LETTER.test(line))
        return false
      }
      return true
    })
    const sequence = { next: start }
    const formattedParagraph = paragraphBlocks.map((block) => transformFillBlankHtml(block.html, start, end, sequence)).join('')
    const questions = range(start, end).map((n) => {
      if (!formattedParagraph.includes(`{${n}}`)) warn('blank_missing', { n })
      const answer = resolveDragAnswer(key.get(n), choices)
      if (!answer) keyIssue(n)
      return { number: n, type: 'DRAG_DROP', question: '', answer }
    })
    return { type: 'DRAG_DROP', instruction, choices, paragraph: formattedParagraph, questions }
  }

  // --- Completion with dotted blanks
  if (kind === 'FILL_BLANKS') {
    const cue =
      /^(complete|write|choose|no more than|use |answer|fill|look at|the (?:notes|sentences|summary|table|diagram|flow|text)|from the|do not|you may|in boxes)/i
    const body = splitInstruction(blocks, hdr, cue)
    const sequence = { next: start }
    // The option box of a group the admin decided is "type the word" is not part of the text (no word bank is sent).
    const optionsBox = ambiguityOf(blocks) ? optionBlocks(blocks) : new Set<Block>()
    const paragraph = body.rest
      .filter((block) => !optionsBox.has(block))
      .map((block) => transformFillBlankHtml(block.html, start, end, sequence))
      .join('')
    const questions = range(start, end).map((n) => {
      if (!paragraph.includes(`{${n}}`)) warn('blank_missing', { n })
      const answers = (key.get(n) ?? '')
        .replace(OPTION_LETTER_HINT, '')
        .split(/\s*\/\s*/)
        .filter(Boolean)
        .flatMap(withOptionalWords)
      if (answers.length === 0) missing(n)
      return { number: n, type: 'FILL_BLANKS', answer: answers.length ? answers : [''] }
    })
    return { type: 'FILL_BLANKS', instruction: body.instruction, paragraph, questions }
  }

  // --- Matching with a table of letters (and an optional "List of ..." legend)
  if (kind === 'MATCH_TABLE') {
    const legend = listAt >= 0 ? mergeLabels(lines.slice(listAt + 1)).filter((l) => LABELLED_OPTION.test(l)) : []
    let choices = legend.map((l) => l.charAt(0).toUpperCase())
    if (choices.length === 0) {
      choices = Array.from(new Set(lines.filter((l) => /^[A-H]$/.test(l))))
    }
    if (choices.length === 0) {
      choices = ['A', 'B', 'C', 'D']
      warn('columns_defaulted')
    }
    const items = numberedItems(listAt >= 0 ? lines.slice(0, listAt) : lines, start, end)
    const questions = range(start, end).map((n) => {
      const letter = (key.get(n) ?? '').match(/^([A-Ha-h])\b/)?.[1]?.toUpperCase() ?? ''
      if (!letter || !choices.includes(letter)) keyIssue(n)
      if (!items.get(n)) warn('statement_missing', { n })
      return { number: n, type: 'MATCH_TABLE', question: items.get(n) ?? '', answer: choices.includes(letter) ? letter : '' }
    })
    const imgContent = listAt >= 0 ? legendRowsHtml(originalChoiceListHtml(blocks, lines[listAt], legend.length)) : ''
    return { type: 'MATCH_TABLE', instruction: head.instruction, choices, imgContent, questions }
  }

  // --- Choose N letters
  const optionLines = expandInlineOptions(mergeLabels(lines))
  if (kind === 'MULTI' && optionLines.some((l) => LABELLED_OPTION.test(l))) {
    const options = optionLines.map((l) => l.match(LABELLED_OPTION)).filter((m): m is RegExpMatchArray => !!m)
    const letters = range(start, end).flatMap((n) => (key.get(n) ?? '').toUpperCase().match(/\b[A-H]\b/g) ?? [])
    const answer = Array.from(new Set(letters))
      .map((L) => options.find((m) => m[1] === L)?.[2] ?? '')
      .filter(Boolean)
    if (answer.length !== end - start + 1) warn('answers_count', { expected: end - start + 1, found: answer.length })
    return {
      type: 'MULTI',
      instruction: head.instruction,
      questions: [{ number: start, type: 'MULTI', question: '', options: options.map((m) => m[2]), answer }],
    }
  }

  // --- Multiple choice
  if (kind === 'MCQ' && optionLines.some((l) => LABELLED_OPTION.test(l))) {
    const qs: { number: number; question: string; options: string[]; letters: string[] }[] = []
    for (const line of optionLines.slice(optionLines.findIndex((l) => isItemLine(l, start, end)))) {
      const numbered = line.match(/^(\d{1,3})[.)]?\s+(.+)$/)
      const opt = line.match(LABELLED_OPTION)
      const cur = qs[qs.length - 1]
      if (numbered && Number(numbered[1]) >= start && Number(numbered[1]) <= end) {
        qs.push({ number: Number(numbered[1]), question: numbered[2], options: [], letters: [] })
      } else if (opt && cur) {
        cur.options.push(opt[2])
        cur.letters.push(opt[1])
      } else if (cur && cur.options.length === 0) {
        cur.question += ` ${line}`
      }
    }
    if (qs.length > 0) {
      const questions = qs.map((q) => {
        const raw = key.get(q.number) ?? ''
        const idx = q.letters.indexOf((raw.match(/^([A-Ha-h])\b/)?.[1] ?? '').toUpperCase())
        const byText = q.options.findIndex((o) => o.toLowerCase() === raw.toLowerCase())
        const pick = idx >= 0 ? idx : byText
        if (pick < 0) keyIssue(q.number)
        return { number: q.number, type: 'MCQ', question: q.question, options: q.options, answer: pick >= 0 ? q.options[pick] : '' }
      })
      return { type: 'MCQ', instruction: head.instruction, questions }
    }
  }

  warn('type_not_recognised')
  return null
}

/** A paragraph labelled "[A] text" becomes "<strong>A</strong> text", the label the server and the player recognise. */
function boldParagraphLetter(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  const first = doc.body.firstElementChild
  const text = first?.firstChild
  const m = text?.nodeType === Node.TEXT_NODE ? (text as Text).data.match(/^\s*\[([A-Z])\][.\s]*/) : null
  if (!first || !text || !m) return html
  const label = doc.createElement('strong')
  label.textContent = m[1]
  ;(text as Text).data = (text as Text).data.slice(m[0].length)
  first.insertBefore(doc.createTextNode(' '), text)
  first.insertBefore(label, first.firstChild)
  return first.outerHTML
}

// ------------------------------------------------------------------- entry point

export interface ParseOverrides {
  /** Part confirmed by the admin. */
  partNumber?: number | null
  /** Question type confirmed by the admin for each group, in document order. */
  kinds?: (GroupKind | null)[]
}

export async function parseReadingDocx(
  questionDoc: ArrayBuffer,
  keyDoc: ArrayBuffer,
  overrides: ParseOverrides = {},
): Promise<ParsedReadingTest> {
  const [paper, { blocks: keyBlocks }] = await Promise.all([readBlocks(questionDoc), readBlocks(keyDoc)])
  const questionBlocks = dropTrailingSummary(paper.blocks)
  const imageCount = paper.imageCount
  const warnings: ParserWarning[] = []
  const key = parseKey(keyBlocks)
  if (key.answers.size === 0) warnings.push({ code: 'no_answers' })
  if (imageCount > 0) warnings.push({ code: 'images_dropped', params: { count: imageCount } })

  const firstHeader = questionBlocks.findIndex((b) => headerOf(b) !== null)
  const preface = firstHeader >= 0 ? questionBlocks.slice(0, firstHeader) : questionBlocks
  if (firstHeader < 0) warnings.push({ code: 'no_group_header' })

  // Title / part number / passage
  const nonEmpty = preface.map((b, i) => ({ b, i })).filter(({ b }) => b.lines.length > 0)
  const firstStart = firstHeader >= 0 ? headerOf(questionBlocks[firstHeader])!.start : null
  const partNumber = overrides.partNumber !== undefined ? overrides.partNumber : detectPartNumber(questionBlocks, firstHeader, firstStart)
  const lastIntro = nonEmpty
    .filter(({ b }) => /reading\s+passage|^(you should spend|read the text|answer questions?)/i.test(b.lines[0]))
    .reduce((max, { i }) => Math.max(max, i), -1)
  const titleBlock = nonEmpty.find(({ i }) => i > lastIntro)
  const title = titleBlock ? titleBlock.b.lines.join(' ') : key.title
  // The title line belongs to the passage (PO decision); the intro box before it does not.
  const passageBlocks = preface.slice(titleBlock ? titleBlock.i : 0).filter((b) => b.lines.length > 0)

  // Question groups
  const groups: ReferenceGroup[] = []
  let startQuestionNumber: number | null = null
  if (firstHeader >= 0) {
    const { chunks } = chunkQuestionBlocks(questionBlocks)
    startQuestionNumber = headerOf(chunks[0][0])!.start
    chunks.forEach((chunk, index) => {
      const group = buildGroup(chunk, key.answers, warnings, overrides.kinds?.[index] ?? undefined)
      if (group) groups.push(group)
    })
  }

  const matchingHeaderNumbers = new Set(
    groups.filter((group) => group.type === 'MATCHING_HEADER' || group.type === 'DRAG_DROP').flatMap((group) => group.questions.map((question) => question.number)),
  )
  // A heading slot is a lone number above its paragraph. The files have typos (a repeated "17" above paragraph G):
  // a repeated number takes the first heading number not yet placed.
  const placed = new Set<number>()
  const slotNumber = (shown: number): number | null => {
    if (!matchingHeaderNumbers.has(shown)) return null
    const use = placed.has(shown) ? Array.from(matchingHeaderNumbers).sort((a, b) => a - b).find((n) => !placed.has(n)) : shown
    if (use === undefined) return null
    placed.add(use)
    return use
  }
  const passageHtml = passageBlocks
    .map((block) => {
      const number = block.lines.length === 1 && block.lines[0].match(/^(\d{1,3})$/)?.[1]
      if (!number) return matchingHeaderNumbers.size > 0 ? boldParagraphLetter(block.html) : block.html
      const slot = slotNumber(Number(number))
      return slot === null ? '' : `<p>{${slot}}</p>`
    })
    .join('')
  if (!passageHtml.trim()) warnings.push({ code: 'passage_empty' })

  return { title, partNumber, startQuestionNumber, passageHtml, explanation: key.explanation, groups, warnings }
}

/** The references "single test" JSON for a parsed Reading part (what the references export produces). */
export function toReferenceTest(parsed: ParsedReadingTest, partNumber: number): ReferenceTest {
  return {
    format: TEST_JSON_FORMAT,
    version: TEST_JSON_VERSION,
    type: 'Reading',
    title: parsed.title,
    part_number: partNumber,
    time: 20,
    explanation: parsed.explanation,
    passage: parsed.passageHtml,
    isBasic: false,
    backgroundImageURL: '',
    groups: parsed.groups,
  }
}
