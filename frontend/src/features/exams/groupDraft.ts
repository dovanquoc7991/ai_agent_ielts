import type {
  AdminQuestion,
  AdminQuestionGroup,
  ExamModule,
  ExamSkill,
  JsonObject,
  QuestionBody,
  QuestionGroupBody,
  QuestionType,
} from '../../api'
import type { Translate } from '../../i18n/types'
import { newUid } from '../admin/packageForm'
import { list, rec, str } from './json'
import { LIMITS, TRUE_FALSE_ANSWERS, TYPES_BY_SKILL, familyOf, hasPassage } from './families'

/**
 * Form-state model of a question group. One flat shape covers all eight families; each family editor
 * reads and writes only its own fields, and `toGroupBody` builds the family payload. Pure: no DOM.
 */

export interface OptionDraft {
  uid: string
  label: string
  text: string
}

export interface AnswerDraft {
  uid: string
  value: string
  is_primary: boolean
}

export interface QuestionDraft {
  uid: string
  /** `prompt` or, for true/false families, the `statement`. */
  prompt: string
  /** Per-question options (single choice only). */
  options: OptionDraft[]
  marker: string
  responseSeconds: string
  prepSeconds: string
  bullets: string[]
  marks: string
  slotLabel: string
  /** Diagram gap position in percent of the image (both or neither); empty text = no position. */
  x: string
  y: string
  explanationEn: string
  explanationVi: string
  answers: AnswerDraft[]
}

export interface GroupDraft {
  skill: ExamSkill
  module: ExamModule
  questionType: QuestionType
  passage: { id: string; title: string; revision: number } | null
  title: string
  instruction: string
  status: 'DRAFT' | 'READY'
  source: string
  confirmOriginal: boolean
  /** Group payload fields (which ones apply depends on the family). */
  prompt: string
  options: OptionDraft[]
  /** Matching: optional column headings above the items and above the options. */
  itemsHeading: string
  optionsHeading: string
  selectCount: string
  optionsReusable: boolean
  maxWords: string
  template: string
  wordBank: OptionDraft[]
  imageAssetId: string
  minWords: string
  topic: string
  questions: QuestionDraft[]
}


const readOptions = (v: unknown): OptionDraft[] =>
  list(v).map((o) => {
    const r = rec(o)
    return { uid: newUid(), label: str(r.label), text: str(r.text) }
  })

/** Next unused single letter (A, B, C ...) for a new option label. */
export function nextLabel(options: { label: string }[]): string {
  const used = new Set(options.map((o) => o.label.trim().toLowerCase()))
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(65 + i)
    if (!used.has(letter.toLowerCase())) return letter
  }
  return ''
}

export const newOption = (options: { label: string }[]): OptionDraft => ({ uid: newUid(), label: nextLabel(options), text: '' })

export const newAnswer = (value = '', primary = false): AnswerDraft => ({ uid: newUid(), value, is_primary: primary })

export function newQuestion(type: QuestionType): QuestionDraft {
  const family = familyOf(type)
  return {
    uid: newUid(),
    prompt: '',
    options: family === 'singleChoice' ? [newOption([]), newOption([{ label: 'A' }])] : [],
    marker: '',
    responseSeconds: '',
    prepSeconds: '',
    bullets: [],
    marks: '1',
    slotLabel: '',
    x: '',
    y: '',
    explanationEn: '',
    explanationVi: '',
    answers: family === 'writing' || family === 'speaking' ? [] : [newAnswer()],
  }
}

/** Questions a fresh group of this type starts with. */
function initialQuestions(type: QuestionType, selectCount: number): QuestionDraft[] {
  const count = familyOf(type) === 'multiChoice' ? selectCount : 1
  return Array.from({ length: count }, () => newQuestion(type))
}

