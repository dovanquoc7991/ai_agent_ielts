import type { AdminSenseBody, AdminWord, AdminWordBody, CefrLevel, WordStatus } from '../../../api'
import type { MessageKey } from '../../../i18n/types'

/** Form model, validation and request body of the admin word editor. Plain TypeScript: no DOM, no React. */

export const MAX_SENSES = 10
export const MAX_TOPICS = 10
export const MAX_TAGS = 20

export interface SenseValues {
  /** Stable key for React lists (never sent). */
  uid: string
  definition_en: string
  meaning_vi: string
  example_en: string
  example_vi: string
  collocations: string[]
  synonyms: string[]
  antonyms: string[]
}

export interface WordValues {
  headword: string
  pos: string
  ipa_uk: string
  ipa_us: string
  cefr: CefrLevel | ''
  band_min: string
  band_max: string
  usage_note_en: string
  usage_note_vi: string
  source: string
  licence: string
  topics: string[]
  senses: SenseValues[]
}

let counter = 0
export const newUid = () => `s${++counter}`

export const emptySense = (): SenseValues => ({
  uid: newUid(),
  definition_en: '',
  meaning_vi: '',
  example_en: '',
  example_vi: '',
  collocations: [],
  synonyms: [],
  antonyms: [],
})

export const emptyWord = (): WordValues => ({
  headword: '',
  pos: '',
  ipa_uk: '',
  ipa_us: '',
  cefr: '',
  band_min: '',
  band_max: '',
  usage_note_en: '',
  usage_note_vi: '',
  source: '',
  licence: '',
  topics: [],
  senses: [emptySense()],
})

export function wordToValues(w: AdminWord): WordValues {
  return {
    headword: w.headword,
    pos: w.pos,
    ipa_uk: w.ipa_uk ?? '',
    ipa_us: w.ipa_us ?? '',
    cefr: w.cefr ?? '',
    band_min: w.band_min === null ? '' : String(w.band_min),
    band_max: w.band_max === null ? '' : String(w.band_max),
    usage_note_en: w.usage_note_en ?? '',
    usage_note_vi: w.usage_note_vi ?? '',
    source: w.source,
    licence: w.licence,
    topics: w.topics.map((t) => t.slug),
    senses: (w.senses ?? []).map((s) => ({
      uid: newUid(),
      definition_en: s.definition_en,
      meaning_vi: s.meaning_vi,
      example_en: s.example_en ?? '',
      example_vi: s.example_vi ?? '',
      collocations: s.collocations,
      synonyms: s.synonyms,
      antonyms: s.antonyms,
    })),
  }
}

/** Band values: 0 to 9 in steps of 0.5. */
export const BAND_VALUES: string[] = Array.from({ length: 19 }, (_, i) => String(i / 2))

export type FieldProblem = { key: MessageKey; vars?: Record<string, number> }

/** Errors by field path ("headword", "senses.0.definition_en"). */
export function validateWord(v: WordValues): Record<string, FieldProblem> {
  const e: Record<string, FieldProblem> = {}
  const required = (path: string, value: string, key: MessageKey) => {
    if (!value.trim()) e[path] = { key }
  }
  required('headword', v.headword, 'admin.vocabulary.editor.errors.headword')
  required('pos', v.pos, 'admin.vocabulary.editor.errors.pos')
  required('source', v.source, 'admin.vocabulary.editor.errors.source')
  required('licence', v.licence, 'admin.vocabulary.editor.errors.licence')
  if (v.headword.trim().length > 120) e.headword = { key: 'validation.maxChars', vars: { max: 120 } }
  if (v.source.trim().length > 160) e.source = { key: 'validation.maxChars', vars: { max: 160 } }
  if (v.licence.trim().length > 80) e.licence = { key: 'validation.maxChars', vars: { max: 80 } }
  for (const f of ['ipa_uk', 'ipa_us'] as const) if (v[f].length > 80) e[f] = { key: 'validation.maxChars', vars: { max: 80 } }
  for (const f of ['usage_note_en', 'usage_note_vi'] as const) if (v[f].length > 300) e[f] = { key: 'validation.maxChars', vars: { max: 300 } }
  if (v.band_min !== '' && v.band_max !== '' && Number(v.band_max) < Number(v.band_min)) e.band_max = { key: 'admin.vocabulary.editor.errors.bandOrder' }
  if (v.topics.length > MAX_TOPICS) e.topics = { key: 'admin.vocabulary.editor.errors.topicsMax', vars: { max: MAX_TOPICS } }
  v.senses.forEach((s, i) => {
    required(`senses.${i}.definition_en`, s.definition_en, 'admin.vocabulary.editor.errors.definition')
    required(`senses.${i}.meaning_vi`, s.meaning_vi, 'admin.vocabulary.editor.errors.meaningVi')
    for (const f of ['example_en', 'example_vi'] as const) if (s[f].length > 300) e[`senses.${i}.${f}`] = { key: 'validation.maxChars', vars: { max: 300 } }
  })
  return e
}

const orNull = (s: string) => s.trim() || null

export function toBody(v: WordValues): AdminWordBody {
  const num = (s: string) => (s === '' ? null : Number(s))
  return {
    headword: v.headword.trim(),
    pos: v.pos.trim(),
    source: v.source.trim(),
    licence: v.licence.trim(),
    ipa_uk: orNull(v.ipa_uk),
    ipa_us: orNull(v.ipa_us),
    cefr: v.cefr === '' ? null : v.cefr,
    band_min: num(v.band_min),
    band_max: num(v.band_max),
    usage_note_en: orNull(v.usage_note_en),
    usage_note_vi: orNull(v.usage_note_vi),
    topics: v.topics,
    senses: v.senses.map(
      (s): AdminSenseBody => ({
        definition_en: s.definition_en.trim(),
        meaning_vi: s.meaning_vi.trim(),
        example_en: orNull(s.example_en),
        example_vi: orNull(s.example_vi),
        collocations: s.collocations,
        synonyms: s.synonyms,
        antonyms: s.antonyms,
      }),
    ),
  }
}

/** Adds the tags typed in `raw` (comma separated) to `list`: trimmed, no empties, no duplicates (case-insensitive), capped. */
export function addTags(list: string[], raw: string, max = MAX_TAGS): string[] {
  const out = [...list]
  for (const part of raw.split(',')) {
    const tag = part.trim().replace(/\s+/g, ' ')
    if (!tag || out.length >= max) continue
    if (!out.some((x) => x.toLowerCase() === tag.toLowerCase())) out.push(tag)
  }
  return out
}

export interface StatusAction {
  to: WordStatus
  labelKey: MessageKey
  primary?: boolean
}

/** The transitions the API allows from each status (docs/api/API_CONTRACT.md, Admin: word bank). */
export function statusActions(status: WordStatus): StatusAction[] {
  switch (status) {
    case 'DRAFT':
      return [{ to: 'IN_REVIEW', labelKey: 'admin.vocabulary.status.actions.submit', primary: true }]
    case 'IN_REVIEW':
      return [
        { to: 'PUBLISHED', labelKey: 'admin.vocabulary.status.actions.publish', primary: true },
        { to: 'DRAFT', labelKey: 'admin.vocabulary.status.actions.toDraft' },
      ]
    case 'PUBLISHED':
      return [
        { to: 'ARCHIVED', labelKey: 'admin.vocabulary.status.actions.archive' },
        { to: 'IN_REVIEW', labelKey: 'admin.vocabulary.status.actions.toReview' },
      ]
    case 'ARCHIVED':
      return [{ to: 'DRAFT', labelKey: 'admin.vocabulary.status.actions.toDraft' }]
  }
}
