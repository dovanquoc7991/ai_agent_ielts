import type { ExamConfig } from '../../api'
import type { MessageKey, Translate } from '../../i18n/types'

/**
 * The configuration keys the API accepts (API_CONTRACT "Exam versions": unknown keys are 422). The same
 * list drives the per-mode editor and the per-section editor. An empty value means "use the default".
 */

export type ConfigGroup = 'timer' | 'navigation' | 'feedback' | 'audio' | 'review' | 'retry' | 'entitlement'

export type ConfigFieldId =
  | 'timer.scope'
  | 'timer.seconds'
  | 'timer.enforced'
  | 'timer.review_seconds'
  | 'navigation.order'
  | 'navigation.return_to_previous_section'
  | 'feedback.mode'
  | 'feedback.explanations'
  | 'audio.replay'
  | 'audio.pausable'
  | 'review.flagging'
  | 'review.highlight'
  | 'review.notes'
  | 'retry.allowed'
  | 'entitlement.cost'

interface FieldBase {
  id: ConfigFieldId
  group: ConfigGroup
  key: string
  label: MessageKey
}
export type ConfigField =
  | (FieldBase & { kind: 'enum'; options: string[] })
  | (FieldBase & { kind: 'bool' })
  | (FieldBase & { kind: 'int'; min: number; max: number | null })

export const CONFIG_GROUPS: { id: ConfigGroup; label: MessageKey }[] = [
  { id: 'timer', label: 'exams.config.group.timer' },
  { id: 'navigation', label: 'exams.config.group.navigation' },
  { id: 'feedback', label: 'exams.config.group.feedback' },
  { id: 'audio', label: 'exams.config.group.audio' },
  { id: 'review', label: 'exams.config.group.review' },
  { id: 'retry', label: 'exams.config.group.retry' },
  { id: 'entitlement', label: 'exams.config.group.entitlement' },
]

export const CONFIG_FIELDS: ConfigField[] = [
  { id: 'timer.scope', group: 'timer', key: 'scope', kind: 'enum', options: ['none', 'attempt', 'section', 'part'], label: 'exams.config.field.timerScope' },
  { id: 'timer.seconds', group: 'timer', key: 'seconds', kind: 'int', min: 1, max: 21600, label: 'exams.config.field.timerSeconds' },
  { id: 'timer.enforced', group: 'timer', key: 'enforced', kind: 'bool', label: 'exams.config.field.timerEnforced' },
  { id: 'timer.review_seconds', group: 'timer', key: 'review_seconds', kind: 'int', min: 0, max: null, label: 'exams.config.field.timerReview' },
  { id: 'navigation.order', group: 'navigation', key: 'order', kind: 'enum', options: ['free', 'forward_only'], label: 'exams.config.field.navOrder' },
  { id: 'navigation.return_to_previous_section', group: 'navigation', key: 'return_to_previous_section', kind: 'bool', label: 'exams.config.field.navReturn' },
  { id: 'feedback.mode', group: 'feedback', key: 'mode', kind: 'enum', options: ['immediate', 'after_submit', 'none'], label: 'exams.config.field.feedbackMode' },
  { id: 'feedback.explanations', group: 'feedback', key: 'explanations', kind: 'bool', label: 'exams.config.field.feedbackExplanations' },
  { id: 'audio.replay', group: 'audio', key: 'replay', kind: 'bool', label: 'exams.config.field.audioReplay' },
  { id: 'audio.pausable', group: 'audio', key: 'pausable', kind: 'bool', label: 'exams.config.field.audioPausable' },
  { id: 'review.flagging', group: 'review', key: 'flagging', kind: 'bool', label: 'exams.config.field.reviewFlagging' },
  { id: 'review.highlight', group: 'review', key: 'highlight', kind: 'bool', label: 'exams.config.field.reviewHighlight' },
  { id: 'review.notes', group: 'review', key: 'notes', kind: 'bool', label: 'exams.config.field.reviewNotes' },
  { id: 'retry.allowed', group: 'retry', key: 'allowed', kind: 'bool', label: 'exams.config.field.retryAllowed' },
  { id: 'entitlement.cost', group: 'entitlement', key: 'cost', kind: 'int', min: 0, max: 100, label: 'exams.config.field.entitlementCost' },
]

export const CONFIG_OPTION_KEY: Record<string, MessageKey> = {
  none: 'exams.config.opt.none',
  attempt: 'exams.config.opt.attempt',
  section: 'exams.config.opt.section',
  part: 'exams.config.opt.part',
  free: 'exams.config.opt.free',
  forward_only: 'exams.config.opt.forward_only',
  immediate: 'exams.config.opt.immediate',
  after_submit: 'exams.config.opt.after_submit',
}

/** Field id -> text: '' (default), an enum value, 'true' / 'false', or digits. */
export type ConfigDraft = Record<string, string>

const rec = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

export function configToDraft(config: unknown): ConfigDraft {
  const out: ConfigDraft = {}
  const root = rec(config)
  for (const f of CONFIG_FIELDS) {
    const v = rec(root[f.group])[f.key]
    if (v === undefined || v === null) continue
    out[f.id] = String(v)
  }
  return out
}

/** Only the keys that were set; undefined when nothing is overridden. */
export function draftToConfig(draft: ConfigDraft): ExamConfig | undefined {
  const out: Record<string, Record<string, string | number | boolean>> = {}
  for (const f of CONFIG_FIELDS) {
    const raw = (draft[f.id] ?? '').trim()
    if (raw === '') continue
    const value = f.kind === 'bool' ? raw === 'true' : f.kind === 'int' ? Number(raw) : raw
    out[f.group] = { ...out[f.group], [f.key]: value }
  }
  return Object.keys(out).length > 0 ? (out as ExamConfig) : undefined
}

/** Errors keyed by field id. */
export function validateConfig(draft: ConfigDraft, t: Translate): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const f of CONFIG_FIELDS) {
    if (f.kind !== 'int') continue
    const raw = (draft[f.id] ?? '').trim()
    if (raw === '') continue
    const n = Number(raw)
    if (!/^\d+$/.test(raw) || n < f.min || (f.max !== null && n > f.max)) {
      errors[f.id] = f.max === null ? t('exams.config.atLeast', { min: f.min }) : t('bank.errors.range', { min: f.min, max: f.max })
    }
  }
  return errors
}
