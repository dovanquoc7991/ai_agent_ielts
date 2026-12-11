import { isApiError, type Achievements, type ReviewCard, type VocabQuest, type UserWordSource, type UserWordState, type VocabAccent, type VocabWordParams, type WordItem } from '../../api'
import type { EmojiName } from '../../components/ui/emojiAssets'
import type { GameType } from '../../api'
import type { Locale, MessageKey } from '../../i18n/types'

/** Plain TypeScript for the learner vocabulary screens: no DOM and no React, so it can be reused on mobile. */

/** Decorative looks (the text always carries the meaning): hue family and emoji per game, and per deck by index. */
export type VocabHue = 'violet' | 'teal' | 'amber' | 'rose' | 'sky'
export const GAME_THEME: Record<GameType, { hue: VocabHue; emoji: EmojiName }> = {
  MULTIPLE_CHOICE: { hue: 'violet', emoji: 'bullseye' },
  TYPE_WORD: { hue: 'teal', emoji: 'writing-hand' },
  MATCH_PAIRS: { hue: 'amber', emoji: 'gem-stone' },
  CLOZE: { hue: 'rose', emoji: 'light-bulb' },
}
export const DECK_HUES: readonly VocabHue[] = ['violet', 'teal', 'amber', 'rose', 'sky']
export const DECK_EMOJI: readonly EmojiName[] = ['books', 'brain', 'light-bulb', 'open-book', 'gem-stone']

export const WORDS_PER_PAGE = 20
export const MY_WORDS_PER_PAGE = 20

/** Speech rates the vocabulary settings offer: 0.5x to 1.5x in 0.1 steps. */
export const SPEECH_RATES: readonly number[] = Array.from({ length: 11 }, (_, i) => (5 + i) / 10)

export const STATE_KEY: Record<UserWordState, MessageKey> = {
  NEW: 'vocabulary.state.NEW',
  LEARNING: 'vocabulary.state.LEARNING',
  REVIEWING: 'vocabulary.state.REVIEWING',
  MASTERED: 'vocabulary.state.MASTERED',
}

export const SOURCE_KEY: Record<UserWordSource, MessageKey> = {
  MANUAL: 'vocabulary.source.MANUAL',
  BANK: 'vocabulary.source.BANK',
  READING: 'vocabulary.source.READING',
  LISTENING: 'vocabulary.source.LISTENING',
  MISTAKE: 'vocabulary.source.MISTAKE',
}

