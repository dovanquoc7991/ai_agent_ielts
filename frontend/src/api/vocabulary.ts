import { api, type QueryParams } from './client'
import type { HeartsBalance } from './plan'
import type { Paginated } from './types'

/** Vocabulary Track VT-1 (DRAFT): learner word bank, my words, decks, settings and the admin back office. */

const V = '/api/v1/vocabulary'
const A = '/api/v1/admin/vocabulary'
const seg = (v: string | number) => encodeURIComponent(String(v))

export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'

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

/* ---------- My words ---------- */

export type UserWordState = 'NEW' | 'LEARNING' | 'REVIEWING' | 'MASTERED'
export type UserWordSource = 'MANUAL' | 'BANK' | 'READING' | 'LISTENING' | 'MISTAKE'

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
  /** Words that need review now (their due day has come). */
  due?: number
  /** Words last answered wrong. */
  missed?: number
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
  /** Only the words that need review, most overdue first. */
  due?: boolean
  /** `true`: only words last answered wrong. `false`: every other word. */
  missed?: boolean
  /** `recent` (default): newest saved first. `alpha`: by term A-Z. */
  sort?: 'recent' | 'alpha'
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
export const deleteMyWord = (id: string) => api.delete<void>(`${V}/my-words/${seg(id)}`)

/* ---------- Decks ---------- */

export interface VocabDeck {
  id: string
  title: string
  description: string | null
  kind: 'SYSTEM' | 'PERSONAL'
  topic: string | null
  level: CefrLevel | null
  /** System decks only (else null): the Vietnamese topic name when the deck is named after its topic, and its roadmap level. */
  title_vi?: string | null
  ielts_level?: IeltsLevel | null
  /** System decks only, when the server loaded them: the pack and type (slugs) the station belongs to. */
  pack?: string
  group?: string
  word_count: number
  /** Authenticated image route (load with `crossOrigin="use-credentials"`); null shows the default art. */
  cover_url: string | null
  /** Only present when the list was requested with `word`: the deck already contains that word. */
  has_word?: boolean
  created_at: string
}

export interface DeckEntry {
  position: number
  word: WordItem | null
  user_word: UserWord | null
}

export interface VocabDeckDetail extends VocabDeck {
  words: DeckEntry[]
  /** System decks only: the practice sessions and quizzes in order, and the learner's progress. */
  steps?: DeckStep[]
  progress?: StageProgress
}

/* ---------- IELTS roadmap: a system deck is a stage, learned in sessions and quizzes ---------- */

export type DeckStepKind = 'SESSION' | 'QUIZ'

export interface DeckStep {
  kind: DeckStepKind
  number: number
  /** 1-based places in the deck's word list. */
  from: number
  to: number
  /** Words asked: all of a session, at most 20 random ones in a quiz. */
  questions: number
  completed: boolean
  unlocked: boolean
  best_correct: number | null
  best_total: number | null
}

export interface StepTotals {
  steps_done: number
  steps_total: number
  /** Rounded down: 100 only when everything is finished. */
  percent: number
}

export interface StageProgress extends StepTotals {
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED'
}

export type IeltsLevel = 'BASIC' | 'FUNDAMENTAL' | 'ADVANCED'
export const IELTS_LEVELS: readonly IeltsLevel[] = ['BASIC', 'FUNDAMENTAL', 'ADVANCED']

export type RoadmapStage = VocabDeck & StageProgress & { title_vi: string | null }

export interface RoadmapLevel extends StepTotals {
  level: IeltsLevel
  stages: RoadmapStage[]
}

export interface VocabRoadmap extends StepTotals {
  /** The level practised last, else the first one with stages. */
  current_level: IeltsLevel
  levels: RoadmapLevel[]
}

/* ---------- Types > packs > journey (stations) ---------- */

export interface VocabGroup {
  slug: string
  name: string
  name_vi: string | null
  lead: string | null
  lead_vi: string | null
  /** Picture key: `ielts`, `toeic`, `talk`, `generic`; others fall back to the generic picture. */
  art: string | null
  packs_count: number
  /** Distinct topics of the visible stations over all counted packs (a topic in three packs counts once): the hub tile shows this. */
  topics_count: number
  coming_soon: boolean
  progress: StepTotals
}

