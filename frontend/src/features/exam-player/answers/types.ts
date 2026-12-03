import type { StudentGroup, StudentQuestion } from '../../../api'
import type { AnswerMap } from '../logic/content'

export interface AnswerProps {
  group: StudentGroup
  answers: AnswerMap
  readOnly: boolean
  onChange: (questionId: string, value: string) => void
  /** Called when a text input loses focus: the shell sends the queued edits right away. */
  onCommit: () => void
  /** The question the candidate is on: its number box gets the current-question border. */
  currentId?: string | null
}

export const valueOf = (answers: AnswerMap, q: StudentQuestion): string => answers[q.id]?.value ?? ''

/** DOM id of the element that takes focus when the navigator moves to a question. */
export const questionDomId = (questionId: string) => `xp-q-${questionId}`
