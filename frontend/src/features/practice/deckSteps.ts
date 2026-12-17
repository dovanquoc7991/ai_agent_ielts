import type { DeckStep } from '../../api'
import type { MessageKey } from '../../i18n/types'

/** Names one session or quiz of a stage. */
export type StepRef = Pick<DeckStep, 'kind' | 'number'>

export const findStep = (steps: DeckStep[], ref: StepRef | null) => (ref ? steps.find((s) => s.kind === ref.kind && s.number === ref.number) : undefined)

/** The step to do now: the first one not finished; undefined when the stage is complete. */
export const nextStep = (steps: DeckStep[]) => steps.find((s) => !s.completed && s.unlocked)

export const stepPracticePath = (deckId: string, { kind, number }: StepRef) => `/practice/flashcards?deck=${encodeURIComponent(deckId)}&${kind.toLowerCase()}=${number}`

export const stepNameKey = (step: StepRef): MessageKey => (step.kind === 'QUIZ' ? 'deckSteps.quiz' : 'deckSteps.session')
