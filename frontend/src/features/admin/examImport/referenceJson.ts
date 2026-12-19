/**
 * The references single-test JSON ("ielts-single-test", docs/architecture/EXAM_IMPORT.md section 1.1).
 * Only the shape is checked here (the same checks as the references `parseImportedTests`);
 * conversion to our model and all validation are done by the server.
 */

export const TEST_JSON_FORMAT = 'ielts-single-test'
export const TEST_JSON_VERSION = 1

export type ReferenceType = 'Reading' | 'Listening'

export interface ReferenceQuestion {
  number: number
  type?: string
  question?: string
  options?: string[]
  answer?: string | string[]
  /** Older API shape; normalized into `answer` before sending. */
  answers?: string[]
  [extra: string]: unknown
}

export interface ReferenceGroup {
  type: string
  instruction?: string
  paragraph?: string
  choices?: string[]
  imgContent?: string
  questions: ReferenceQuestion[]
  [extra: string]: unknown
}

export interface ReferenceTest {
  format: typeof TEST_JSON_FORMAT
  version: number
  type: ReferenceType
  title: string
  part_number: number
  time: number | string
  explanation: string
  /** Reading: passage. Listening: audio script. */
  passage: string
  audio_url?: string
  isBasic: boolean
  backgroundImageURL: string
  groups: ReferenceGroup[]
  [extra: string]: unknown
}

/** Thrown with a translatable code; `params` feed the message. */
export class ImportFileError extends Error {
  code: string
  params: Record<string, string | number>
  constructor(code: string, params: Record<string, string | number> = {}) {
    super(code)
    this.code = code
    this.params = params
  }
}

const SINGLE_ANSWER_TYPES = new Set(['TFNG', 'YNNG', 'MCQ', 'MATCH_TABLE', 'DRAG_DROP', 'MATCHING_HEADER', 'DROPDOWN'])

/** Real exports carry `answers[]` (API shape) or `answer`; the converter receives `answer` only. Extra fields stay. */
function normalizeGroup(group: ReferenceGroup): ReferenceGroup {
  return {
    ...group,
    questions: (Array.isArray(group.questions) ? group.questions : []).map((q) => {
      const { answers, ...rest } = q
      const list = Array.isArray(answers) ? answers : Array.isArray(q.answer) ? q.answer : []
      const answer = SINGLE_ANSWER_TYPES.has(group.type) ? (Array.isArray(answers) ? (answers[0] ?? '') : (q.answer ?? '')) : list
      return { ...rest, answer } as ReferenceQuestion
    }),
  }
}

/** Accepts a single exported test, an array, or `{ tests: [...] }`. Throws ImportFileError. */
export function parseReferenceJson(text: string): ReferenceTest[] {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new ImportFileError('json_invalid')
  }
  const obj = raw as { tests?: unknown } | null
  const list: unknown[] = Array.isArray(raw) ? raw : Array.isArray(obj?.tests) ? obj.tests : [raw]
  if (list.length === 0) throw new ImportFileError('json_empty')

  return list.map((entry, i) => {
    const n = i + 1
    if (!entry || typeof entry !== 'object') throw new ImportFileError('json_entry_invalid', { n })
    const item = entry as Record<string, unknown>
    if (item.format !== TEST_JSON_FORMAT) throw new ImportFileError('json_format', { n })
    if (item.type !== 'Reading' && item.type !== 'Listening') throw new ImportFileError('json_type', { n })
    if (!String(item.title ?? '').trim()) throw new ImportFileError('json_title', { n })
    if (!Array.isArray(item.groups)) throw new ImportFileError('json_groups', { n })
    const part = Number(item.part_number)
    if (!Number.isInteger(part) || part < 1 || part > 4) throw new ImportFileError('json_part', { n })
    return {
      ...item,
      part_number: part,
      passage: Array.isArray(item.passage) ? item.passage.join('\n\n') : typeof item.passage === 'string' ? item.passage : '',
      groups: (item.groups as ReferenceGroup[]).map(normalizeGroup),
    } as ReferenceTest
  })
}
