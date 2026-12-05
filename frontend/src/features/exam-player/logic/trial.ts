import type { ExamAccess, ExamSkill } from '../../../api'

/** Free trial attempts (per skill) as the catalog and detail report them in `access`; fields an older response lacks read as null. */
export interface TrialInfo {
  via: 'PACKAGE' | 'TRIAL' | null
  remaining: number | null
  total: number | null
}

export function trialOf(access: ExamAccess | null | undefined): TrialInfo {
  return { via: access?.via ?? null, remaining: access?.trial_remaining ?? null, total: access?.trial_total ?? null }
}

/** A start would use a free trial attempt. */
export const onTrial = (access: ExamAccess | null | undefined): boolean => trialOf(access).via === 'TRIAL'

/** Not allowed and the free attempts of the skill are all used (needs the total to say so). */
export function trialExhausted(access: ExamAccess | null | undefined): boolean {
  const { remaining, total } = trialOf(access)
  return access != null && !access.allowed && remaining === 0 && total !== null
}

/** Skills that have their own label in the catalog switch. */
export const isCatalogSkill = (skill: ExamSkill | null): skill is 'LISTENING' | 'READING' => skill === 'LISTENING' || skill === 'READING'