export const POS_OPTIONS = ['noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'phrase', 'phrasal verb'] as const

export interface MeaningLine {
  lang: 'en' | 'vi'
  text: string
}

/**
 * Meanings to show for a bank word. English is always available; the Vietnamese meaning follows the learner's
 * show_vi setting. The line in the UI language comes first.
 */
export function meaningLines(
  word: Pick<WordItem, 'definition_en' | 'meaning_vi'>,
  opts: { showVi: boolean; locale: Locale },
): MeaningLine[] {
  const en = word.definition_en?.trim() ? ({ lang: 'en', text: word.definition_en.trim() } as const) : null
  const vi = opts.showVi && word.meaning_vi?.trim() ? ({ lang: 'vi', text: word.meaning_vi.trim() } as const) : null
  const lines = opts.locale === 'vi' ? [vi, en] : [en, vi]
  return lines.filter((l): l is MeaningLine => l !== null)
}

/** IPA matching the accent preference (US for en-US, otherwise UK), falling back to the other one. */
export function ipaText(word: Pick<WordItem, 'ipa_uk' | 'ipa_us'>, accent: VocabAccent): string | null {
  const first = accent === 'en-US' ? word.ipa_us : word.ipa_uk
  const second = accent === 'en-US' ? word.ipa_uk : word.ipa_us
  return first || second || null
}

/** Query params of the word bank from the URL values (page is separate). */
export function wordBankParams(get: (key: string) => string, page: number): VocabWordParams {
  return {
    q: get('q').trim() || undefined,
    topic: get('topic') || undefined,
    cefr: get('cefr') || undefined,
    pos: get('pos') || undefined,
    page,
    per_page: WORDS_PER_PAGE,
  }
}

export type SaveFailure =
  | { kind: 'already_saved'; id: string | null }
  | { kind: 'fields'; errors: Record<string, string> }
  | { kind: 'other' }

/** Maps a failed save/update of a learner word to what the UI should show. */
export function saveFailure(error: unknown): SaveFailure {
  if (isApiError(error)) {
    if (error.status === 409 && error.reason === 'already_saved') {
      const id = (error.data as { id?: unknown } | null | undefined)?.id
      return { kind: 'already_saved', id: typeof id === 'string' ? id : null }
    }
    if (error.status === 422 && error.errors) {
      const errors: Record<string, string> = {}
      for (const [k, v] of Object.entries(error.errors)) if (v[0]) errors[k] = v[0]
      return { kind: 'fields', errors }
    }
  }
  return { kind: 'other' }
}

export interface CustomWordValues {
  term: string
  pos: string
  meaning: string
  example: string
  note: string
}

export const EMPTY_CUSTOM_WORD: CustomWordValues = { term: '', pos: '', meaning: '', example: '', note: '' }

const POS_PATTERN = /^[A-Za-z][A-Za-z .-]*$/

/** Client-side checks mirroring the server limits; values are message keys with optional vars. */
export function validateCustomWord(v: CustomWordValues): Partial<Record<keyof CustomWordValues, { key: MessageKey; vars?: Record<string, number> }>> {
  const e: Partial<Record<keyof CustomWordValues, { key: MessageKey; vars?: Record<string, number> }>> = {}
  if (!v.term.trim()) e.term = { key: 'vocabulary.myWords.form.termRequired' }
  else if (v.term.trim().length > 120) e.term = { key: 'validation.maxChars', vars: { max: 120 } }
  if (!v.meaning.trim()) e.meaning = { key: 'vocabulary.myWords.form.meaningRequired' }
  else if (v.meaning.trim().length > 1000) e.meaning = { key: 'validation.maxChars', vars: { max: 1000 } }
  if (v.pos.trim() && (v.pos.trim().length > 24 || !POS_PATTERN.test(v.pos.trim()))) e.pos = { key: 'vocabulary.myWords.form.posInvalid' }
  if (v.example.trim().length > 300) e.example = { key: 'validation.maxChars', vars: { max: 300 } }
  if (v.note.trim().length > 300) e.note = { key: 'validation.maxChars', vars: { max: 300 } }
  return e
}

/** Request body of a custom word: empty optional fields are left out. */
export function customWordBody(v: CustomWordValues) {
  return {
    term: v.term.trim(),
    meaning: v.meaning.trim(),
    ...(v.pos.trim() ? { pos: v.pos.trim() } : {}),
    ...(v.example.trim() ? { example: v.example.trim() } : {}),
    ...(v.note.trim() ? { note: v.note.trim() } : {}),
  }
}

export interface CardContent {
  /** Meanings in display order; `lang` is set for bank words (en/vi), unset for a custom word's own text. */
  meanings: { lang?: 'en' | 'vi'; text: string }[]
  example: { en: string; vi: string | null } | null
  note: string | null
}

/** What the back of a review card shows. The Vietnamese lines follow the learner's show_vi setting. */
export function cardContent(
  card: Pick<ReviewCard, 'senses' | 'meaning' | 'example' | 'note' | 'context_sentence'>,
  opts: { showVi: boolean; locale: Locale },
): CardContent {
  const sense = card.senses[0]
  if (sense) {
    const meanings = meaningLines({ definition_en: sense.definition_en, meaning_vi: sense.meaning_vi }, opts)
    const en = sense.example_en?.trim()
    return {
      meanings,
      example: en ? { en, vi: opts.showVi && sense.example_vi?.trim() ? sense.example_vi.trim() : null } : null,
      note: card.note,
    }
  }
  const own = card.meaning?.trim()
  const ex = (card.example ?? card.context_sentence)?.trim()
  return { meanings: own ? [{ text: own }] : [], example: ex ? { en: ex, vi: null } : null, note: card.note }
}

/** Parses "YYYY-MM-DD" as a local calendar date (new Date("2026-12-10") would be UTC midnight). */
export function localDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1)
}