export function emptyGroup(skill: ExamSkill = 'READING'): GroupDraft {
  const questionType = TYPES_BY_SKILL[skill][0]
  return {
    skill,
    module: 'BOTH',
    questionType,
    passage: null,
    title: '',
    instruction: '',
    status: 'DRAFT',
    source: '',
    confirmOriginal: false,
    prompt: '',
    options: defaultGroupOptions(questionType),
    itemsHeading: '',
    optionsHeading: '',
    selectCount: '2',
    optionsReusable: true,
    maxWords: '',
    template: '',
    wordBank: [],
    imageAssetId: '',
    minWords: String(defaultMinWords(questionType)),
    topic: '',
    questions: initialQuestions(questionType, 2),
  }
}

const defaultMinWords = (type: QuestionType) => (type === 'WRITING_TASK_2' ? 250 : 150)

function defaultGroupOptions(type: QuestionType): OptionDraft[] {
  const family = familyOf(type)
  if (family === 'multiChoice') return ['A', 'B', 'C'].map((label) => ({ uid: newUid(), label, text: '' }))
  if (family === 'matching') return ['A', 'B'].map((label) => ({ uid: newUid(), label, text: '' }))
  return []
}

/** Switches the type (and skill when needed) while keeping the title, origin and passage. */
export function changeType(d: GroupDraft, questionType: QuestionType): GroupDraft {
  if (questionType === d.questionType) return d
  return {
    ...d,
    questionType,
    prompt: '',
    options: defaultGroupOptions(questionType),
    itemsHeading: '',
    optionsHeading: '',
    selectCount: '2',
    optionsReusable: true,
    maxWords: '',
    template: '',
    wordBank: [],
    imageAssetId: '',
    minWords: String(defaultMinWords(questionType)),
    topic: '',
    questions: initialQuestions(questionType, 2),
  }
}

export function changeSkill(d: GroupDraft, skill: ExamSkill): GroupDraft {
  if (skill === d.skill) return d
  const next = changeType({ ...d, skill }, TYPES_BY_SKILL[skill][0])
  return hasPassage(skill) ? next : { ...next, passage: null }
}

/** Multiple choice (several answers) needs exactly `select_count` questions. */
export function withSelectCount(d: GroupDraft, value: string): GroupDraft {
  const n = Number.parseInt(value, 10)
  let questions = d.questions
  if (Number.isInteger(n) && n >= 2 && n <= LIMITS.multiOptions.max) {
    questions = d.questions.slice(0, n)
    while (questions.length < n) questions = [...questions, newQuestion(d.questionType)]
  }
  return { ...d, selectCount: value, questions }
}

/** Loads a saved group into the form. `asRevision` clears the origin confirmation (a revision must re-confirm). */
export function fromGroup(g: AdminQuestionGroup): GroupDraft {
  const p = rec(g.payload)
  const family = familyOf(g.question_type)
  const questions = (g.questions ?? []).map((q) => fromQuestion(q, family === 'singleChoice'))
  return {
    skill: g.skill,
    module: g.module,
    questionType: g.question_type,
    passage: g.passage ?? null,
    title: g.title,
    instruction: g.instruction ?? '',
    status: g.status === 'READY' ? 'READY' : 'DRAFT',
    source: g.source ?? '',
    // A frozen row is edited through a new revision, which never inherits the confirmation.
    confirmOriginal: g.is_frozen ? false : g.original_content_confirmed_at !== null,
    prompt: str(p.prompt),
    options: readOptions(p.options),
    itemsHeading: str(p.items_heading),
    optionsHeading: str(p.options_heading),
    selectCount: p.select_count === undefined ? '2' : str(p.select_count),
    optionsReusable: p.options_reusable === undefined ? true : p.options_reusable === true,
    maxWords: str(p.max_words),
    template: str(p.template),
    wordBank: readOptions(p.word_bank),
    imageAssetId: str(p.image_asset_id),
    minWords: p.min_words === undefined ? String(defaultMinWords(g.question_type)) : str(p.min_words),
    topic: str(p.topic),
    questions: questions.length > 0 ? questions : initialQuestions(g.question_type, 2),
  }
}

