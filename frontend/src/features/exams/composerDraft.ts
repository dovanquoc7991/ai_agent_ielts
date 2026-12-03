import type {
  AdminExamVersion,
  ExamMode,
  ExamSkill,
  VersionBody,
  VersionConfig,
  VersionGroupRef,
  VersionPassageRef,
} from '../../api'
import type { Translate } from '../../i18n/types'
import { newUid } from '../admin/packageForm'
import { configToDraft, draftToConfig, validateConfig, type ConfigDraft } from './configFields'
import { MODES, hasPassage } from './families'

/** Form-state model of an exam version (sections -> parts -> items that REFERENCE bank rows). Pure: no DOM. */

export interface ItemDraft {
  uid: string
  group: VersionGroupRef
}

export interface PartDraft {
  uid: string
  label: string
  instruction: string
  passage: VersionPassageRef | null
  items: ItemDraft[]
}

export interface SectionDraft {
  uid: string
  skill: ExamSkill
  title: string
  config: ConfigDraft
  parts: PartDraft[]
}

export interface VersionDraft {
  allowedModes: ExamMode[]
  modeConfig: Partial<Record<ExamMode, ConfigDraft>>
  notes: string
  sections: SectionDraft[]
}

export const LIMITS_COMPOSER = { sections: 8, parts: 20, items: 40, partLabel: 100 } as const

export function fromVersion(v: AdminExamVersion): VersionDraft {
  const config = typeof v.config === 'object' && v.config !== null && !Array.isArray(v.config) ? (v.config as VersionConfig) : {}
  const modeConfig: Partial<Record<ExamMode, ConfigDraft>> = {}
  for (const mode of MODES) modeConfig[mode] = configToDraft(config[mode])
  return {
    allowedModes: v.allowed_modes,
    modeConfig,
    notes: v.notes ?? '',
    sections: (v.sections ?? []).map((s) => ({
      uid: newUid(),
      skill: s.skill,
      title: s.title,
      config: configToDraft(s.config),
      parts: s.parts.map((p) => ({
        uid: newUid(),
        label: p.label,
        instruction: p.instruction ?? '',
        passage: p.passage,
        items: p.items.map((i) => ({ uid: newUid(), group: i.group })),
      })),
    })),
  }
}

/** Labels are passed in already translated ("Part 1"). */
export const newPart = (label: string): PartDraft => ({ uid: newUid(), label, instruction: '', passage: null, items: [] })

export const newSection = (skill: ExamSkill, title: string, firstPartLabel: string): SectionDraft => ({
  uid: newUid(),
  skill,
  title,
  config: {},
  parts: [newPart(firstPartLabel)],
})

export function toVersionBody(d: VersionDraft): VersionBody {
  const config: VersionConfig = {}
  for (const mode of d.allowedModes) {
    const cfg = draftToConfig(d.modeConfig[mode] ?? {})
    if (cfg) config[mode] = cfg
  }
  return {
    allowed_modes: d.allowedModes,
    config,
    notes: d.notes.trim() === '' ? null : d.notes.trim(),
    sections: d.sections.map((s) => {
      const cfg = draftToConfig(s.config)
      return {
        skill: s.skill,
        title: s.title.trim(),
        ...(cfg ? { config: cfg } : {}),
        parts: s.parts.map((p) => ({
          label: p.label.trim(),
          passage_id: hasPassage(s.skill) ? (p.passage?.id ?? null) : null,
          instruction: p.instruction.trim() === '' ? null : p.instruction.trim(),
          items: p.items.map((i) => ({ question_group_id: i.group.id })),
        })),
      }
    }),
  }
}

export const versionSignature = (d: VersionDraft): string => JSON.stringify(toVersionBody(d))

/**
 * Question numbers a section would receive at publish: consecutive per section, one per question;
 * Writing and Speaking groups are not numbered. Keyed by item uid. (The server computes the real ones.)
 */
