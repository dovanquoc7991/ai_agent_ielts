import type {
  ContentStatus,
  ExamMode,
  ExamModule,
  ExamSkill,
  MediaKind,
  MediaStatus,
  PublicationStatus,
  QuestionType,
} from '../../api'
import type { MessageKey } from '../../i18n/types'
import type { QuestionFamily } from './families'

/** Typed dictionary-key maps for the Sprint 7 enumerations (a typo or a missing value fails type checking). */

export const SKILL_KEY: Record<ExamSkill, MessageKey> = {
  LISTENING: 'bank.enums.skill.LISTENING',
  READING: 'bank.enums.skill.READING',
  WRITING: 'bank.enums.skill.WRITING',
  SPEAKING: 'bank.enums.skill.SPEAKING',
}

export const MODULE_KEY: Record<ExamModule, MessageKey> = {
  ACADEMIC: 'bank.enums.module.ACADEMIC',
  GENERAL_TRAINING: 'bank.enums.module.GENERAL_TRAINING',
  BOTH: 'bank.enums.module.BOTH',
}

export const MODE_KEY: Record<ExamMode, MessageKey> = {
  FULL_MOCK: 'bank.enums.mode.FULL_MOCK',
  SKILL_TEST: 'bank.enums.mode.SKILL_TEST',
  PART_TEST: 'bank.enums.mode.PART_TEST',
}

export const CONTENT_STATUS_KEY: Record<ContentStatus, MessageKey> = {
  DRAFT: 'bank.enums.contentStatus.DRAFT',
  READY: 'bank.enums.contentStatus.READY',
  ARCHIVED: 'bank.enums.contentStatus.ARCHIVED',
}

export const PUBLICATION_STATUS_KEY: Record<PublicationStatus, MessageKey> = {
  DRAFT: 'bank.enums.publicationStatus.DRAFT',
  PUBLISHED: 'bank.enums.publicationStatus.PUBLISHED',
  ARCHIVED: 'bank.enums.publicationStatus.ARCHIVED',
}

export const MEDIA_KIND_KEY: Record<MediaKind, MessageKey> = {
  AUDIO: 'bank.enums.mediaKind.AUDIO',
  IMAGE: 'bank.enums.mediaKind.IMAGE',
  DIAGRAM: 'bank.enums.mediaKind.DIAGRAM',
}

export const MEDIA_STATUS_KEY: Record<MediaStatus, MessageKey> = {
  UPLOADED: 'bank.enums.mediaStatus.UPLOADED',
  READY: 'bank.enums.mediaStatus.READY',
  REJECTED: 'bank.enums.mediaStatus.REJECTED',
}

export const FAMILY_KEY: Record<QuestionFamily, MessageKey> = {
  singleChoice: 'bank.enums.family.singleChoice',
  multiChoice: 'bank.enums.family.multiChoice',
  trueFalse: 'bank.enums.family.trueFalse',
  matching: 'bank.enums.family.matching',
  completion: 'bank.enums.family.completion',
  diagram: 'bank.enums.family.diagram',
  writing: 'bank.enums.family.writing',
  speaking: 'bank.enums.family.speaking',
}

export const QUESTION_TYPE_KEY: Record<QuestionType, MessageKey> = {
  MULTIPLE_CHOICE_SINGLE: 'bank.enums.type.MULTIPLE_CHOICE_SINGLE',
  MULTIPLE_CHOICE_MULTI: 'bank.enums.type.MULTIPLE_CHOICE_MULTI',
  SENTENCE_COMPLETION: 'bank.enums.type.SENTENCE_COMPLETION',
  SUMMARY_COMPLETION: 'bank.enums.type.SUMMARY_COMPLETION',
  NOTE_TABLE_FLOWCHART_COMPLETION: 'bank.enums.type.NOTE_TABLE_FLOWCHART_COMPLETION',
  SHORT_ANSWER: 'bank.enums.type.SHORT_ANSWER',
  TRUE_FALSE_NOT_GIVEN: 'bank.enums.type.TRUE_FALSE_NOT_GIVEN',
  YES_NO_NOT_GIVEN: 'bank.enums.type.YES_NO_NOT_GIVEN',
  MATCHING_HEADINGS: 'bank.enums.type.MATCHING_HEADINGS',
  MATCHING_INFORMATION: 'bank.enums.type.MATCHING_INFORMATION',
  MATCHING_FEATURES: 'bank.enums.type.MATCHING_FEATURES',
  MATCHING_SENTENCE_ENDINGS: 'bank.enums.type.MATCHING_SENTENCE_ENDINGS',
  DIAGRAM_LABEL_COMPLETION: 'bank.enums.type.DIAGRAM_LABEL_COMPLETION',
  MATCHING: 'bank.enums.type.MATCHING',
  PLAN_MAP_DIAGRAM_LABELLING: 'bank.enums.type.PLAN_MAP_DIAGRAM_LABELLING',
  FORM_COMPLETION: 'bank.enums.type.FORM_COMPLETION',
  WRITING_TASK_1_ACADEMIC: 'bank.enums.type.WRITING_TASK_1_ACADEMIC',
  WRITING_TASK_1_GENERAL: 'bank.enums.type.WRITING_TASK_1_GENERAL',
  WRITING_TASK_2: 'bank.enums.type.WRITING_TASK_2',
  SPEAKING_PART_1: 'bank.enums.type.SPEAKING_PART_1',
  SPEAKING_PART_2: 'bank.enums.type.SPEAKING_PART_2',
  SPEAKING_PART_3: 'bank.enums.type.SPEAKING_PART_3',
}

/** Answer values of the true/false families. */
export const TRUE_FALSE_VALUE_KEY: Record<string, MessageKey> = {
  TRUE: 'bank.enums.answer.TRUE',
  FALSE: 'bank.enums.answer.FALSE',
  YES: 'bank.enums.answer.YES',
  NO: 'bank.enums.answer.NO',
  NOT_GIVEN: 'bank.enums.answer.NOT_GIVEN',
}

/** 409/422 `reason` values (never branch on server prose). */
export const BANK_REASON_KEY: Record<string, MessageKey> = {
  bank_item_frozen: 'bank.reasons.bank_item_frozen',
  bank_item_in_use: 'bank.reasons.bank_item_in_use',
  newer_revision_exists: 'bank.reasons.newer_revision_exists',
  media_in_use: 'bank.reasons.media_in_use',
  version_immutable: 'bank.reasons.version_immutable',
  already_published: 'bank.reasons.already_published',
  draft_exists: 'bank.reasons.draft_exists',
  version_not_published: 'bank.reasons.version_not_published',
  exam_set_published: 'bank.reasons.exam_set_published',
  exam_set_locked: 'bank.reasons.exam_set_locked',
  exam_set_archived: 'bank.reasons.exam_set_archived',
  publish_validation_failed: 'bank.reasons.publish_validation_failed',
}

export const enumOptions = <T extends string>(values: readonly T[], keys: Record<T, MessageKey>, t: (k: MessageKey) => string) =>
  values.map((value) => ({ value, label: t(keys[value]) }))