function fromQuestion(q: AdminQuestion, withOptions: boolean): QuestionDraft {
  const p = rec(q.payload)
  return {
    uid: newUid(),
    prompt: str(p.prompt) || str(p.statement),
    options: withOptions ? readOptions(p.options) : [],
    marker: str(p.marker),
    responseSeconds: str(p.response_seconds),
    prepSeconds: str(p.prep_seconds),
    bullets: list(p.bullets).map(str),
    marks: String(q.marks ?? 1),
    slotLabel: q.slot_label ?? '',
    x: str(p.x),
    y: str(p.y),
    explanationEn: q.explanation?.en ?? '',
    explanationVi: q.explanation?.vi ?? '',
    answers: (q.answers ?? []).map((a) => ({ uid: newUid(), value: a.value, is_primary: a.is_primary })),
  }
}

/* ---------- Draft -> API body ---------- */

const trimmed = (s: string) => s.trim()
const optBody = (o: OptionDraft) => ({ label: trimmed(o.label), text: trimmed(o.text) })
const intOrUndef = (s: string): number | undefined => {
  const n = Number.parseInt(s, 10)
  return Number.isInteger(n) && /^\s*-?\d+\s*$/.test(s) ? n : undefined
}

/** A percent of the image: 0 to 100 with at most one decimal digit. */
const POSITION_RE = /^(?:\d{1,2}(?:\.\d)?|100(?:\.0)?)$/
export const isPosition = (s: string): boolean => POSITION_RE.test(s.trim())
const numOrRaw = (s: string): number | string => (isPosition(s) ? Number(s.trim()) : trimmed(s))

function groupPayload(d: GroupDraft): JsonObject {
  switch (familyOf(d.questionType)) {
    case 'singleChoice':
    case 'trueFalse':
      return {}
    case 'multiChoice':
      return { prompt: trimmed(d.prompt), options: d.options.map(optBody), select_count: intOrUndef(d.selectCount) ?? d.selectCount }
    case 'matching': {
      const out: JsonObject = { options: d.options.map(optBody), options_reusable: d.optionsReusable }
      if (trimmed(d.itemsHeading) !== '') out.items_heading = trimmed(d.itemsHeading)
      if (trimmed(d.optionsHeading) !== '') out.options_heading = trimmed(d.optionsHeading)
      return out
    }
    case 'completion': {
      const out: JsonObject = {}
      if (d.wordBank.length > 0) out.word_bank = d.wordBank.map(optBody)
      else if (trimmed(d.maxWords) !== '') out.max_words = intOrUndef(d.maxWords) ?? d.maxWords
      if (trimmed(d.template) !== '') out.template = d.template
      return out
    }
    case 'diagram': {
      const out: JsonObject = { image_asset_id: d.imageAssetId }
      if (trimmed(d.maxWords) !== '') out.max_words = intOrUndef(d.maxWords) ?? d.maxWords
      if (d.options.length > 0) out.options = d.options.map(optBody)
      return out
    }
    case 'writing': {
      const out: JsonObject = { min_words: intOrUndef(d.minWords) ?? d.minWords }
      if (d.questionType !== 'WRITING_TASK_2' && d.imageAssetId) out.image_asset_id = d.imageAssetId
      return out
    }
    case 'speaking':
      return trimmed(d.topic) !== '' ? { topic: trimmed(d.topic) } : {}
  }
}

