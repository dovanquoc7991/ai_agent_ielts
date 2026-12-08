import type { ExamMode, ExamModule, ExamSkill, QuestionType } from '../../api'

/**
 * Question types are data; the editor is chosen per FAMILY (QUESTION_BANK_DESIGN, "build editors by type
 * family"). The server validates by the same eight families (API_CONTRACT "Payload rules").
 */
export type QuestionFamily =
  | 'singleChoice'
  | 'multiChoice'
  | 'trueFalse'
  | 'matching'
  | 'completion'
  | 'diagram'
  | 'writing'
  | 'speaking'

export const TYPE_FAMILY: Record<QuestionType, QuestionFamily> = {
  MULTIPLE_CHOICE_SINGLE: 'singleChoice',
  MULTIPLE_CHOICE_MULTI: 'multiChoice',
  TRUE_FALSE_NOT_GIVEN: 'trueFalse',
  YES_NO_NOT_GIVEN: 'trueFalse',
  MATCHING_HEADINGS: 'matching',
  MATCHING_INFORMATION: 'matching',
  MATCHING_FEATURES: 'matching',
  MATCHING_SENTENCE_ENDINGS: 'matching',
  MATCHING: 'matching',
  SENTENCE_COMPLETION: 'completion',
  SUMMARY_COMPLETION: 'completion',
  NOTE_TABLE_FLOWCHART_COMPLETION: 'completion',
  FORM_COMPLETION: 'completion',
  SHORT_ANSWER: 'completion',
  DIAGRAM_LABEL_COMPLETION: 'diagram',
  PLAN_MAP_DIAGRAM_LABELLING: 'diagram',
  WRITING_TASK_1_ACADEMIC: 'writing',
  WRITING_TASK_1_GENERAL: 'writing',
  WRITING_TASK_2: 'writing',
  SPEAKING_PART_1: 'speaking',
  SPEAKING_PART_2: 'speaking',
  SPEAKING_PART_3: 'speaking',
}

export const familyOf = (type: QuestionType): QuestionFamily => TYPE_FAMILY[type]

const COMMON: QuestionType[] = [
  'MULTIPLE_CHOICE_SINGLE',
  'MULTIPLE_CHOICE_MULTI',
  'SENTENCE_COMPLETION',
  'SUMMARY_COMPLETION',
  'NOTE_TABLE_FLOWCHART_COMPLETION',
  'SHORT_ANSWER',
]

/** Which types each skill may use (API_CONTRACT "Question types"). */
export const TYPES_BY_SKILL: Record<ExamSkill, QuestionType[]> = {
  READING: [
    ...COMMON,
    'TRUE_FALSE_NOT_GIVEN',
    'YES_NO_NOT_GIVEN',
    'MATCHING_HEADINGS',
    'MATCHING_INFORMATION',
    'MATCHING_FEATURES',
    'MATCHING_SENTENCE_ENDINGS',
    'DIAGRAM_LABEL_COMPLETION',
  ],
  LISTENING: [...COMMON, 'MATCHING', 'PLAN_MAP_DIAGRAM_LABELLING', 'FORM_COMPLETION'],
  WRITING: ['WRITING_TASK_1_ACADEMIC', 'WRITING_TASK_1_GENERAL', 'WRITING_TASK_2'],
  SPEAKING: ['SPEAKING_PART_1', 'SPEAKING_PART_2', 'SPEAKING_PART_3'],
}

export const SKILLS: ExamSkill[] = ['LISTENING', 'READING', 'WRITING', 'SPEAKING']
export const PASSAGE_SKILLS: ('READING' | 'LISTENING')[] = ['READING', 'LISTENING']
export const MODULES: ExamModule[] = ['ACADEMIC', 'GENERAL_TRAINING', 'BOTH']
export const MODES: ExamMode[] = ['FULL_MOCK', 'SKILL_TEST', 'PART_TEST']

/** Skills whose groups are bound to a passage or audio section. */
export const hasPassage = (skill: ExamSkill) => skill === 'READING' || skill === 'LISTENING'

/** Reading-only families of three fixed answers. */
export const TRUE_FALSE_ANSWERS: Record<'TRUE_FALSE_NOT_GIVEN' | 'YES_NO_NOT_GIVEN', string[]> = {
  TRUE_FALSE_NOT_GIVEN: ['TRUE', 'FALSE', 'NOT_GIVEN'],
  YES_NO_NOT_GIVEN: ['YES', 'NO', 'NOT_GIVEN'],
}

/** Limits copied from the API contract (the server stays authoritative). */
export const LIMITS = {
  maxQuestions: 60,
  singleOptions: { min: 2, max: 8 },
  multiOptions: { min: 3, max: 10 },
  matchingOptions: { min: 2, max: 26 },
  wordBank: { min: 2, max: 30 },
  maxWords: { min: 1, max: 10 },
  answers: { min: 1, max: 10 },
  marks: { min: 1, max: 10 },
  writingMinWords: { min: 1, max: 2000 },
  responseSeconds: { min: 5, max: 600 },
  prepSeconds: { min: 0, max: 600 },
  bullets: 6,
  labelMax: 4,
  heading: 60,
  title: 190,
  source: 190,
} as const
