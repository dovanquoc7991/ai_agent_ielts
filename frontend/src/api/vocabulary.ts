import { api, type QueryParams } from './client'
import type { Paginated } from './types'

/** Vocabulary Track VT-1 (DRAFT): learner word bank, my words, decks, settings and the admin back office. */

const V = '/api/v1/vocabulary'
const A = '/api/v1/admin/vocabulary'
const seg = (v: string | number) => encodeURIComponent(String(v))

export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'
export const CEFR_LEVELS: readonly CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

export interface VocabTopic {
  slug: string
  name_en: string
  name_vi: string
  words_count: number
}

export interface WordTopicRef {
  slug: string
  name_en: string
  name_vi?: string
}

export interface WordItem {
  id: string
  headword: string
  pos: string | null
  ipa_uk: string | null
  ipa_us: string | null
  cefr: CefrLevel | null
  band_min: number | null
  band_max: number | null
  meaning_vi: string | null
  definition_en: string | null
  topics: WordTopicRef[]
  saved: boolean
  user_word_id: string | null
}

export interface WordSense {
  position: number
  definition_en: string
  meaning_vi: string
  example_en: string | null
  example_vi: string | null
  collocations: string[]
  synonyms: string[]
  antonyms: string[]
}

export interface WordDetail extends WordItem {
  frequency_rank: number | null
  word_family: string[]
  usage_note_en: string | null
  usage_note_vi: string | null
  senses: WordSense[]
}

export interface VocabWordParams extends QueryParams {
  q?: string
  topic?: string
  cefr?: string
  pos?: string
  page?: number
  per_page?: number
}

export const listVocabTopics = (signal?: AbortSignal) =>
  api.get<{ data: VocabTopic[] }>(`${V}/topics`, { signal }).then((r) => r.data)
export const listVocabWords = (params: VocabWordParams, signal?: AbortSignal) =>
  api.get<Paginated<WordItem>>(`${V}/words`, { query: params, signal })
export const getVocabWord = (id: string, signal?: AbortSignal) =>
  api.get<{ data: WordDetail }>(`${V}/words/${seg(id)}`, { signal }).then((r) => r.data)

/* ---------- My words ---------- */

export type UserWordState = 'NEW' | 'LEARNING' | 'REVIEWING' | 'MASTERED'
export const USER_WORD_STATES: readonly UserWordState[] = ['NEW', 'LEARNING', 'REVIEWING', 'MASTERED']
export type UserWordSource = 'MANUAL' | 'BANK' | 'READING' | 'LISTENING' | 'MISTAKE'
export const USER_WORD_SOURCES: readonly UserWordSource[] = ['MANUAL', 'BANK', 'READING', 'LISTENING', 'MISTAKE']

export interface UserWord {
  id: string
  kind: 'bank' | 'custom'
  term: string
  pos: string | null
  meaning: string
  example: string | null
  note: string | null
  source: UserWordSource
  state: UserWordState
  due_on: string | null
  leech: boolean
  suspended: boolean
  word_available: boolean
  word: WordItem | null
  created_at: string
  updated_at: string
}

export interface MyWordCounts {
  NEW: number
  LEARNING: number
  REVIEWING: number
  MASTERED: number
  total: number
  leech: number
  suspended: number
}

export interface MyWordsPage extends Paginated<UserWord> {
  counts: MyWordCounts
}

export interface MyWordParams extends QueryParams {
  state?: string
  source?: string
  q?: string
  deck?: string
  page?: number
  per_page?: number
}

export type SaveWordBody = { word_id: string; note?: string }
/** VT-5 (VOC-25): where a word was found; `source` and `source_ref` go together. */
export interface WordSourceRef {
  attempt_id: string
  question_number?: number
  context_sentence?: string
}
export interface CustomWordBody {
  term: string
  meaning: string
  pos?: string
  example?: string
  note?: string
  source?: 'READING' | 'LISTENING'
  source_ref?: WordSourceRef
}

export const listMyWords = (params: MyWordParams, signal?: AbortSignal) =>
  api.get<MyWordsPage>(`${V}/my-words`, { query: params, signal })