export function numberItems(section: SectionDraft): Map<string, { start: number; end: number } | null> {
  const out = new Map<string, { start: number; end: number } | null>()
  let next = 1
  const numbered = section.skill === 'READING' || section.skill === 'LISTENING'
  for (const part of section.parts) {
    for (const item of part.items) {
      const n = item.group.questions_count
      if (!numbered || n < 1) {
        out.set(item.uid, null)
        continue
      }
      out.set(item.uid, { start: next, end: next + n - 1 })
      next += n
    }
  }
  return out
}

export type VersionErrors = Record<string, string>

/** Cheap client checks, keyed by the same paths the API uses (`sections.0.parts.1.items.2.question_group_id`). */
export function validateVersion(d: VersionDraft, t: Translate): VersionErrors {
  const out: VersionErrors = {}
  if (d.allowedModes.length < 1) out.allowed_modes = t('exams.errors.modesRequired')
  for (const mode of d.allowedModes) {
    for (const [id, message] of Object.entries(validateConfig(d.modeConfig[mode] ?? {}, t))) out[`config.${mode}.${id}`] = message
  }
  if (d.sections.length > LIMITS_COMPOSER.sections) out.sections = t('exams.errors.tooMany', { max: LIMITS_COMPOSER.sections })
  d.sections.forEach((s, i) => {
    const sp = `sections.${i}`
    if (s.title.trim() === '') out[`${sp}.title`] = t('exams.errors.sectionTitle')
    for (const [id, message] of Object.entries(validateConfig(s.config, t))) out[`${sp}.config.${id}`] = message
    if (s.parts.length > LIMITS_COMPOSER.parts) out[`${sp}.parts`] = t('exams.errors.tooMany', { max: LIMITS_COMPOSER.parts })
    const seen = new Set<string>()
    s.parts.forEach((p, j) => {
      const pp = `${sp}.parts.${j}`
      const label = p.label.trim()
      if (label === '' || label.length > LIMITS_COMPOSER.partLabel) out[`${pp}.label`] = t('exams.errors.partLabel', { max: LIMITS_COMPOSER.partLabel })
      if (p.passage && p.passage.skill !== s.skill) out[`${pp}.passage_id`] = t('exams.errors.passageSkill')
      if (p.items.length > LIMITS_COMPOSER.items) out[`${pp}.items`] = t('exams.errors.tooMany', { max: LIMITS_COMPOSER.items })
      p.items.forEach((item, k) => {
        const ip = `${pp}.items.${k}.question_group_id`
        if (item.group.skill !== s.skill) out[ip] = t('exams.errors.groupSkill')
        else if (seen.has(item.group.id)) out[ip] = t('exams.errors.groupTwice')
        seen.add(item.group.id)
      })
    })
  })
  return out
}

/** Errors below a prefix, with the prefix removed (`sections.0.config.timer.seconds` -> `timer.seconds`). */
export function errorsUnder(errors: VersionErrors, prefix: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(errors)) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v
  return out
}

/** DOM id of the nearest composer element for an API path (used by "go to" links). */
export function elementIdForPath(path: string): string {
  const m = /^sections\.(\d+)(?:\.parts\.(\d+)(?:\.items\.(\d+))?)?/.exec(path)
  if (m) {
    if (m[3] !== undefined) return `ex-item-${m[1]}-${m[2]}-${m[3]}`
    if (m[2] !== undefined) return `ex-part-${m[1]}-${m[2]}`
    return `ex-section-${m[1]}`
  }
  if (path.startsWith('allowed_modes')) return 'ex-modes'
  if (path.startsWith('config')) return 'ex-modes'
  return 'ex-version-top'
}

/** "Section 2 > Part 1 > Item 3" for an API path; `null` for paths that are not in the composition. */
export function pathCrumbs(path: string): { section?: number; part?: number; item?: number } {
  const m = /^sections\.(\d+)(?:\.parts\.(\d+)(?:\.items\.(\d+))?)?/.exec(path)
  if (!m) return {}
  return {
    section: Number(m[1]) + 1,
    part: m[2] === undefined ? undefined : Number(m[2]) + 1,
    item: m[3] === undefined ? undefined : Number(m[3]) + 1,
  }
}
