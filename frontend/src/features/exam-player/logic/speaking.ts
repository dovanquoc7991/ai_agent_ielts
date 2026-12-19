import type { QuestionType } from '../../../api'
import { list, rec, str } from '../../exams/json'
import type { SpeakingQuestion } from '../../speaking/controller'
import type { ContentModel, FlatQuestion } from './content'

/** Pure helpers over the Speaking questions of an attempt: part, countdowns and prompt. No DOM, no React. */

/** Server defaults when a question has no `timing` (an older response): Part 1 0/60, Part 2 60/120, Part 3 0/90 seconds. */
const DEFAULTS = { 1: { prep: 0, response: 60 }, 2: { prep: 60, response: 120 }, 3: { prep: 0, response: 90 } } as const
/** Server tolerance added to the response time for the cap of a take. */
const TOLERANCE_MS = 10_000

const PART_OF_TYPE: Partial<Record<QuestionType, 1 | 2 | 3>> = { SPEAKING_PART_1: 1, SPEAKING_PART_2: 2, SPEAKING_PART_3: 3 }

export function speakingPartOf(q: FlatQuestion): 1 | 2 | 3 {
  return q.question.timing?.part ?? PART_OF_TYPE[q.group.question_type] ?? 1
}

const seconds = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)

export function speakingQuestionOf(q: FlatQuestion): SpeakingQuestion {
  const part = speakingPartOf(q)
  const timing = q.question.timing
  const payload = rec(q.question.payload)
  const prepSeconds = timing?.prep_seconds ?? seconds(payload.prep_seconds) ?? DEFAULTS[part].prep
  const responseSeconds = timing?.response_seconds ?? seconds(payload.response_seconds) ?? DEFAULTS[part].response
  return {
    id: q.id,
    part,
    prepSeconds,
    responseSeconds,
    maxDurationMs: timing?.max_duration_ms ?? responseSeconds * 1000 + TOLERANCE_MS,
  }
}

/** The Speaking questions of one section, in order. */
export const speakingQuestions = (model: ContentModel, sectionIndex: number): FlatQuestion[] =>
  model.questions.filter((q) => q.group.skill === 'SPEAKING' && q.sectionIndex === sectionIndex)

export interface SpeakingPrompt {
  topic: string
  prompt: string
  bullets: string[]
}

export function speakingPromptOf(q: FlatQuestion): SpeakingPrompt {
  const payload = rec(q.question.payload)
  return {
    topic: str(rec(q.group.payload).topic),
    prompt: str(payload.prompt),
    bullets: list(payload.bullets).map(str).filter((b) => b !== ''),
  }
}

export interface SpeakingPartCell {
  part: 1 | 2 | 3
  /** Question ids of the part, in order. */
  ids: string[]
}

/** One cell per part that has questions (Part 1, Part 2, Part 3), in the order the parts appear. */
export function speakingPartCells(questions: FlatQuestion[]): SpeakingPartCell[] {
  const cells: SpeakingPartCell[] = []
  for (const q of questions) {
    const part = speakingPartOf(q)
    const cell = cells.find((c) => c.part === part)
    if (cell) cell.ids.push(q.id)
    else cells.push({ part, ids: [q.id] })
  }
  return cells
}