export const saveMyWord = (body: SaveWordBody | CustomWordBody) =>
  api.post<{ data: UserWord; restored: boolean }>(`${V}/my-words`, body)
/** On edit a cleared optional field is sent as null. */
export type CustomWordPatch = Partial<Pick<CustomWordBody, 'term' | 'meaning'>> & { pos?: string | null; example?: string | null; note?: string | null }
export const updateMyWord = (id: string, body: CustomWordPatch) =>
  api.patch<{ data: UserWord }>(`${V}/my-words/${seg(id)}`, body).then((r) => r.data)
export const deleteMyWord = (id: string) => api.delete<void>(`${V}/my-words/${seg(id)}`)
/** VT-2: suspend / unsuspend, or un-flag a difficult word (`leech: false` only; the scheduler sets it). */
export const patchMyWordFlags = (id: string, body: { suspended?: boolean; leech?: false }) =>
  api.patch<{ data: UserWord }>(`${V}/my-words/${seg(id)}`, body).then((r) => r.data)

/* ---------- Decks ---------- */

export interface VocabDeck {
  id: string
  title: string
  description: string | null
  kind: 'SYSTEM' | 'PERSONAL'
  topic: string | null
  level: CefrLevel | null
  word_count: number
  created_at: string
}

export interface DeckEntry {
  position: number
  word: WordItem | null
  user_word: UserWord | null
}

export interface VocabDeckDetail extends VocabDeck {
  words: DeckEntry[]
}

export interface VocabDeckParams extends QueryParams {
  page?: number
  per_page?: number
  sort?: 'newest'
}

export const listVocabDecks = (params: VocabDeckParams = {}, signal?: AbortSignal) =>
  api.get<Paginated<VocabDeck>>(`${V}/decks`, { query: { per_page: 50, ...params }, signal })
export const getVocabDeck = (id: string, signal?: AbortSignal) =>
  api.get<{ data: VocabDeckDetail }>(`${V}/decks/${seg(id)}`, { signal }).then((r) => r.data)
export const createVocabDeck = (body: { title: string; description?: string }) =>
  api.post<{ data: VocabDeck }>(`${V}/decks`, body).then((r) => r.data)
export const updateVocabDeck = (id: string, body: { title?: string; description?: string }) =>
  api.patch<{ data: VocabDeck }>(`${V}/decks/${seg(id)}`, body).then((r) => r.data)
export const deleteVocabDeck = (id: string) => api.delete<void>(`${V}/decks/${seg(id)}`)
export const addDeckWord = (deckId: string, ref: string) => api.put<void>(`${V}/decks/${seg(deckId)}/words/${seg(ref)}`)
export const removeDeckWord = (deckId: string, ref: string) => api.delete<void>(`${V}/decks/${seg(deckId)}/words/${seg(ref)}`)

/* ---------- Settings ---------- */

export type VocabAccent = 'en-GB' | 'en-AU' | 'en-US'
export const VOCAB_ACCENTS: readonly VocabAccent[] = ['en-GB', 'en-AU', 'en-US']
export const DAILY_NEW_CARD_CHOICES = [5, 10, 15, 20] as const

export interface VocabSettings {
  daily_new_cards: number
  accent: VocabAccent
  show_vi: boolean
  sound: boolean
  speech_rate: number
}

export const DEFAULT_VOCAB_SETTINGS: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: true, speech_rate: 1 }

export const getVocabSettings = (signal?: AbortSignal) =>
  api.get<{ data: VocabSettings }>(`${V}/settings`, { signal }).then((r) => r.data)
export const updateVocabSettings = (body: Partial<VocabSettings>) =>
  api.put<{ data: VocabSettings }>(`${V}/settings`, body).then((r) => r.data)

/* ---------- Admin: words ---------- */

export type WordStatus = 'DRAFT' | 'IN_REVIEW' | 'PUBLISHED' | 'ARCHIVED'
export const WORD_STATUSES: readonly WordStatus[] = ['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED']