export interface VocabPack {
  slug: string
  name: string
  name_vi: string | null
  description: string | null
  description_vi: string | null
  difficulty: number
  range_label: string | null
  target_words: number | null
  art: string | null
  stations_count: number
  words_count: number
  progress: StepTotals
  is_new: boolean
  learners_started: number
}

export interface VocabPacks {
  group: Pick<VocabGroup, 'slug' | 'name' | 'name_vi'>
  /** Slug of the pack practised last. */
  current_pack: string | null
  packs: VocabPack[]
}

export interface VocabJourney {
  group: Pick<VocabGroup, 'slug' | 'name' | 'name_vi'>
  pack: VocabPack
  /** Every pack of the type, for the strip. */
  packs: { slug: string; name: string; name_vi: string | null; range_label: string | null; percent: number }[]
  stations: RoadmapStage[]
  current_station: string | null
}

export interface VocabDeckParams extends QueryParams {
  page?: number
  per_page?: number
  /** `all`: system decks and the learner's own; `mine`: personal decks only. */
  scope?: 'all' | 'mine'
  sort?: 'newest' | 'alpha' | 'words'
  /** Title search. */
  q?: string
  /** Bank word or user word public id: every item then carries `has_word`. */
  word?: string
}

/** Optional deck image: PNG/JPEG up to 2 MB. `remove_cover` clears the current one. */
export interface DeckCoverInput {
  cover?: File | null
  remove_cover?: boolean
}

/** JSON unless a cover is sent or removed; multipart booleans are `1`/`0` (Laravel `boolean` rule). */
function deckPayload<T extends object>(body: T & DeckCoverInput, method?: 'PATCH'): { json: Omit<T, keyof DeckCoverInput> | null; form: FormData | null } {
  const { cover, remove_cover, ...rest } = body
  if (!cover && !remove_cover) return { json: rest as Omit<T, keyof DeckCoverInput>, form: null }
  const form = new FormData()
  for (const [key, value] of Object.entries(rest)) {
    if (value !== undefined) form.append(key, value === null ? '' : String(value))
  }
  if (cover) form.append('cover', cover)
  if (remove_cover) form.append('remove_cover', '1')
  if (method) form.append('_method', method)
  return { json: null, form }
}

export const listVocabDecks = (params: VocabDeckParams = {}, signal?: AbortSignal) =>
  api.get<Paginated<VocabDeck>>(`${V}/decks`, { query: { per_page: 50, ...params }, signal })
export const getVocabDeck = (id: string, signal?: AbortSignal) =>
  api.get<{ data: VocabDeckDetail }>(`${V}/decks/${seg(id)}`, { signal }).then((r) => r.data)
export const getVocabRoadmap = (signal?: AbortSignal) => api.get<{ data: VocabRoadmap }>(`${V}/roadmap`, { signal }).then((r) => r.data)
export const getVocabGroups = (signal?: AbortSignal) => api.get<{ data: VocabGroup[] }>(`${V}/groups`, { signal }).then((r) => r.data)
export const getVocabPacks = (type: string, signal?: AbortSignal) => api.get<{ data: VocabPacks }>(`${V}/groups/${seg(type)}/packs`, { signal }).then((r) => r.data)
export const getVocabJourney = (type: string, pack: string, signal?: AbortSignal) =>
  api.get<{ data: VocabJourney }>(`${V}/groups/${seg(type)}/packs/${seg(pack)}/journey`, { signal }).then((r) => r.data)
/** Marks a session or quiz as finished; repeating it keeps the best score. */
export const completeDeckStep = (deckId: string, body: { kind: DeckStepKind; number: number; correct: number; total: number }) =>
  api.post<{ data: { steps: DeckStep[]; progress: StageProgress } }>(`${V}/decks/${seg(deckId)}/steps`, body).then((r) => r.data)
export const createVocabDeck = (body: { title: string; description?: string } & DeckCoverInput) => {
  const { json, form } = deckPayload(body)
  return api.post<{ data: VocabDeck }>(`${V}/decks`, form ?? json).then((r) => r.data)
}
export const updateVocabDeck = (id: string, body: { title?: string; description?: string } & DeckCoverInput) => {
  const { json, form } = deckPayload(body, 'PATCH')
  return (form ? api.post<{ data: VocabDeck }>(`${V}/decks/${seg(id)}`, form) : api.patch<{ data: VocabDeck }>(`${V}/decks/${seg(id)}`, json)).then((r) => r.data)
}
export const cloneVocabDeck = (id: string, title?: string) =>
  api.post<{ data: VocabDeck }>(`${V}/decks/${seg(id)}/clone`, title ? { title } : {}).then((r) => r.data)
