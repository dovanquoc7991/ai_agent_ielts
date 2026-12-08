import type { AdminExamSet, ExamMode, ExamModule, ExamSetBody, ExamSkill } from '../../api'

export interface SetValues {
  title: string
  slug: string
  kind: ExamMode
  skill: ExamSkill | ''
  module: ExamModule
}

export const emptySetValues = (): SetValues => ({ title: '', slug: '', kind: 'SKILL_TEST', skill: 'LISTENING', module: 'BOTH' })

export const fromSet = (s: AdminExamSet): SetValues => ({ title: s.title, slug: s.slug, kind: s.kind, skill: s.skill ?? '', module: s.module })

/** A Full Mock set has no single skill; every other kind needs one. */
export function toSetBody(v: SetValues, locked: boolean): ExamSetBody {
  if (locked) return { title: v.title.trim() }
  return {
    title: v.title.trim(),
    ...(v.slug.trim() !== '' ? { slug: v.slug.trim() } : {}),
    kind: v.kind,
    skill: v.kind === 'FULL_MOCK' ? null : v.skill === '' ? null : v.skill,
    module: v.module,
  }
}