export interface AdminWord {
  id: string
  headword: string
  pos: string
  ipa_uk: string | null
  ipa_us: string | null
  cefr: CefrLevel | null
  band_min: number | null
  band_max: number | null
  frequency_rank: number | null
  word_family: string[]
  usage_note_en: string | null
  usage_note_vi: string | null
  status: WordStatus
  source: string
  licence: string
  reviewed_at: string | null
  topics: { slug: string; name_en: string }[]
  senses?: WordSense[]
  created_at: string
  updated_at: string
}

export interface AdminSenseBody {
  definition_en: string
  meaning_vi: string
  example_en?: string | null
  example_vi?: string | null
  collocations: string[]
  synonyms: string[]
  antonyms: string[]
}

export interface AdminWordBody {
  headword: string
  pos: string
  source: string
  licence: string
  ipa_uk?: string | null
  ipa_us?: string | null
  cefr?: CefrLevel | null
  band_min?: number | null
  band_max?: number | null
  usage_note_en?: string | null
  usage_note_vi?: string | null
  topics: string[]
  senses: AdminSenseBody[]
}

export const listAdminVocabWords = (params: QueryParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminWord>>(`${A}/words`, { query: params, signal })
export const getAdminVocabWord = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminWord }>(`${A}/words/${seg(id)}`, { signal }).then((r) => r.data)
export const createAdminVocabWord = (body: AdminWordBody) =>
  api.post<{ data: AdminWord }>(`${A}/words`, body).then((r) => r.data)
export const updateAdminVocabWord = (id: string, body: Partial<AdminWordBody>) =>
  api.patch<{ data: AdminWord }>(`${A}/words/${seg(id)}`, body).then((r) => r.data)
export const setAdminVocabWordStatus = (id: string, status: WordStatus) =>
  api.post<{ data: AdminWord }>(`${A}/words/${seg(id)}/status`, { status }).then((r) => r.data)

/* ---------- Admin: topics ---------- */

export interface AdminVocabTopic {
  id: number
  slug: string
  name_en: string
  name_vi: string
  position: number
  words_count: number
}
export type AdminVocabTopicBody = Pick<AdminVocabTopic, 'slug' | 'name_en' | 'name_vi' | 'position'>

export const listAdminVocabTopics = (signal?: AbortSignal) =>
  api.get<{ data: AdminVocabTopic[] }>(`${A}/topics`, { signal }).then((r) => r.data)
export const createAdminVocabTopic = (body: AdminVocabTopicBody) => api.post<{ data: AdminVocabTopic }>(`${A}/topics`, body)
export const updateAdminVocabTopic = (id: number, body: Partial<AdminVocabTopicBody>) =>
  api.patch<{ data: AdminVocabTopic }>(`${A}/topics/${seg(id)}`, body)
export const deleteAdminVocabTopic = (id: number) => api.delete<void>(`${A}/topics/${seg(id)}`)

/* ---------- Admin: system decks ---------- */

export type DeckStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
export const DECK_STATUSES: readonly DeckStatus[] = ['DRAFT', 'PUBLISHED', 'ARCHIVED']

export interface AdminDeck {
  id: string
  title: string
  description: string | null
  topic: string | null
  level: CefrLevel | null
  position: number
  status: DeckStatus
  words_count: number
  words?: { position: number; word_id: string; headword: string; pos: string; status: WordStatus }[]
}
export interface AdminDeckBody {
  title: string
  description?: string | null
  topic?: string | null
  level?: CefrLevel | null
}