export const deleteVocabDeck = (id: string) => api.delete<void>(`${V}/decks/${seg(id)}`)
export const addDeckWord = (deckId: string, ref: string) => api.put<void>(`${V}/decks/${seg(deckId)}/words/${seg(ref)}`)
/** A wrong deck-practice answer: spends one shared daily heart (403 `hearts_exhausted` when none are left). */
export const postDeckPracticeMiss = (deckId: string) =>
  api.post<{ data: { hearts: HeartsBalance } }>(`${V}/decks/${seg(deckId)}/practice-misses`).then((r) => r.data.hearts)
/** The same for practice of the learner's own words, which has no deck. */
export const postWordsPracticeMiss = () => api.post<{ data: { hearts: HeartsBalance } }>(`${V}/practice-misses`).then((r) => r.data.hearts)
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

/* ---------- Admin: the words of the fixed IELTS topics, in the format of the vocabulary JSON ---------- */

export const ADMIN_LEVELS = ['Basic', 'Fundamental', 'Advanced'] as const
export type AdminLevelName = (typeof ADMIN_LEVELS)[number]

export interface AdminWordFields {
  word: string
  part_of_speech: string
  ipa_uk: string | null
  vietnamese_meaning: string
  english_definition: string
  examples: string[]
}
export interface AdminWord extends AdminWordFields {
  id: string
}
export type AdminWordBody = AdminWordFields & { level: AdminLevelName }

export interface AdminTopicSummary {
  id: string
  name: string
  name_vi: string
  words_count: number
  levels: { name: AdminLevelName; band_range: string; words_count: number }[]
}
export interface AdminTopic {
  id: string
  name: string
  name_vi: string
  /** Changes with the content; a save with an old one is refused (409 `stale`). */
  revision: string
  levels: { name: AdminLevelName; band_range: string; words: AdminWord[] }[]
}
export interface AdminTopicReport {
  added: string[]
  updated: string[]
  deleted: string[]
  unchanged: number
  /** The stored topic, after a save. */
  topic?: AdminTopic
}

export const listAdminVocabTopics = (signal?: AbortSignal) => api.get<{ data: AdminTopicSummary[] }>(`${A}/topics`, { signal }).then((r) => r.data)
export const getAdminVocabTopic = (id: string, signal?: AbortSignal) => api.get<{ data: AdminTopic }>(`${A}/topics/${seg(id)}`, { signal }).then((r) => r.data)
/** Makes the given levels hold exactly the given words; `dry_run` only reports the changes. `levels` is what the admin typed. */
export const replaceAdminVocabTopic = (id: string, body: { id?: unknown; revision: string; levels: unknown; dry_run: boolean }) =>
  api.put<{ data: AdminTopicReport }>(`${A}/topics/${seg(id)}`, body).then((r) => r.data)
export const createAdminVocabWord = (topic: string, body: AdminWordBody) => api.post<{ data: AdminWord }>(`${A}/topics/${seg(topic)}/words`, body).then((r) => r.data)
/** `level` is only for IELTS topic words; a word of a pack station has none. */
export const updateAdminVocabWord = (id: string, body: AdminWordFields & { level?: AdminLevelName }) => api.put<{ data: AdminWord }>(`${A}/words/${seg(id)}`, body).then((r) => r.data)
export const deleteAdminVocabWord = (id: string) => api.delete<void>(`${A}/words/${seg(id)}`)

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