function questionPayload(d: GroupDraft, q: QuestionDraft): JsonObject {
  switch (familyOf(d.questionType)) {
    case 'singleChoice':
      return { prompt: trimmed(q.prompt), options: q.options.map(optBody) }
    case 'multiChoice':
      return {}
    case 'trueFalse':
      return { statement: trimmed(q.prompt) }
    case 'matching':
      return { prompt: trimmed(q.prompt) }
    case 'completion':
      return trimmed(q.prompt) !== '' ? { prompt: trimmed(q.prompt) } : {}
    case 'diagram': {
      const out: JsonObject = {}
      if (trimmed(q.prompt) !== '') out.prompt = trimmed(q.prompt)
      if (trimmed(q.marker) !== '') out.marker = trimmed(q.marker)
      // Both coordinates or none; text that is not a number is sent as typed so the server reports it.
      if (trimmed(q.x) !== '' && trimmed(q.y) !== '') {
        out.x = numOrRaw(q.x)
        out.y = numOrRaw(q.y)
      }
      return out
    }
    case 'writing':
      return { prompt: trimmed(q.prompt) }
    case 'speaking': {
      const out: JsonObject = { prompt: trimmed(q.prompt) }
      const secs = intOrUndef(q.responseSeconds)
      if (secs !== undefined) out.response_seconds = secs
      if (d.questionType === 'SPEAKING_PART_2') {
        out.bullets = q.bullets.map(trimmed).filter((b) => b !== '')
        const prep = intOrUndef(q.prepSeconds)
        if (prep !== undefined) out.prep_seconds = prep
      }
      return out
    }
  }
}

function questionAnswers(d: GroupDraft, q: QuestionDraft): QuestionBody['answers'] {
  const family = familyOf(d.questionType)
  if (family === 'writing' || family === 'speaking') return []
  // At most one answer is flagged primary; the first one is primary otherwise.
  return q.answers
    .map((a) => ({ value: trimmed(a.value), is_primary: a.is_primary }))
    .filter((a) => a.value !== '')
    .map((a) => (a.is_primary ? a : { value: a.value }))
}

function toQuestionBody(d: GroupDraft, q: QuestionDraft): QuestionBody {
  const body: QuestionBody = { payload: questionPayload(d, q), answers: questionAnswers(d, q) }
  const marks = intOrUndef(q.marks)
  body.marks = marks ?? 1
  if (trimmed(q.slotLabel) !== '') body.slot_label = trimmed(q.slotLabel)
  if (trimmed(q.explanationEn) !== '' || trimmed(q.explanationVi) !== '') {
    body.explanation = { en: trimmed(q.explanationEn), vi: trimmed(q.explanationVi) }
  }
  return body
}

export function toGroupBody(d: GroupDraft): QuestionGroupBody {
  return {
    skill: d.skill,
    module: d.module,
    question_type: d.questionType,
    passage_id: hasPassage(d.skill) ? (d.passage?.id ?? null) : null,
    title: trimmed(d.title),
    instruction: trimmed(d.instruction),
    payload: groupPayload(d),
    status: d.status,
    source: trimmed(d.source) === '' ? null : trimmed(d.source),
    confirm_original: d.confirmOriginal,
    questions: d.questions.map((q) => toQuestionBody(d, q)),
  }
}

/* ---------- Client validation (what the API validates, where cheap) ---------- */

export type FieldErrors = Record<string, string>

const LABEL_RE = /^[A-Za-z0-9]{1,4}$/
const wordCount = (s: string) => trimmed(s).split(/\s+/).filter(Boolean).length

/** Error for an exact path or the first nested path (`questions.1.answers` also matches `questions.1.answers.0.value`). */
export function errorAt(errors: FieldErrors, path: string): string | undefined {
  if (errors[path]) return errors[path]
  const prefix = `${path}.`
  const key = Object.keys(errors).find((k) => k.startsWith(prefix) && errors[k])
  return key ? errors[key] : undefined
}

