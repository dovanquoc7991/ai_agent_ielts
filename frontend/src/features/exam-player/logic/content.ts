import type { ExamSkill, StudentContent, StudentGroup, StudentItem, StudentPart, StudentPassage, StudentQuestion } from '../../../api'
import type { PlayerFlags } from './config'

/** Pure helpers over the student-safe attempt content: ordering, navigator status, counts. No DOM, no React. */

export interface PlayerAnswer {
  value: string
  flagged: boolean
}
export type AnswerMap = Record<string, PlayerAnswer>

export interface PartView {
  key: string
  sectionIndex: number
  /** Skill of the part's section when the attempt has several sections (a full mock numbers each section from 1), else null. */
  sectionSkill: ExamSkill | null
  partIndex: number
  label: string
  position: number
  instruction: string | null
  passage: StudentPassage | null
  items: StudentItem[]
  /** Student-facing number range of the part, null when it has no questions. */
  first: number | null
  last: number | null
}

export interface FlatQuestion {
  id: string
  /** Student-facing number. */
  number: number
  /** Position in the whole attempt, 0-based. */
  index: number
  sectionIndex: number
  /** Index of the part in `PartView[]`. */
  partIndex: number
  group: StudentGroup
  question: StudentQuestion
}

export interface ContentModel {
  parts: PartView[]
  questions: FlatQuestion[]
}

export function buildContent(content: StudentContent): ContentModel {
  const parts: PartView[] = []
  const questions: FlatQuestion[] = []
  const multiSection = content.sections.length > 1
  content.sections.forEach((section, sectionIndex) => {
    section.parts.forEach((part: StudentPart) => {
      const partIndex = parts.length
      const view: PartView = {
        key: `${section.position}-${part.position}`,
        sectionIndex,
        sectionSkill: multiSection ? section.skill : null,
        partIndex,
        label: part.label,
        position: part.position,
        instruction: part.instruction,
        passage: part.passage,
        items: part.items,
        first: null,
        last: null,
      }
      for (const item of part.items) {
        item.group.questions.forEach((question) => {
          const index = questions.length
          const number = question.number ?? index + 1
          questions.push({ id: question.id, number, index, sectionIndex, partIndex, group: item.group, question })
          view.first = view.first === null ? number : Math.min(view.first, number)
          view.last = view.last === null ? number : Math.max(view.last, number)
        })
      }
      parts.push(view)
    })
  })
  return { parts, questions }
}

/** True when moving from one question to another enters a later section and the section left behind will lock. */
export function crossesSection(questions: FlatQuestion[], fromId: string | null, toId: string, returnToPreviousSection: boolean): boolean {
  if (returnToPreviousSection) return false
  const from = questions.find((q) => q.id === fromId)
  const to = questions.find((q) => q.id === toId)
  return from !== undefined && to !== undefined && to.sectionIndex > from.sectionIndex
}

export const isAnswered = (answers: AnswerMap, id: string): boolean => (answers[id]?.value ?? '').trim() !== ''

export interface Counts {
  total: number
  answered: number
  unanswered: number
  flagged: number
}

export function countAnswers(questions: FlatQuestion[], answers: AnswerMap): Counts {
  let answered = 0
  let flagged = 0
  for (const q of questions) {
    if (isAnswered(answers, q.id)) answered++
    if (answers[q.id]?.flagged) flagged++
  }
  return { total: questions.length, answered, unanswered: questions.length - answered, flagged }
}

export interface NavStatus {
  id: string
  number: number
  answered: boolean
  flagged: boolean
  locked: boolean
  current: boolean
  partIndex: number
}

/** Navigator state per question: status only, never answer content. Locking follows the config flags. */
export function navStatuses(
  questions: FlatQuestion[],
  answers: AnswerMap,
  currentId: string | null,
  flags: PlayerFlags,
): NavStatus[] {
  const current = questions.find((q) => q.id === currentId) ?? null
  return questions.map((q) => {
    const behindSection = current !== null && q.sectionIndex < current.sectionIndex && !flags.navigation.returnToPreviousSection
    const behind = current !== null && q.index < current.index && !flags.navigation.allowPrevious
    return {
      id: q.id,
      number: q.number,
      answered: isAnswered(answers, q.id),
      flagged: answers[q.id]?.flagged === true,
      locked: (behindSection || behind) && q.id !== currentId,
      current: q.id === currentId,
      partIndex: q.partIndex,
    }
  })
}

/** A footer/navigator cell: one question, or all the questions of a "choose TWO" group (one cell with a range label). */
export interface NavCell extends NavStatus {
  /** First and last student-facing number of the cell (equal for a single question). */
  from: number
  to: number
  /** Number of questions in the cell. */
  size: number
}

/**
 * Groups the per-question statuses into cells. A MULTIPLE_CHOICE_MULTI group is one cell: answered when every
 * question of it is answered, flagged when any is, current when the current question is in it, locked when all are.
 * The cell id is the id of its first question (where a jump lands). Counting stays per question (see countAnswers).
 */
export function navCells(questions: FlatQuestion[], statuses: NavStatus[]): NavCell[] {
  const byId = new Map(questions.map((q) => [q.id, q]))
  const cells: NavCell[] = []
  let openGroup: string | null = null
  let openCell: NavCell | null = null
  for (const s of statuses) {
    const q = byId.get(s.id)
    const groupId = q !== undefined && q.group.question_type === 'MULTIPLE_CHOICE_MULTI' ? q.group.id : null
    if (groupId !== null && openCell !== null && openGroup === groupId) {
      const cell: NavCell = openCell
      cell.answered &&= s.answered
      cell.flagged ||= s.flagged
      cell.locked &&= s.locked
      cell.current ||= s.current
      cell.to = Math.max(cell.to, s.number)
      cell.size++
      continue
    }
    const cell: NavCell = { ...s, from: s.number, to: s.number, size: 1 }
    cells.push(cell)
    openGroup = groupId
    openCell = groupId === null ? null : cell
  }
  return cells
}

export interface PartProgress {
  answered: number
  total: number
  /** Every question of the part is answered (the footer shows a tick and a full green line). */
  complete: boolean
  /** First question of the part the candidate may go to (not locked), null when none. */
  firstId: string | null
}

/** Answered-of-total of one part and where a jump to it lands; status only, like the navigator. */
export function partProgress(statuses: NavStatus[], partIndex: number): PartProgress {
  const items = statuses.filter((s) => s.partIndex === partIndex)
  const answered = items.filter((s) => s.answered).length
  return {
    answered,
    total: items.length,
    complete: items.length > 0 && answered === items.length,
    firstId: items.find((s) => !s.locked)?.id ?? null,
  }
}

/** Server rows to client answers; unknown questions are ignored. */
export function answersFromServer(rows: { question_id: string; value: string | null; flagged: boolean }[]): AnswerMap {
  const out: AnswerMap = {}
  for (const r of rows) out[r.question_id] = { value: r.value ?? '', flagged: r.flagged }
  return out
}