/** One own word at the end of a practice round: answered right the first time (`correct`) or missed. */
export interface PracticeResult {
  client_event_id: string
  /** The learner's own word; a deck word not saved yet sends `word_id` instead. */
  user_word_id?: string
  word_id?: string
  correct: boolean
}
/** Saves a round's outcome: a missed word needs review today, a right answer for a word that needs review makes it learned. */
export const postPracticeResults = (results: PracticeResult[]) =>
  api.post<{ data: { due: number } }>(`${V}/practice-results`, { results })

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
export type GameSourceKind = 'DECK' | 'TOPIC' | 'MY_WORDS'
/** The practice area also plays the learner's own words that need review. */
export type PracticeSourceKind = GameSourceKind | 'REVIEW'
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
  /** A heart-restore game (random game type over the learner's mistakes). */
  purpose?: 'HEART_RESTORE' | 'NORMAL'
  need_correct?: number | null
  restore?: boolean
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
  avg_response_ms?: number | null
  best_streak?: number
  xp_awarded: number
  xp: Xp
  missed: { position: number; term: string }[]
  /** Heart-restore games only: the outcome (such games give no XP). */
  restore?: { passed: boolean; hearts_awarded: 0 | 1; need_correct: number; hearts: HeartsBalance }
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
  source_kind: PracticeSourceKind
  source_ref?: string
  difficulty?: GameDifficulty
  round_count?: number
}

export const startGame = (body: StartGameBody) => api.post<{ data: GameSession }>(`${V}/games`, body).then((r) => r.data)
/** Starts (or returns the open) heart-restore game: 403 `not_applicable`, 422 `not_needed` / `no_mistakes` / `restore_cap_reached`. */
export const startHeartRestore = () => api.post<{ data: GameSession }>(`${V}/games`, { restore: true }).then((r) => r.data)
export const getGame = (id: string, signal?: AbortSignal) => api.get<{ data: GameSession }>(`${V}/games/${seg(id)}`, { signal }).then((r) => r.data)
/** Per-game numbers of the learner's finished games (practice list and overview). */
export interface GameStats {
  game: GameType
  sessions: number
  best_score_pct: number | null
  avg_score_pct_30d: number | null
  last_score_pct: number | null
  last_played_at: string | null
}
export const getGameStats = (signal?: AbortSignal) => api.get<{ data: GameStats[] }>(`${V}/games/stats`, { signal }).then((r) => r.data)
/** `skipped: true` gives up the round: it counts as wrong and its answer is shown (no `response`). */
export const answerGameRound = (id: string, body: { position: number; response?: GameAnswerResponse; skipped?: boolean; response_ms?: number }) =>
  api.post<{ data: RoundResult }>(`${V}/games/${seg(id)}/answer`, body).then((r) => r.data)
export const finishGame = (id: string) => api.post<{ data: GameSummary }>(`${V}/games/${seg(id)}/finish`).then((r) => r.data)
export const listGames = (params: { page?: number; per_page?: number }, signal?: AbortSignal) =>
  api.get<Paginated<GameListItem>>(`${V}/games`, { query: params, signal })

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
  /** The transcript was opened before answering; the answer response time in ms. */
  assisted?: boolean
  response_ms?: number | null
}