/* ---------- VT-3 games ---------- */

export type GameFailure =
  | { kind: 'not_enough_words'; minimum: number | null; available: number | null }
  | { kind: 'daily_limit'; limit: number | null }
  | { kind: 'hearts_exhausted' }
  | { kind: 'expired' }
  | { kind: 'other' }

const num = (v: unknown): number | null => (typeof v === 'number' ? v : null)

/** Classifies a refused start/answer/finish by the documented `reason` (not by the message). */
export function gameFailure(error: unknown): GameFailure {
  if (isApiError(error)) {
    const data = (error.data ?? {}) as { minimum?: unknown; available?: unknown; quota?: { games_per_day?: unknown } }
    if (error.status === 403 && error.reason === 'hearts_exhausted') return { kind: 'hearts_exhausted' }
    if (error.status === 422 && error.reason === 'not_enough_words') return { kind: 'not_enough_words', minimum: num(data.minimum), available: num(data.available) }
    if (error.status === 403 && error.reason === 'daily_limit') return { kind: 'daily_limit', limit: num(data.quota?.games_per_day) }
    if (error.status === 409 && error.reason === 'session_expired') return { kind: 'expired' }
  }
  return { kind: 'other' }
}

/** Round counts offered per game: boards for Word Match (max 10), rounds otherwise (max 20); the first is the server default. */
export const GAME_ROUND_CHOICES = { rounds: [10, 5, 15, 20], boards: [5, 3, 7, 10] } as const

/** Quests that are complete now but were not in the earlier snapshot of the same day. */
export function newlyCompleted(before: Achievements, after: Achievements): VocabQuest[] {
  if (before.quests.date !== after.quests.date) return []
  const was = new Set(before.quests.items.filter((q) => q.completed).map((q) => q.key))
  return after.quests.items.filter((q) => q.completed && !was.has(q.key))
}

/** Known quest and badge keys (the server sends keys only; an unknown key gets a generic label). */
export const QUEST_KEYS = ['review_10', 'play_game', 'spelling_session'] as const
export const BADGE_KEYS = ['first_review', 'words_50', 'reviews_500', 'goal_7_days', 'first_game', 'games_10', 'first_lab', 'lab_100_correct'] as const
export type QuestKey = (typeof QUEST_KEYS)[number]
export type BadgeKey = (typeof BADGE_KEYS)[number]
export const asQuestKey = (key: string): QuestKey | null => QUEST_KEYS.find((k) => k === key) ?? null
export const asBadgeKey = (key: string): BadgeKey | null => BADGE_KEYS.find((k) => k === key) ?? null

/** Whole-number percent of progress toward a target, capped at 100. */
export const progressPct = (progress: number, target: number) => (target > 0 ? Math.min(100, Math.round((progress / target) * 100)) : 0)

/** Largest phrase that can be saved from selected exam text (a word or a short collocation). */
export const SAVE_MAX_WORDS = 5
export const SAVE_MAX_CHARS = 120
export const CONTEXT_MAX_CHARS = 300

/** A selection as a saveable term: collapsed spaces, 1..5 words, up to 120 characters; otherwise null. */
export function selectedTerm(raw: string): string | null {
  const term = raw.replace(/\s+/g, ' ').trim()
  if (term === '' || term.length > SAVE_MAX_CHARS) return null
  return term.split(' ').length <= SAVE_MAX_WORDS ? term : null
}

/** The sentence of `text` that holds `term` (max 300 characters), or null when it cannot be found. */
export function contextSentence(text: string, term: string): string | null {
  const flat = text.replace(/\s+/g, ' ')
  const lower = term.toLowerCase()
  const sentence = flat.split(/(?<=[.!?])\s+/).find((s) => s.toLowerCase().includes(lower))
  if (!sentence) return null
  return sentence.length > CONTEXT_MAX_CHARS ? sentence.slice(0, CONTEXT_MAX_CHARS) : sentence
}
