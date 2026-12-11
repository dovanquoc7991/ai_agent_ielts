import { isApiError, SPELL_CATEGORIES, SPELL_LEVELS, type SpellCategory, type SpellConfusion, type SpellDiffOp, type SpellInputHint, type SpellSessionCategory } from '../../api'
import type { EmojiName } from '../../components/ui/emojiAssets'
import type { Translate } from '../../i18n/types'
import type { VocabHue } from './vocabLogic'

/** Plain TypeScript for the Spelling lab screens: no DOM and no React, so it can be reused on mobile. */

/** Decorative looks (the text always carries the meaning). */
export const SPELL_THEME: Record<SpellSessionCategory, { hue: VocabHue; emoji: EmojiName }> = {
  ALPHABET: { hue: 'violet', emoji: 'books' },
  NAME: { hue: 'teal', emoji: 'writing-hand' },
  PHONE: { hue: 'amber', emoji: 'microphone' },
  ADDRESS: { hue: 'sky', emoji: 'package' },
  DATE_TIME: { hue: 'rose', emoji: 'stopwatch' },
  EMAIL_WEB: { hue: 'violet', emoji: 'light-bulb' },
  WEAK_SPOTS: { hue: 'amber', emoji: 'bullseye' },
}

export type SpellFailure =
  | { kind: 'daily_limit'; limit: number | null }
  | { kind: 'hearts_exhausted' }
  | { kind: 'not_available' }
  | { kind: 'expired' }
  | { kind: 'finished' }
  | { kind: 'other' }

/** Classifies a refused start/answer/finish by the documented `reason` (not by the message). */
export function spellFailure(error: unknown): SpellFailure {
  if (isApiError(error)) {
    const data = (error.data ?? {}) as { quota?: { lab_sessions_per_day?: unknown } }
    const limit = data.quota?.lab_sessions_per_day
    if (error.status === 403 && error.reason === 'hearts_exhausted') return { kind: 'hearts_exhausted' }
    if (error.status === 403 && error.reason === 'daily_limit') return { kind: 'daily_limit', limit: typeof limit === 'number' ? limit : null }
    if (error.status === 422 && error.reason === 'not_available') return { kind: 'not_available' }
    if (error.status === 409 && error.reason === 'session_expired') return { kind: 'expired' }
    if (error.status === 409 && error.reason === 'session_finished') return { kind: 'finished' }
  }
  return { kind: 'other' }
}

export interface SpellInputProps {
  inputMode: 'text' | 'numeric'
  autoCapitalize: 'characters' | 'words' | 'off'
  /** Letters and postcodes are shown in capitals (CSS only; the server upper-cases anyway). */
  upper: boolean
}

/**
 * How the answer field behaves per `input_hint`. Digits use the numeric keypad (`inputMode`) but stay a text
 * input so spaces and hyphens can be typed (the server ignores them for phone numbers and postcodes).
 */
export function inputPropsFor(hint: SpellInputHint, category?: SpellCategory): SpellInputProps {
  // Dates, times and e-mail/web addresses are free text: never capitalise them (the key is case-insensitive).
  if (category === 'DATE_TIME' || category === 'EMAIL_WEB') return { inputMode: 'text', autoCapitalize: 'off', upper: false }
  if (hint === 'digits') return { inputMode: 'numeric', autoCapitalize: 'off', upper: false }
  if (hint === 'letters' || hint === 'alphanumeric') return { inputMode: 'text', autoCapitalize: 'characters', upper: true }
  return { inputMode: 'text', autoCapitalize: 'words', upper: false }
}

export const SPELL_PAGE = '/dashboard/vocabulary/spelling'

/** `?category=NAME&level=2` (from the Listening result recommendation) selects a hub category; anything else is ignored. */
export function prefillFromQuery(params: URLSearchParams): { category: SpellCategory; level: number | null } | null {
  const category = SPELL_CATEGORIES.find((c) => c === params.get('category'))
  if (!category) return null
  const level = Number(params.get('level'))
  return { category, level: (SPELL_LEVELS as readonly number[]).includes(level) ? level : null }
}

/** Which hint sentence goes under the field: the two VT-5 categories have their own, the others follow `input_hint`. */
export const inputHintKey = (hint: SpellInputHint, category?: SpellCategory) =>
  category === 'DATE_TIME' || category === 'EMAIL_WEB' ? (`vocabulary.spelling.input.${category}` as const) : (`vocabulary.spelling.input.${hint}` as const)

/** The hub link of a recommendation. */
export const spellLink = (category: SpellCategory, level: number) => `${SPELL_PAGE}?category=${category}&level=${level}`

/** One aligned cell of the character diff. */
export interface DiffCell {
  state: 'match' | 'wrong' | 'missing' | 'extra'
  /** What the answer has at this place (null for an extra character). */
  expected: string | null
  /** What the learner typed here (null for a missing character). */
  actual: string | null
}

const STATE: Record<SpellDiffOp['op'], DiffCell['state']> = { match: 'match', sub: 'wrong', del: 'missing', ins: 'extra' }

export function diffCells(diff: readonly SpellDiffOp[]): DiffCell[] {
  return diff.map((d) => ({ state: STATE[d.op] ?? 'wrong', expected: d.expected, actual: d.actual }))
}

/** A space cannot be seen: show an open-box symbol instead (the accessible text says "space"). */
export const visibleChar = (c: string | null): string => (c === null ? '' : c === ' ' ? '␣' : c)

export type SpellTagKey = 'letter_swap' | 'digit_swap' | 'letter_digit_mix' | 'transposed' | 'missing_double' | 'distractor_taken' | 'wrong_grouping' | 'letter_in_digit_field' | 'letter_o_for_zero' | 'missing_meridiem' | 'symbol_word'
const KNOWN_TAGS: readonly string[] = ['letter_swap', 'digit_swap', 'letter_digit_mix', 'transposed', 'missing_double', 'distractor_taken', 'wrong_grouping', 'letter_in_digit_field', 'letter_o_for_zero', 'missing_meridiem', 'symbol_word']
export const isKnownTag = (tag: string): tag is SpellTagKey => KNOWN_TAGS.includes(tag)

/** Which sentence describes a weak spot: a heard pair, a missed character, or a structural slip. */
export type WeakSpotKind = 'pair' | 'missed' | 'double' | 'order' | 'grouping' | 'structure'
export function weakSpotKind(c: Pick<SpellConfusion, 'kind' | 'expected' | 'actual'>): WeakSpotKind {
  if (c.kind === 'STRUCTURE') {
    const e = c.expected.toLowerCase()
    return e === 'double' || e === 'order' || e === 'grouping' ? e : 'structure'
  }
  return c.actual === null || c.actual === '' ? 'missed' : 'pair'
}

/** A confusion as a sentence (results and weak-spots panel). Expected = what was said, actual = what was typed. */
export function confusionText(t: Translate, c: Pick<SpellConfusion, 'kind' | 'expected' | 'actual'>): string {
  switch (weakSpotKind(c)) {
    case 'pair':
      return t('vocabulary.spelling.weak.pair', { expected: c.expected, actual: c.actual ?? '' })
    case 'missed':
      return t('vocabulary.spelling.weak.missed', { expected: c.expected })
    case 'double':
      return t('vocabulary.spelling.weak.double')
    case 'order':
      return t('vocabulary.spelling.weak.order')
    case 'grouping':
      return t('vocabulary.spelling.weak.grouping')
    default:
      return t('vocabulary.spelling.weak.structure', { what: c.expected })
  }
}