export const listAdminVocabDecks = (params: QueryParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminDeck>>(`${A}/decks`, { query: params, signal })
export const getAdminVocabDeck = (id: string, signal?: AbortSignal) =>
  api.get<{ data: AdminDeck }>(`${A}/decks/${seg(id)}`, { signal }).then((r) => r.data)
export const createAdminVocabDeck = (body: AdminDeckBody) => api.post<{ data: AdminDeck }>(`${A}/decks`, body).then((r) => r.data)
export const updateAdminVocabDeck = (id: string, body: Partial<AdminDeckBody>) =>
  api.patch<{ data: AdminDeck }>(`${A}/decks/${seg(id)}`, body).then((r) => r.data)
export const deleteAdminVocabDeck = (id: string) => api.delete<void>(`${A}/decks/${seg(id)}`)
export const setAdminVocabDeckStatus = (id: string, status: DeckStatus) =>
  api.post<{ data: AdminDeck }>(`${A}/decks/${seg(id)}/status`, { status }).then((r) => r.data)
export const addAdminDeckWord = (deckId: string, wordId: string) => api.put<void>(`${A}/decks/${seg(deckId)}/words/${seg(wordId)}`)
export const removeAdminDeckWord = (deckId: string, wordId: string) => api.delete<void>(`${A}/decks/${seg(deckId)}/words/${seg(wordId)}`)

/* ---------- Admin: CSV import and export ---------- */

export const IMPORT_COLUMNS = [
  'headword', 'pos', 'ipa_uk', 'ipa_us', 'cefr', 'band_min', 'band_max', 'topics', 'definition_en', 'meaning_vi',
  'example_en', 'example_vi', 'collocations', 'synonyms', 'antonyms', 'usage_note_en', 'usage_note_vi', 'source', 'licence',
] as const
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024

export type ImportRowStatus = 'ok' | 'error' | 'skipped' | 'duplicate'
export interface ImportRow {
  line: number
  headword: string
  pos: string
  status: ImportRowStatus
  errors: string[]
}
export interface ImportReport {
  dry_run: boolean
  rows_total: number
  rows_with_errors: number
  words_total: number
  words_valid: number
  words_created: number
  words_published: number
  words_duplicate: number
  words_skipped: number
  rows: ImportRow[]
}

/** dry_run is sent as the strings "1" / "0" in the multipart body. */
export const importAdminVocabCsv = (file: File, dryRun: boolean) => {
  const form = new FormData()
  form.append('file', file)
  form.append('dry_run', dryRun ? '1' : '0')
  return api.post<{ data: ImportReport }>(`${A}/imports`, form).then((r) => r.data)
}

/** The export is a streamed CSV download: a plain link (same-origin cookies), not a fetch. */
export const ADMIN_VOCAB_EXPORT_PATH = `${A}/export`

/* ---------- Review (VT-2, DRAFT) ---------- */

export type ReviewRating = 'AGAIN' | 'HARD' | 'GOOD' | 'EASY'
export const REVIEW_RATINGS: readonly ReviewRating[] = ['AGAIN', 'HARD', 'GOOD', 'EASY']

export interface ReviewSense {
  definition_en: string
  meaning_vi: string
  example_en: string | null
  example_vi: string | null
}

export interface ReviewCard {
  user_word_id: string
  kind: 'bank' | 'custom'
  term: string
  pos: string | null
  is_new: boolean
  state: UserWordState
  box: number
  due_on: string | null
  leech: boolean
  ipa: string | null
  meaning: string | null
  example: string | null
  note: string | null
  context_sentence: string | null
  word_available: boolean
  senses: ReviewSense[]
}

export interface ReviewCounts {
  due: number
  new_available: number
  new_today: number
  reviewed_today: number
  goal: number
}

export interface ReviewQueue {
  data: ReviewCard[]
  meta: { counts: ReviewCounts; has_more: boolean; next_offset: number | null; accent: VocabAccent; show_vi: boolean }
}

export const getReviewQueue = (params: { limit?: number; offset?: number }, signal?: AbortSignal) =>
  api.get<ReviewQueue>(`${V}/review/queue`, { query: params, signal })

export interface ReviewEvent {
  client_event_id: string
  user_word_id: string
  rating: ReviewRating
  client_reviewed_at?: string | null
  latency_ms?: number | null
}

export type ReviewEventResult =
  | { client_event_id: string; user_word_id: string; ok: true; box: number; due_on: string; state: UserWordState; leech: boolean; duplicate: boolean }
  | { client_event_id: string; user_word_id: string; ok: false; error: { reason: 'unknown_word' | 'event_failed' | string; message?: string } }

export const REVIEW_BATCH_MAX = 100

export const postReviews = (events: ReviewEvent[], signal?: AbortSignal) =>
  api.post<{ data: ReviewEventResult[]; meta: { counts: ReviewCounts } }>(`${V}/reviews`, { events }, { signal })

export interface VocabProgress {
  timezone: string
  today: string
  words: MyWordCounts
  /** VT-5 analytics (additive; missing from an older backend). */
  retention?: { days: number; min_box: number; reviews: number; rate: number | null }
  words_learned_7d?: number
  lab_accuracy_30d?: { category: SpellCategory; answered: number; correct: number; accuracy: number }[]
  due_today: number
  goal: { daily_new_cards: number; new_today: number; reviewed_today: number; met_today: boolean }
  streak: Streak
  xp: Xp & { today: number }
  last_14_days: { date: string; reviews: number; accuracy: number | null }[]
  accuracy_14d: number | null
  forecast_7d: { date: string; due: number }[]
}

export const getVocabProgress = (signal?: AbortSignal) =>
  api.get<{ data: VocabProgress }>(`${V}/progress`, { signal }).then((r) => r.data)


/* ---------- VT-3 (DRAFT): games, XP, shared streak ---------- */

export type GameType = 'MULTIPLE_CHOICE' | 'MATCH_PAIRS' | 'TYPE_WORD' | 'CLOZE'
export const GAME_TYPES: readonly GameType[] = ['MULTIPLE_CHOICE', 'MATCH_PAIRS', 'TYPE_WORD', 'CLOZE']
export type GameSourceKind = 'DECK' | 'TOPIC' | 'MY_WORDS'
export type GameDifficulty = 'EASY' | 'NORMAL' | 'HARD'
export const GAME_DIFFICULTIES: readonly GameDifficulty[] = ['EASY', 'NORMAL', 'HARD']
export type GameStatus = 'ACTIVE' | 'FINISHED' | 'ABANDONED'

export interface Xp {
  xp_total: number
  level: number
  /** XP missing for the next level; null at the top level. */
  xp_to_next: number | null
}

/** The one streak of the platform (shared by /progress/summary, /vocabulary/progress and /vocabulary/gamification). */
export interface Streak {
  current: number
  longest: number
  freezes_available: number
}

export type GameAnswerResponse = number | string | number[]

/** Result of one answered round (answer response and `result` of a resumed round). */
export interface RoundResult {
  position: number
  correct: boolean
  correct_answer: { index: number; text: string } | { text: string } | { pairs: number[] }
  explanation: string | null
  pairs_correct: number | null
  duplicate: boolean
}

interface RoundBase {
  position: number
  answered: boolean
  result?: RoundResult
}
export interface ChoiceRound extends RoundBase {
  kind: 'CHOICE'
  direction: 'WORD_TO_MEANING' | 'MEANING_TO_WORD' | 'CLOZE'
  prompt: string
  pos: string | null
  options: string[]
}
export interface TypeRound extends RoundBase {
  kind: 'TYPE'
  prompt: string
  pos: string | null
  hint: { first_letter: string; length: number } | null
}
export interface MatchRound extends RoundBase {
  kind: 'MATCH'
  left: string[]
  right: string[]
}
export type GameRound = ChoiceRound | TypeRound | MatchRound

export interface GameSession {
  id: string
  game: GameType
  difficulty: GameDifficulty
  source_kind: GameSourceKind
  source_ref: string | null
  status: GameStatus
  round_count: number
  started_at: string
  expires_at: string
  finished_at: string | null
  rounds: GameRound[]
}

export interface GameSummary {
  id: string
  game: GameType
  difficulty: GameDifficulty
  source_kind: GameSourceKind
  source_ref: string | null
  status: GameStatus
  round_count: number
  started_at: string
  expires_at: string
  finished_at: string | null
  answered: number
  correct_count: number
  accuracy: number
  score: number
  duration_ms: number
  xp_awarded: number
  xp: Xp
  missed: { position: number; term: string }[]
}

export interface GameListItem {
  id: string
  game: GameType
  difficulty: GameDifficulty
  source_kind: GameSourceKind
  source_ref: string | null
  status: GameStatus
  round_count: number
  correct_count: number | null
  accuracy: number | null
  score: number | null
  duration_ms: number | null
  xp_awarded: number
  started_at: string
  finished_at: string | null
}

export interface StartGameBody {
  game: GameType
  source_kind: GameSourceKind
  source_ref?: string
  difficulty?: GameDifficulty
  round_count?: number
}

export const startGame = (body: StartGameBody) => api.post<{ data: GameSession }>(`${V}/games`, body).then((r) => r.data)
export const getGame = (id: string, signal?: AbortSignal) => api.get<{ data: GameSession }>(`${V}/games/${seg(id)}`, { signal }).then((r) => r.data)
export const answerGameRound = (id: string, body: { position: number; response: GameAnswerResponse; response_ms?: number }) =>
  api.post<{ data: RoundResult }>(`${V}/games/${seg(id)}/answer`, body).then((r) => r.data)
export const finishGame = (id: string) => api.post<{ data: GameSummary }>(`${V}/games/${seg(id)}/finish`).then((r) => r.data)
export const listGames = (params: { page?: number; per_page?: number }, signal?: AbortSignal) =>
  api.get<Paginated<GameListItem>>(`${V}/games`, { query: params, signal })

export interface Gamification extends Xp {
  today: {
    date: string
    xp: number
    reviews: number
    game_rounds: number
    goal_met: boolean
    caps: { review: { earned: number; cap: number }; game: { earned: number; cap: number } }
  }
  streak: Streak
  games: { plan: string; games_per_day: number | null; used_today: number; remaining: number | null; resets_at: string }
  /** VT-4 lab quota; absent from a backend without the Spelling lab. */
  lab?: SpellQuota
}

export const getGamification = (signal?: AbortSignal) => api.get<{ data: Gamification }>(`${V}/gamification`, { signal }).then((r) => r.data)

/* ---------- VT-4 (DRAFT): Listening Spelling and Numbers Lab ---------- */

export type SpellCategory = 'ALPHABET' | 'NAME' | 'PHONE' | 'ADDRESS' | 'DATE_TIME' | 'EMAIL_WEB'
export const SPELL_CATEGORIES: readonly SpellCategory[] = ['ALPHABET', 'NAME', 'PHONE', 'ADDRESS', 'DATE_TIME', 'EMAIL_WEB']
/** VT-5: the adaptive session mixes categories; its items still carry their own `SpellCategory`. */
export type SpellSessionCategory = SpellCategory | 'WEAK_SPOTS'
export type SpellInputHint = 'letters' | 'digits' | 'text' | 'alphanumeric'
export type SpellStatus = 'ACTIVE' | 'SUBMITTED' | 'EXPIRED'
export const SPELL_LEVELS = [1, 2, 3, 4, 5] as const
export const SPELL_ITEM_COUNTS = [5, 10, 15] as const

export interface SpellQuota {
  plan: string
  lab_sessions_per_day: number | null
  used_today: number
  remaining: number | null
  resets_at: string
}

/** One thing to say, then wait `pause_ms` (the client scales the pause for slow playback). */
export interface SpellUtterance {
  text: string
  pause_ms: number
}

export interface SpellDiffOp {
  op: 'match' | 'sub' | 'ins' | 'del'
  expected: string | null
  actual: string | null
  pos: number
}
export interface SpellErrorTag {
  tag: string
  expected?: string
  actual?: string
  letter?: string
  at?: number
  chars?: string
}

/** Result of one answered item (answer response and `result` of a resumed item). */
export interface SpellResult {
  position: number
  recorded: boolean
  correct: boolean
  expected: string
  diff: SpellDiffOp[]
  error_tags: SpellErrorTag[]
  explanation: string | null
  duplicate: boolean
}

export interface SpellItem {
  position: number
  category: SpellCategory
  label: string
  input_hint: SpellInputHint
  max_plays: number | null
  /** Typed script (architecture 3.4); the web client speaks `utterances` and ignores it. */
  script: { v: number; locale: string; tokens: unknown[] }
  utterances: SpellUtterance[]
  answered: boolean
  result?: SpellResult
}

export interface SpellSession {
  id: string
  mode: 'TRAINING' | 'SIMULATION'
  category: SpellSessionCategory
  level: number
  accent: VocabAccent
  status: SpellStatus
  item_count: number
  correct_count: number | null
  score_pct: number | null
  audio: { kind: string }
  /** VT-5, WEAK_SPOTS sessions only: how many items are built around a confusion pair. */
  adaptive?: { weak_items: number }
  started_at: string
  expires_at: string
  submitted_at: string | null
  items: SpellItem[]
}

export interface SpellConfusion {
  kind: 'LETTER' | 'DIGIT' | 'STRUCTURE'
  expected: string
  actual: string | null
  count: number
}

export interface SpellItemSummary {
  position: number
  answered: boolean
  correct: boolean
  expected: string
  given: string | null
  diff: SpellDiffOp[]
  error_tags: SpellErrorTag[]
  explanation: string | null
}

export interface SpellSummary extends Omit<SpellSession, 'items'> {
  answered: number
  per_category: { category: SpellCategory; total: number; correct: number; pct: number }[]
  confusions: SpellConfusion[]
  xp_awarded: number
  xp: Xp
  results: SpellItemSummary[]
}

export type SpellListItem = Omit<SpellSession, 'items' | 'audio' | 'expires_at'>

export interface SpellWeakSpots {
  pairs: (SpellConfusion & { last_at: string })[]
  levels: { category: SpellCategory; level: number; recent_pct: number | null }[]
  /** VT-5: what to practise next; posted as it is. Absent from an older backend. */
  suggested?: { category: SpellSessionCategory; level: number; accent: VocabAccent; item_count: number; adaptive: boolean }
}

export interface StartSpellBody {
  category: SpellSessionCategory
  level: number
  accent: VocabAccent
  item_count?: number
}

const S = `${V}/spelling`
export const startSpelling = (body: StartSpellBody) => api.post<{ data: SpellSession }>(`${S}/sessions`, body).then((r) => r.data)
export const getSpelling = (id: string, signal?: AbortSignal) =>
  api.get<{ data: SpellSession }>(`${S}/sessions/${seg(id)}`, { signal }).then((r) => r.data)
export const answerSpelling = (id: string, body: { position: number; answer: string; plays: number; response_ms: number }) =>
  api.post<{ data: SpellResult }>(`${S}/sessions/${seg(id)}/answer`, body).then((r) => r.data)
export const finishSpelling = (id: string) => api.post<{ data: SpellSummary }>(`${S}/sessions/${seg(id)}/finish`).then((r) => r.data)
export const listSpelling = (params: { page?: number; per_page?: number }, signal?: AbortSignal) =>
  api.get<Paginated<SpellListItem>>(`${S}/sessions`, { query: params, signal })
export const getSpellWeakSpots = (signal?: AbortSignal) =>
  api.get<{ data: SpellWeakSpots }>(`${S}/weak-spots`, { signal }).then((r) => r.data)

/** VT-5: advice after a Listening attempt with wrong form-completion items (SPL-41). */
export interface SpellRecommendations {
  attempt_id: string
  form_completion: { total: number; wrong: number } | null
  recommendations: { category: SpellCategory; level: number; missed: number; reason: 'prompt' | 'answer_shape' }[]
}
export const getSpellRecommendations = (attempt: string, signal?: AbortSignal) =>
  api.get<{ data: SpellRecommendations }>(`${S}/recommendations`, { query: { attempt }, signal }).then((r) => r.data)

/* ---------- VT-5 (DRAFT): badges and daily quests ---------- */

export interface VocabBadge {
  key: string
  target: number
  progress: number
  earned: boolean
  awarded_at: string | null
}
export interface VocabQuest {
  key: string
  event: string
  target: number
  progress: number
  completed: boolean
  completed_at: string | null
  xp: number
}
export interface Achievements {
  badges: VocabBadge[]
  quests: { date: string; items: VocabQuest[] }
}
export const getAchievements = (signal?: AbortSignal) =>
  api.get<{ data: Achievements }>(`${V}/achievements`, { signal }).then((r) => r.data)