function checkOptions(
  options: OptionDraft[],
  path: string,
  range: { min: number; max: number },
  ready: boolean,
  t: Translate,
  out: FieldErrors,
) {
  if (options.length < range.min || options.length > range.max) {
    out[path] = t('bank.errors.optionsRange', { min: range.min, max: range.max })
  }
  const seen = new Set<string>()
  options.forEach((o, i) => {
    const label = trimmed(o.label)
    const lp = `${path}.${i}.label`
    if (!LABEL_RE.test(label)) out[lp] = t('bank.errors.labelFormat')
    else if (seen.has(label.toLowerCase())) out[lp] = t('bank.errors.labelDuplicate')
    seen.add(label.toLowerCase())
    if (ready && trimmed(o.text) === '') out[`${path}.${i}.text`] = t('bank.errors.textRequired')
  })
}

function checkLabelAnswer(
  q: QuestionDraft,
  i: number,
  labels: Set<string>,
  ready: boolean,
  t: Translate,
  out: FieldErrors,
) {
  const values = q.answers.map((a) => trimmed(a.value)).filter(Boolean)
  const path = `questions.${i}.answers`
  if (values.length === 0) {
    if (ready) out[path] = t('bank.errors.answerRequired')
  } else if (values.length > 1) out[path] = t('bank.errors.answerCount', { count: 1 })
  else if (labels.size > 0 && !labels.has(values[0].toLowerCase())) out[path] = t('bank.errors.answerOneOf')
}

