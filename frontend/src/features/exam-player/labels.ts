import type { AttemptStatus } from '../../api'
import type { MessageKey, Translate } from '../../i18n/types'
import { SKILL_KEY } from '../exams/labels'
import type { PartView } from './logic/content'

export const ATTEMPT_STATUS_KEY: Record<AttemptStatus, MessageKey> = {
  IN_PROGRESS: 'exam.status.IN_PROGRESS',
  SUBMITTED: 'exam.status.SUBMITTED',
  EXPIRED: 'exam.status.EXPIRED',
  ABANDONED: 'exam.status.ABANDONED',
  VOIDED: 'exam.status.VOIDED',
}

/** Section name of a part in a multi-section attempt (a full mock numbers each section from 1), else undefined. */
export const sectionName = (t: Translate, part: PartView | undefined): string | undefined =>
  part?.sectionSkill ? t(SKILL_KEY[part.sectionSkill]) : undefined

/** "Reading · Part 1" in a multi-section attempt, the plain part label otherwise. */
export function partTitle(t: Translate, part: PartView): string {
  const section = sectionName(t, part)
  return section ? t('exam.nav.sectionPart', { section, part: part.label }) : part.label
}