export interface SpellSummary extends Omit<SpellSession, 'items'> {
  answered: number
  /** Practice stats (absent from an older backend). */
  assisted_count?: number
  duration_ms?: number
  avg_response_ms?: number | null
  best_streak?: number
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
export const answerSpelling = (id: string, body: { position: number; answer: string; plays: number; response_ms: number; assisted?: boolean; retry?: boolean }) =>
  api.post<{ data: SpellResult }>(`${S}/sessions/${seg(id)}/answer`, body).then((r) => r.data)
export const finishSpelling = (id: string) => api.post<{ data: SpellSummary }>(`${S}/sessions/${seg(id)}/finish`).then((r) => r.data)
export const listSpelling = (params: { page?: number; per_page?: number }, signal?: AbortSignal) =>
  api.get<Paginated<SpellListItem>>(`${S}/sessions`, { query: params, signal })
export const getSpellWeakSpots = (signal?: AbortSignal) =>
  api.get<{ data: SpellWeakSpots }>(`${S}/weak-spots`, { signal }).then((r) => r.data)

/** One game of the practice list: the learner's level and scores (null until it has been played). */
export interface SpellGameStats {
  category: SpellSessionCategory
  level: number | null
  sessions: number
  best_score_pct: number | null
  avg_score_pct_30d: number | null
  last_score_pct: number | null
  last_played_at: string | null
}
export const getSpellStats = (signal?: AbortSignal) => api.get<{ data: SpellGameStats[] }>(`${S}/stats`, { signal }).then((r) => r.data)

/** A spelling item the learner missed and has not yet typed right again. */
export interface SpellMistake {
  id: number
  category: SpellCategory
  level: number
  expected: string
  miss_count: number
  last_missed_at: string
}
export interface SpellMistakes {
  data: SpellMistake[]
  count: number
}
export const getSpellMistakes = (signal?: AbortSignal) => api.get<SpellMistakes>(`${S}/mistakes`, { signal })
/** Starts a session over the learner's own mistakes (its category is WEAK_SPOTS). */
export const startSpellMistakes = (body: { accent: VocabAccent; item_count?: number }) =>
  api.post<{ data: SpellSession }>(`${S}/mistakes/sessions`, body).then((r) => r.data)

/** VT-5: advice after a Listening attempt with wrong form-completion items (SPL-41). */
export interface SpellRecommendations {
  attempt_id: string
  form_completion: { total: number; wrong: number } | null
  recommendations: { category: SpellCategory; level: number; missed: number; reason: 'prompt' | 'answer_shape' }[]
}
export const getSpellRecommendations = (attempt: string, signal?: AbortSignal) =>
  api.get<{ data: SpellRecommendations }>(`${S}/recommendations`, { query: { attempt }, signal }).then((r) => r.data)

/** A topic created by an admin: same item as the list. */
export interface AdminTopicBody {
  slug: string
  name: string
  name_vi: string
}
export interface AiDraftMeta {
  requested: number
  dropped: { invalid: number; duplicate: number }
  provider: string
  model: string
}
export type AiTopicDraft = AdminTopicBody
export interface AiWordDraft extends AdminWordFields {
  /** Null for drafts of a non-IELTS pack. */
  level: AdminLevelName | null
  /** The word already exists: where. Never sent back on save. */
  duplicate_of: { id: string; word: string; part_of_speech: string; topic: string } | null
}
export interface AiTopicDraftBody {
  theme: string
  count: number
  language?: string
}
export interface AiWordDraftBody {
  /** One of `topic_slug` (IELTS topic) or `station` (station id, pack words) is sent. */
  topic_slug?: string
  station?: string
  count: number
  level?: AdminLevelName
  notes?: string
}
export interface BulkWordsResult {
  created: { index: number; id: string; word: string }[]
  skipped: { index: number; word: string; reason: string; message: string }[]
}

export const createAdminVocabTopic = (body: AdminTopicBody) => api.post<{ data: AdminTopicSummary }>(`${A}/topics`, body).then((r) => r.data)
/** Drafts are not saved; the admin reviews them first. */
export const draftAdminVocabTopics = (body: AiTopicDraftBody) =>
  api.post<{ data: AiDraftMeta & { drafts: AiTopicDraft[] } }>(`${A}/ai/topics/draft`, body).then((r) => r.data)
export const draftAdminVocabWords = (body: AiWordDraftBody) =>
  api.post<{ data: AiDraftMeta & { drafts: AiWordDraft[] } }>(`${A}/ai/words/draft`, body).then((r) => r.data)
export const bulkCreateAdminVocabWords = (topic: string, words: AdminWordBody[]) =>
  api.post<{ data: BulkWordsResult }>(`${A}/topics/${seg(topic)}/words/bulk`, { words }).then((r) => r.data)

/* ---------- Admin: types, packs and stations (DRAFT, API_CONTRACT "Admin: vocabulary types, packs and stations") ---------- */

export const VOCAB_ART_KEYS = ['ielts', 'toeic', 'talk', 'generic'] as const
export type VocabArtKey = (typeof VOCAB_ART_KEYS)[number]
export type AdminPackStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'

export interface AdminVocabType {
  /** The slug. */
  id: string
  name_en: string
  name_vi: string
  lead_en: string | null
  lead_vi: string | null
  art: VocabArtKey
  visible: boolean
  position: number
  packs_count: number
  words_count: number
}
export interface AdminVocabTypeBody {
  slug?: string
  name_en?: string
  name_vi?: string
  lead_en?: string | null
  lead_vi?: string | null
  art?: VocabArtKey
  visible?: boolean
  position?: number
}
export interface AdminPack {
  id: string
  type: string
  slug: string
  name_en: string
  name_vi: string
  description_en: string | null
  description_vi: string | null
  difficulty: number
  range_label: string | null
  target_words: number | null
  art: VocabArtKey | null
  status: AdminPackStatus
  position: number
  stations_count: number
  words_count: number
  learners_started: number
}
export interface AdminPackBody {
  slug?: string
  name_en?: string
  name_vi?: string
  difficulty?: number
  range_label?: string | null
  target_words?: number | null
  description_en?: string | null
  description_vi?: string | null
  art?: VocabArtKey | null
  status?: 'DRAFT' | 'PUBLISHED'
}
export interface AdminAlsoIn {
  id: string
  name: string
  type: string
}
export interface AdminPackWord extends AdminWord {
  position: number
  also_in: AdminAlsoIn[]
}
export interface AdminStation {
  id: string
  pack: string
  topic: { id: string; name: string; name_vi: string }
  title: string | null
  title_vi: string | null
  renamed: boolean
  position: number
  status: string
  words_count: number
  learners_started: number
}
export interface AdminPackDetail extends AdminPack {
  revision: string
  checks: { min_station_words: number; can_publish: boolean; stations_under_min: number; empty_stations: number; below_target: boolean }
  stations: (AdminStation & { words: AdminPackWord[] })[]
}
export interface AdminBankWord extends AdminWord {
  also_in: AdminAlsoIn[]
  /** The station of the `pack` filter that holds the word. */
  station: { id: string; title: string } | null
}
export interface StationWordsReport {
  created: { id: string; word: string }[]
  attached: { id: string; word: string }[]
  skipped: { id: string; word: string; reason: string; message: string }[]
}
export type DistributeMode = 'rebalance' | 'append'
export interface DistributeBody {
  mode?: DistributeMode
  stations?: string[]
  word_ids?: string[]
  words_per_station?: number
  dry_run?: boolean
  confirm?: boolean
}
export interface DistributeReport {
  mode: DistributeMode
  dry_run: boolean
  applied: boolean
  learners_started: number
  confirm_required: boolean
  words_total: number
  stations: { id: string; title: string; before: number; after: number; change: number }[]
  moved_count: number
  moved: { id: string; word: string; from_station: string | null; to_station: string }[]
}
export interface AdminTopicOption {
  id: string
  name: string
  name_vi: string
  packs_count: number
  in_pack: boolean
  removed_from_pack: boolean
}

const unwrap = <T>(r: { data: T }) => r.data
export const listAdminVocabTypes = (signal?: AbortSignal) => api.get<{ data: AdminVocabType[] }>(`${A}/groups`, { signal }).then(unwrap)
export const createAdminVocabType = (body: AdminVocabTypeBody) => api.post<{ data: AdminVocabType }>(`${A}/groups`, body).then(unwrap)
export const updateAdminVocabType = (slug: string, body: AdminVocabTypeBody) => api.patch<{ data: AdminVocabType }>(`${A}/groups/${seg(slug)}`, body).then(unwrap)
export const listAdminVocabPacks = (slug: string, status?: AdminPackStatus, signal?: AbortSignal) =>
  api.get<{ data: AdminPack[] }>(`${A}/groups/${seg(slug)}/packs`, { query: { status }, signal }).then(unwrap)
export const createAdminVocabPack = (slug: string, body: AdminPackBody) => api.post<{ data: AdminPack }>(`${A}/groups/${seg(slug)}/packs`, body).then(unwrap)
export const orderAdminVocabPacks = (slug: string, ids: string[]) => api.put<{ data: AdminPack[] }>(`${A}/groups/${seg(slug)}/packs/order`, { ids }).then(unwrap)
export const getAdminVocabPack = (id: string, signal?: AbortSignal) => api.get<{ data: AdminPackDetail }>(`${A}/packs/${seg(id)}`, { signal }).then(unwrap)
export const updateAdminVocabPack = (id: string, body: AdminPackBody) => api.patch<{ data: AdminPackDetail }>(`${A}/packs/${seg(id)}`, body).then(unwrap)
export const archiveAdminVocabPack = (id: string) => api.delete<void>(`${A}/packs/${seg(id)}`)
/** `topic` is an existing topic slug, or a new topic that is created and placed. */
export const addAdminVocabStation = (packId: string, topic: string | { slug: string; name: string; name_vi: string }) =>
  api.post<{ data: AdminStation }>(`${A}/packs/${seg(packId)}/stations`, { topic }).then(unwrap)
export const orderAdminVocabStations = (packId: string, ids: string[]) => api.put<{ data: AdminPackDetail }>(`${A}/packs/${seg(packId)}/stations/order`, { ids }).then(unwrap)
export const updateAdminVocabStation = (id: string, body: { title?: string | null; title_vi?: string | null; position?: number }) =>
  api.patch<{ data: AdminStation }>(`${A}/stations/${seg(id)}`, body).then(unwrap)
export const removeAdminVocabStation = (id: string, confirm = false) => api.delete<void>(`${A}/stations/${seg(id)}`, { query: { confirm } })
export const addAdminStationWords = (id: string, body: { word_id?: string; word_ids?: string[] } | (AdminWordFields & { level?: AdminLevelName })) =>
  api.post<{ data: StationWordsReport }>(`${A}/stations/${seg(id)}/words`, body).then(unwrap)
export const bulkAddAdminStationWords = (id: string, body: { word_ids?: string[]; words?: (AdminWordFields & { level?: AdminLevelName | null })[] }) =>
  api.post<{ data: StationWordsReport }>(`${A}/stations/${seg(id)}/words/bulk`, body).then(unwrap)
export const orderAdminStationWords = (id: string, ids: string[]) => api.put<void>(`${A}/stations/${seg(id)}/words/order`, { ids })
export const removeAdminStationWord = (id: string, wordId: string) => api.delete<void>(`${A}/stations/${seg(id)}/words/${seg(wordId)}`)
export const moveAdminStationWord = (id: string, wordId: string, toStation: string) =>
  api.post<void>(`${A}/stations/${seg(id)}/words/${seg(wordId)}/move`, { to_station: toStation })
export interface AdminBankQuery {
  q?: string
  type?: string
  pack?: string
  not_in_pack?: boolean
  page?: number
  per_page?: number
}
export const listAdminBankWords = (query: AdminBankQuery, signal?: AbortSignal) =>
  api.get<{ data: AdminBankWord[]; meta: { current_page: number; per_page: number; total: number; last_page: number } }>(`${A}/words`, { query: { ...query }, signal })
export const listAdminTopicOptions = (pack: string, signal?: AbortSignal) =>
  api.get<{ data: AdminTopicOption[] }>(`${A}/topics`, { query: { scope: 'all', pack }, signal }).then(unwrap)
export const distributeAdminVocabPack = (id: string, body: DistributeBody) =>
  api.post<{ data: DistributeReport }>(`${A}/packs/${seg(id)}/distribute`, body).then(unwrap)

/* ---------- Admin: the pools behind the Spelling lab (names, streets, towns, postcode/phone formats, e-mail hosts) ---------- */

export const SPELL_POOL_KINDS = ['NAME', 'STREET', 'TOWN', 'POSTCODE_PATTERN', 'PHONE_FORMAT', 'EMAIL_DOMAIN'] as const
export type SpellPoolKind = (typeof SPELL_POOL_KINDS)[number]
export const SPELL_POOL_ACCENTS = ['en-GB', 'en-AU', 'en-US'] as const
export type SpellPoolAccent = (typeof SPELL_POOL_ACCENTS)[number]

export interface AdminSpellPoolEntry {
  id: string
  category: SpellPoolKind
  value: string
  /** Accents the item suits; a NAME also carries exactly one of `first` / `surname`. */
  locale_tags: string[]
  difficulty: number
  spoken_hint: string | null
  enabled: boolean
  source: string
  licence: string
  created_at: string | null
  updated_at: string | null
}

export interface AdminSpellPoolBody {
  category?: SpellPoolKind
  value?: string
  locale_tags?: string[]
  difficulty?: number
  spoken_hint?: string | null
  enabled?: boolean
  source?: string
  licence?: string
}

export const listAdminSpellPool = (params: QueryParams, signal?: AbortSignal) =>
  api.get<Paginated<AdminSpellPoolEntry>>(`${A}/spell-pool`, { query: params, signal })
export const createAdminSpellPoolEntry = (body: AdminSpellPoolBody) => api.post<{ data: AdminSpellPoolEntry }>(`${A}/spell-pool`, body).then((r) => r.data)
/** Partial update: `{ enabled }` alone enables or disables an entry. */
export const updateAdminSpellPoolEntry = (id: string, body: AdminSpellPoolBody) =>
  api.put<{ data: AdminSpellPoolEntry }>(`${A}/spell-pool/${seg(id)}`, body).then((r) => r.data)