export function validateGroup(d: GroupDraft, t: Translate): FieldErrors {
  const out: FieldErrors = {}
  const ready = d.status === 'READY'
  const family = familyOf(d.questionType)
  const qs = d.questions

  if (trimmed(d.title) === '') out.title = t('bank.errors.titleRequired')
  else if (trimmed(d.title).length > LIMITS.title) out.title = t('bank.errors.maxChars', { max: LIMITS.title })
  if (trimmed(d.source).length > LIMITS.source) out.source = t('bank.errors.maxChars', { max: LIMITS.source })

  if (qs.length < 1 || qs.length > LIMITS.maxQuestions) {
    out.questions = t('bank.errors.questionsRange', { min: 1, max: LIMITS.maxQuestions })
  }
  qs.forEach((q, i) => {
    const marks = intOrUndef(q.marks)
    if (marks === undefined || marks < LIMITS.marks.min || marks > LIMITS.marks.max) {
      out[`questions.${i}.marks`] = t('bank.errors.range', LIMITS.marks)
    }
  })

  switch (family) {
    case 'singleChoice':
      qs.forEach((q, i) => {
        checkOptions(q.options, `questions.${i}.payload.options`, LIMITS.singleOptions, ready, t, out)
        if (ready && trimmed(q.prompt) === '') out[`questions.${i}.payload.prompt`] = t('bank.errors.textRequired')
        checkLabelAnswer(q, i, new Set(q.options.map((o) => trimmed(o.label).toLowerCase())), ready, t, out)
      })
      break

    case 'multiChoice': {
      checkOptions(d.options, 'payload.options', LIMITS.multiOptions, ready, t, out)
      if (ready && trimmed(d.prompt) === '') out['payload.prompt'] = t('bank.errors.textRequired')
      const n = intOrUndef(d.selectCount)
      if (n === undefined || n < 2 || n > Math.max(2, d.options.length - 1)) {
        out['payload.select_count'] = t('bank.errors.selectCountRange', { min: 2, max: Math.max(2, d.options.length - 1) })
      } else if (qs.length !== n) {
        out.questions = t('bank.errors.multiQuestionCount', { count: n })
      }
      const labels = new Set(d.options.map((o) => trimmed(o.label).toLowerCase()))
      const used = new Map<string, number>()
      qs.forEach((q, i) => {
        checkLabelAnswer(q, i, labels, ready, t, out)
        const v = trimmed(q.answers[0]?.value ?? '').toLowerCase()
        if (v) {
          if (used.has(v)) out[`questions.${i}.answers`] = t('bank.errors.answerDistinct')
          used.set(v, i)
        }
      })
      break
    }

    case 'trueFalse': {
      const allowed = new Set(TRUE_FALSE_ANSWERS[d.questionType as 'TRUE_FALSE_NOT_GIVEN' | 'YES_NO_NOT_GIVEN'])
      qs.forEach((q, i) => {
        if (ready && trimmed(q.prompt) === '') out[`questions.${i}.payload.statement`] = t('bank.errors.textRequired')
        const v = trimmed(q.answers[0]?.value ?? '')
        if (v === '' ? ready : !allowed.has(v)) out[`questions.${i}.answers`] = t('bank.errors.answerRequired')
      })
      break
    }

    case 'matching': {
      checkOptions(d.options, 'payload.options', LIMITS.matchingOptions, ready, t, out)
      if (trimmed(d.itemsHeading).length > LIMITS.heading) out['payload.items_heading'] = t('bank.errors.maxChars', { max: LIMITS.heading })
      if (trimmed(d.optionsHeading).length > LIMITS.heading) out['payload.options_heading'] = t('bank.errors.maxChars', { max: LIMITS.heading })
      const labels = new Set(d.options.map((o) => trimmed(o.label).toLowerCase()))
      const used = new Set<string>()
      qs.forEach((q, i) => {
        if (ready && trimmed(q.prompt) === '') out[`questions.${i}.payload.prompt`] = t('bank.errors.textRequired')
        checkLabelAnswer(q, i, labels, ready, t, out)
        const v = trimmed(q.answers[0]?.value ?? '').toLowerCase()
        if (v && !d.optionsReusable) {
          if (used.has(v)) out[`questions.${i}.answers`] = t('bank.errors.answerDistinct')
          used.add(v)
        }
      })
      break
    }

    case 'completion':
    case 'diagram': {
      const bank = family === 'completion' ? d.wordBank : d.options
      const hasBank = bank.length > 0
      if (hasBank) {
        const path = family === 'completion' ? 'payload.word_bank' : 'payload.options'
        checkOptions(bank, path, family === 'completion' ? LIMITS.wordBank : LIMITS.matchingOptions, ready, t, out)
      }
      const max = intOrUndef(d.maxWords)
      if (trimmed(d.maxWords) !== '' && (max === undefined || max < LIMITS.maxWords.min || max > LIMITS.maxWords.max)) {
        out['payload.max_words'] = t('bank.errors.range', LIMITS.maxWords)
      } else if (family === 'completion' && !hasBank && ready && max === undefined) {
        out['payload.max_words'] = t('bank.errors.maxWordsRequired')
      }
      if (family === 'diagram' && ready && d.imageAssetId === '') out['payload.image_asset_id'] = t('bank.errors.imageRequired')
      if (family === 'completion' && trimmed(d.template) !== '') checkTemplate(d.template, qs.length, out, t)
      const labels = new Set(bank.map((o) => trimmed(o.label).toLowerCase()))
      qs.forEach((q, i) => {
        const hasTemplate = family === 'completion' && trimmed(d.template) !== ''
        if (family === 'completion' && ready && !hasTemplate && trimmed(q.prompt) === '') {
          out[`questions.${i}.payload.prompt`] = t('bank.errors.textRequired')
        }
        if (family === 'diagram' && ready && trimmed(q.prompt) === '' && trimmed(q.marker) === '') {
          out[`questions.${i}.payload.prompt`] = t('bank.errors.promptOrMarker')
        }
        if (family === 'diagram') checkPosition(q, i, out, t)
        if (hasBank) {
          checkLabelAnswer(q, i, labels, ready, t, out)
          return
        }
        const values = q.answers.map((a) => trimmed(a.value)).filter(Boolean)
        const path = `questions.${i}.answers`
        if (values.length === 0) {
          if (ready) out[path] = t('bank.errors.answerRequired')
        } else if (values.length > LIMITS.answers.max) out[path] = t('bank.errors.answerCount', { count: LIMITS.answers.max })
        else if (max !== undefined && values.some((v) => wordCount(v) > max)) out[path] = t('bank.errors.wordLimit', { max })
        if (q.answers.filter((a) => a.is_primary).length > 1) out[path] = t('bank.errors.onePrimary')
      })
      break
    }

    case 'writing': {
      const n = intOrUndef(d.minWords)
      if (n === undefined || n < LIMITS.writingMinWords.min || n > LIMITS.writingMinWords.max) {
        out['payload.min_words'] = t('bank.errors.range', LIMITS.writingMinWords)
      }
      if (qs.length !== 1) out.questions = t('bank.errors.exactlyOne')
      qs.forEach((q, i) => {
        if (ready && trimmed(q.prompt) === '') out[`questions.${i}.payload.prompt`] = t('bank.errors.textRequired')
      })
      break
    }

    case 'speaking': {
      const part2 = d.questionType === 'SPEAKING_PART_2'
      if (part2 && qs.length !== 1) out.questions = t('bank.errors.exactlyOne')
      qs.forEach((q, i) => {
        if (ready && trimmed(q.prompt) === '') out[`questions.${i}.payload.prompt`] = t('bank.errors.textRequired')
        const secs = intOrUndef(q.responseSeconds)
        if (trimmed(q.responseSeconds) !== '' && (secs === undefined || secs < LIMITS.responseSeconds.min || secs > LIMITS.responseSeconds.max)) {
          out[`questions.${i}.payload.response_seconds`] = t('bank.errors.range', LIMITS.responseSeconds)
        }
        if (part2) {
          const prep = intOrUndef(q.prepSeconds)
          if (trimmed(q.prepSeconds) !== '' && (prep === undefined || prep < LIMITS.prepSeconds.min || prep > LIMITS.prepSeconds.max)) {
            out[`questions.${i}.payload.prep_seconds`] = t('bank.errors.range', LIMITS.prepSeconds)
          }
          if (q.bullets.length > LIMITS.bullets) out[`questions.${i}.payload.bullets`] = t('bank.errors.bulletsMax', { max: LIMITS.bullets })
        }
      })
      break
    }
  }
  return out
}

