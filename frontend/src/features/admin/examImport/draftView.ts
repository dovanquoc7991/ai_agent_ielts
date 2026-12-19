import type { DraftGroup, DraftPart, StudentContent } from '../../../api'
import { familyOf } from '../../exams/families'
import { list, rec, str } from '../../exams/json'
import { buildContent, type AnswerMap, type PartView } from '../../exam-player/logic/content'
import { editorToTemplate } from './templateGaps'

/**
 * Pure helpers for the import review and preview: they read the server draft (plus the admin's edits) and shape it for
 * the per-question table and for the student-view preview. No DOM, no requests.
 */

export interface DraftOption {
  label: string
  text: string
}

export interface ReviewRow {
  /** Student-facing number. */
  number: number
  /** Index of the question in the group (the key of its answer edit). */
  index: number
  /** Statement, prompt or the sentence around the gap; '' when the draft has none. */
  text: string
  textMissing: boolean
  /** Choices listed with this question (multiple choice). */
  options: DraftOption[]
  answer: string
  answerMissing: boolean
  /** Text of the chosen option when the answer is an option label. */
  answerOption: string
}

export interface GroupView {
  /** Group-level prompt (e.g. "Choose TWO letters"). */
  prompt: string
  /** The shared option list: matching options, headings, multi-choice options or the word bank. */
  shared: DraftOption[]
  sharedKind: 'headings' | 'wordBank' | 'options' | null
  /** Title of the shared list (e.g. "List of Researchers"); '' when none. */
  sharedHeading: string
  /** Completion template with `[[n]]` gaps, null when the group has none. */
  template: string | null
  /** Rows have no per-question text by design (multi-choice slots, gaps of a template are shown through the template). */
  rows: ReviewRow[]
  answered: number
}

const options = (v: unknown): DraftOption[] => list(v).map((o) => ({ label: str(rec(o).label), text: str(rec(o).text) }))

const GAP = /\[\[(\d+)\]\]/g
const BLOCK_END = /<\/(?:p|li|tr|div|h[1-6]|dd|dt)>|<br\s*\/?>/i

const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()

/** The sentence (block of the template) holding gap `position`, with every gap written as "[ n ]"; '' when the gap is not in the template. */
export function gapContext(template: string, position: number): string {
  const block = template.split(BLOCK_END).find((chunk) => new RegExp(`\\[\\[${position}\\]\\]`).test(chunk))
  return block === undefined ? '' : plain(block).replace(GAP, (_m, n: string) => `[ ${n} ]`)
}

/** Number of the first question of each group: the reference numbers when given, else the running count in the part. */
export function firstNumbers(part: DraftPart): number[] {
  let next = 1
  return part.groups.map((g) => {
    const first = g.reference_numbers?.first ?? next
    next = first + g.questions.length
    return first
  })
}

const answerOf = (g: DraftGroup, qi: number, edits: Record<string, string>, key: string) =>
  edits[key] ?? g.questions[qi].answers.map((a) => a.value).join(' / ')

export function groupView(g: DraftGroup, first: number, edits: Record<string, string>, keyPrefix: string, templateOverride?: string): GroupView {
  const p = rec(g.payload)
  const family = g.question_type ? familyOf(g.question_type) : null
  const template = templateOverride ?? (typeof p.template === 'string' ? p.template : null)
  const bank = options(p.word_bank)
  const shared = bank.length > 0 ? bank : options(p.options)
  const sharedKind = bank.length > 0 ? 'wordBank' : shared.length > 0 ? (g.question_type === 'MATCHING_HEADINGS' ? 'headings' : 'options') : null
  const all = [...shared, ...g.questions.flatMap((q) => options(rec(q.payload).options))]
  const rows = g.questions.map((q, qi): ReviewRow => {
    const qp = rec(q.payload)
    const number = first + qi
    const own = str(qp.statement) || str(qp.prompt)
    // The server writes "Question n" when the file had no text (question_text_missing).
    const fallback = own === `Question ${number}` || own === `Question ${qi + 1}`
    const text = template !== null ? gapContext(template, qi + 1) : fallback ? '' : own
    const answer = answerOf(g, qi, edits, `${keyPrefix}.${qi}`)
    const choices = options(qp.options)
    return {
      number,
      index: qi,
      text,
      textMissing: family !== 'multiChoice' && text === '',
      options: choices,
      answer,
      answerMissing: answer.trim() === '',
      answerOption: (choices.length > 0 ? choices : all).find((o) => o.label === answer.trim())?.text ?? '',
    }
  })
  return {
    prompt: family === 'multiChoice' ? str(p.prompt) : '',
    shared,
    sharedKind,
    sharedHeading: str(p.options_heading),
    template,
    rows,
    answered: rows.filter((r) => !r.answerMissing).length,
  }
}

export interface PreviewEdits {
  passage: string
  /** Completion templates in editor form (gap chips), key `part.group`. */
  templates: Record<string, string>
  answers: Record<string, string>
}

/**
 * The part as the player would receive it, built from the draft and the admin's current edits (the server only
 * returns this shape after saving). Skipped groups and groups without a type are left out.
 */
export function toPreviewPart(part: DraftPart, edits: PreviewEdits): { view: PartView; answers: AnswerMap } {
  const firsts = firstNumbers(part)
  const answers: AnswerMap = {}
  const items: StudentContent['sections'][number]['parts'][number]['items'] = []
  part.groups.forEach((g, gi) => {
    if (g.skipped || !g.question_type) return
    const editedTemplate = edits.templates[`${part.index}.${g.index}`]
    const payload = editedTemplate === undefined ? g.payload : { ...g.payload, template: editorToTemplate(editedTemplate) }
    const questions = g.questions.map((q, qi) => {
      const id = `p${part.index}-g${g.index}-q${qi}`
      const value = (edits.answers[`${part.index}.${g.index}.${qi}`] ?? q.answers[0]?.value ?? '').trim()
      if (value !== '') answers[id] = { value, flagged: false }
      return { id, position: qi + 1, marks: 1, slot_label: null, payload: q.payload, number: firsts[gi] + qi }
    })
    items.push({
      position: items.length + 1,
      number_start: firsts[gi],
      number_end: firsts[gi] + Math.max(questions.length - 1, 0),
      group: {
        id: `p${part.index}-g${g.index}`,
        skill: 'READING',
        question_type: g.question_type,
        title: g.title,
        instruction: g.instruction,
        scoring_mode: 'ORDERED',
        payload,
        passage_id: null,
        questions,
      },
    })
  })
  const { parts } = buildContent({
    sections: [
      {
        title: part.passage.title,
        skill: 'READING',
        position: 1,
        parts: [
          {
            label: `Part ${part.part_number}`,
            position: part.part_number,
            instruction: null,
            passage: { id: `p${part.index}`, skill: 'READING', title: part.passage.title, body: edits.passage, audio: null },
            items,
          },
        ],
      },
    ],
  })
  return { view: parts[0], answers }
}