/** Gap position: both coordinates or none, each 0 to 100 percent with at most one decimal digit. */
function checkPosition(q: QuestionDraft, i: number, out: FieldErrors, t: Translate) {
  const xs = trimmed(q.x)
  const ys = trimmed(q.y)
  if (xs === '' && ys === '') return
  if (xs !== '' && !isPosition(xs)) out[`questions.${i}.payload.x`] = t('bank.errors.positionRange')
  if (ys !== '' && !isPosition(ys)) out[`questions.${i}.payload.y`] = t('bank.errors.positionRange')
  if (xs === '') out[`questions.${i}.payload.x`] = t('bank.errors.positionBoth')
  else if (ys === '') out[`questions.${i}.payload.y`] = t('bank.errors.positionBoth')
}

function checkTemplate(template: string, questionCount: number, out: FieldErrors, t: Translate) {
  const seen = new Set<number>()
  for (const m of template.matchAll(/\[\[(\d+)\]\]/g)) {
    const n = Number.parseInt(m[1], 10)
    if (n < 1 || n > questionCount) {
      out['payload.template'] = t('bank.errors.templateRange', { n })
      return
    }
    if (seen.has(n)) {
      out['payload.template'] = t('bank.errors.templateDuplicate', { n })
      return
    }
    seen.add(n)
  }
  // A marker with a tag inside (`[[<b>1</b>]]`) is not a marker for the server: it only shows up once the tags are removed.
  const plain = template.replace(/<[^>]*>/g, '')
  if ((plain.match(/\[\[\d+\]\]/g) ?? []).length > seen.size) out['payload.template'] = t('bank.errors.templateSplit')
}

/** Stable text of the editable state, to detect unsaved changes. */
export const draftSignature = (d: GroupDraft): string => JSON.stringify(toGroupBody(d))
