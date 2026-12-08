# Vocabulary Architecture

Status: DRAFT (proposal; nothing here is approved or implemented. Every "Recommendation" and "Assumption" awaits a human decision.)

Scope: technical design for Vocabulary Learning (VOC), Vocabulary Practice Games (GAM) and the Listening Spelling and Numbers Lab (SPL), i.e. the Vocabulary Track VT-1..VT-5. Product requirements and IDs come from `docs/features/vocabulary-learning.md` (DRAFT, written in parallel; this document uses its IDs and does not redefine product behaviour). Gamification mechanics: `docs/features/gamification.md` (PROPOSED). Context: the PO (2026-12-08) paused Sprints 10 and 11 and asked for this track first; `PHASE_2_REQUIREMENTS.md` still lists vocabulary as out of scope (conflict reported, not edited).

Baseline reused (inspected 2026-12-08): React 19 + TS + Vite, TanStack Query, in-house i18n (ADR-010); Laravel 13, Sanctum SPA, `/api/v1`, thin controller -> FormRequest -> `app/Services/<Domain>` -> Resource; MySQL 8.4 (ADR-007); `PlanService::tierFor()` and `config('exam.quota_timezone')` (Asia/Ho_Chi_Minh); `MediaAssetService` (private disk); `AnswerNormalizer`; scheduler (`routes/console.php`); `QueueConnection=database`, cron-only.

## 0. Summary of the proposal

| Topic | Recommendation (DRAFT) |
|---|---|
| Structure | One new backend domain folder per area: `app/Services/Vocabulary`, `app/Services/Games`, `app/Services/Spelling`, `app/Services/Gamification`. No new infrastructure, no new Composer/npm dependency (ADR-009). |
| SRS | Leitner boxes, 5 boxes (1,2,4,8,16 days), due stored as a learner-local DATE, pure PHP class, server authoritative (section 2). |
| Games | Server generates rounds and scores; the client has one pure reducer plus a renderer per round kind (section 6). |
| Lab | Seeded deterministic generators on the server; answer key never leaves the server; typed script tokens; audio behind a client `SpeechSource` (section 3, 4). |
| Audio | Phase A browser SpeechSynthesis (words, Lab fallback); Phase B pre-generated clip bank for Lab atoms and curated pools, produced by an admin tool through an external TTS (needs PO approval); spikes first. |
| Limits | `config/vocabulary.php` per `PlanTier` via `PlanService::tierFor()`; no change to ADR-018 (section 7). |
| Gamification | Append-only `xp_ledger` with unique dedupe key; `daily_activity` summary; streak computed on read (matches today's `ProgressService::streak`) (section 8). |
| Order | Keep VT-1..VT-5 from the product spec; because the PO prioritises the Lab, the Lab backend can start in parallel with VT-1 (it needs no word bank) (section 11). |

## 1. Domain model and MySQL schema

Conventions (SCHEMA.md section 1, `.claude/rules/database/mysql.md`): bigint `id` internally, ULID `public_id` for anything exposed; enums are PHP backed enums stored as `string`; UTC timestamps; forward-only migrations (empty `down()`); InnoDB, utf8mb4; JSON only for flexible, non-queried payloads. No money in this track.

### 1.1 Global vs per-user

```
GLOBAL (admin authored)                         PER USER (owner only)
vocab_words 1-n vocab_senses                    user_words (saved word + SRS state) -n-1 vocab_words (nullable)
vocab_words n-n vocab_topics                    user_decks 1-n user_deck_words
vocab_decks (system) 1-n vocab_deck_words       vocab_reviews (append-only)
spell_pool_entries (names, streets, ...)        game_sessions 1-n game_rounds
media_assets (existing; word audio, clips)      spell_sessions 1-n spell_items; spell_confusions (log)
                                                spell_confusion_stats; spell_levels
                                                xp_ledger (append-only); daily_activity; user_gamification
                                                user_badges; user_quests; user_learning_settings
```

Decision: system decks and learner decks share ONE table `vocab_decks` (`owner_user_id` null = system) and ONE pivot, rather than two parallel table families (engineering-principles section 3). A pivot row references either a bank word or a learner's `user_words` row (see 1.3).

### 1.2 Word bank (global)

| Table | Columns | Keys / indexes | Notes |
|---|---|---|---|
| `vocab_words` | id, public_id, `headword` string(120), `headword_key` string(120) (AnswerNormalizer-style key), `pos` string(24), `ipa_uk` string(80) null, `ipa_us` string(80) null, `cefr` string(2) null, `band_min`/`band_max` decimal(2,1) null, `frequency_rank` int null, `word_family` JSON null, `usage_note_en`/`usage_note_vi` string(300) null, `audio_uk_asset_id` FK media_assets null, `audio_us_asset_id` null, `status` (DRAFT, IN_REVIEW, PUBLISHED, ARCHIVED), `source` string(160), `licence` string(80), `reviewed_by` FK users null, `reviewed_at` null, `created_by` FK users (nullOnDelete), timestamps | unique(`headword_key`,`pos`); unique(public_id); index(`status`,`headword_key`) (browse, prefix search); index(`cefr`,`status`) | No soft delete: ARCHIVED is the removal state (VOC-32: learner progress survives; avoids a unique-key clash with soft-deleted rows). `source` + `licence` are NOT NULL (VOC-33). |
| `vocab_senses` | id, word_id (cascade), `position` smallint, `definition_en` text, `meaning_vi` text, `example_en` string(300) null, `example_vi` string(300) null, `collocations` JSON null, `synonyms` JSON null, `antonyms` JSON null | index(word_id, position) | Lists are JSON string arrays: displayed whole, never filtered by SQL in MVP. If "find by synonym" becomes a requirement, add a relational table (recorded as ASSUMPTION). |
| `vocab_topics` | id, `slug` unique, `name_en`, `name_vi`, `position` | unique(slug) | ~10-20 rows. |
| `vocab_word_topic` | word_id, topic_id | PK(topic_id, word_id), index(word_id) | Topic filter is a real query, hence a pivot. |
| `vocab_decks` | id, public_id, `owner_user_id` FK null (cascade; null = system), `title` string(120), `description` string(500) null, `topic_id` null, `level` string(2) null, `status` (DRAFT, PUBLISHED, ARCHIVED; user decks always PUBLISHED), `position` int, timestamps, deleted_at | unique(public_id); index(owner_user_id, status); index(status, topic_id) | Soft delete for user decks; system decks use ARCHIVED. |
| `vocab_deck_words` | id, deck_id (cascade), `word_id` FK null, `user_word_id` FK null (cascade), `position` int | unique(deck_id, word_id); unique(deck_id, user_word_id); index(word_id), index(user_word_id) | Exactly one of word_id / user_word_id is set (application rule). System decks use word_id only. |

Review workflow (VOC-31) is the `status` column plus `reviewed_by/at`; a distinct reviewer role is a PO decision (ADMIN is the only back-office role). Publish validation lives in a service (mandatory: headword, POS, at least one sense with `meaning_vi`, `definition_en`, an example, a topic, `source`, `licence`).

Volume (ASSUMPTION): 200 seed words at VT-1, a few thousand later. Trivial for MySQL.

### 1.3 User words and SRS state

One row per learner per saved word, holding both identity and scheduling state (a "card" is the word; one card direction in MVP). Separate state table is rejected: the due query would need a join for no gain; revisit only if several card types per word are added.

| Table | Columns | Keys / indexes |
|---|---|---|
| `user_words` | id, public_id, user_id (cascade), `word_id` FK vocab_words null (restrict; null = custom word), `term` string(120), `term_key` string(120), `pos` string(24) null, `meaning` text null, `example` string(300) null, `note` string(300) null (custom words only; bank words read `vocab_senses`), `source` string(24) (MANUAL, BANK, READING, LISTENING, MISTAKE), `source_ref` JSON null (`{attempt_public_id, question_number, context}`), `context_sentence` string(300) null, `state` string(12) (NEW, LEARNING, REVIEWING, MASTERED), `box` tinyint 0..5 default 0, `due_on` date null, `reps` int, `lapses` int, `consecutive_correct` smallint, `last_failed_on` date null, `last_reviewed_at` datetime null, `leech` bool default 0, `suspended` bool default 0, `times_correct` int, `times_wrong` int (game counters), timestamps, deleted_at | unique(public_id); **unique(user_id, term_key, pos)** (VOC-26 duplicates; a NULL `pos` is normalised to `''` so the key works); **index(user_id, suspended, due_on)** (due queue); index(user_id, state) (status filter and counts); index(user_id, leech); index(word_id) |

`state` is stored (not derived) so list filters and dashboard counts are index-friendly; the scheduler is the only writer. Soft delete: a learner removing a word soft-deletes it; saving it again restores the same row (service rule), which keeps history and honours the unique key. Account deletion hard-deletes everything by cascade.

Due-queue query (section 2.6): `WHERE user_id=? AND suspended=0 AND due_on <= :today ORDER BY due_on, box, id LIMIT :n` uses `(user_id, suspended, due_on)` as a range scan; a learner owns hundreds to low thousands of rows.

### 1.4 Review log (append-only)

| Table | Columns | Keys / indexes |
|---|---|---|
| `vocab_reviews` | id, user_id (cascade), user_word_id (cascade), `client_event_id` char(26) (ULID made by the client), `source` (SRS, GAME, LESSON_TEST), `rating` string(5) (AGAIN, HARD, GOOD, EASY; game events store GOOD/AGAIN from correct/wrong), `box_before`/`box_after` tinyint, `due_after` date null, `day_key` date (learner-local day of the effective time), `reviewed_at` datetime (effective, server validated), `client_reviewed_at` datetime null, `received_at` datetime, `latency_ms` int null, `applied` bool (false for GAME events that do not move the box) | **unique(user_id, client_event_id)** (idempotency); index(user_id, day_key) (daily caps, XP, activity); index(user_word_id, reviewed_at) (history, algorithm replay) |

Rows are never updated or deleted by the application (only by account deletion). The log stores the learner's rating and time, not only the next date, so the algorithm can be replaced and state re-derived (VOC-13 requirement). Volume (ASSUMPTION): 30 reviews per active learner-day; 1,000 active learners -> ~11M rows/year. Fine for InnoDB with these indexes; archive or purge old rows only after a retention decision (section 10).

### 1.5 Games

| Table | Columns | Keys / indexes |
|---|---|---|
| `game_sessions` | id, public_id, user_id (cascade), `game` string(24) (MULTIPLE_CHOICE, MATCH_PAIRS, TYPE_WORD, CLOZE), `difficulty` string(8), `source_kind` (DECK, TOPIC, MY_WORDS), `source_ref` string(40) null, `seed` bigint, `status` (ACTIVE, FINISHED, ABANDONED), `round_count` smallint, `correct_count` smallint null, `score` int null, `duration_ms` int null, `xp_awarded` int default 0, `started_at`, `finished_at` null, `expires_at` | unique(public_id); index(user_id, game, finished_at); index(status, expires_at) (cleanup) |
| `game_rounds` | id, session_id (cascade), `position` smallint, `user_word_id` FK null, `word_id` FK null, `payload` JSON (prompt, options, answer key: server side only), `response` JSON null, `is_correct` bool null, `response_ms` int null | unique(session_id, position); index(user_word_id) |

### 1.6 Spelling and Numbers Lab

| Table | Columns | Keys / indexes |
|---|---|---|
| `spell_pool_entries` (global, admin) | id, public_id, `category` string(16) (NAME, STREET, TOWN, POSTCODE_PATTERN, PHONE_FORMAT, EMAIL_DOMAIN, FILLER_PHRASE, ...), `value` string(120), `locale_tags` JSON (`["en-GB","en-AU"]`), `difficulty` tinyint, `spoken_hint` string(120) null (override of the spoken form), `clip_refs` JSON null (per accent: media_asset public ids, section 3.6), `enabled` bool, `source` string(160), `licence` string(80), timestamps | unique(category, value); index(category, enabled, difficulty) |
| `spell_sessions` | id, public_id, user_id (cascade), `mode` (TRAINING, SIMULATION), `category` string(16), `level` tinyint, `accent` string(8), `seed` bigint, `generator_version` smallint, `item_count` smallint, `status` (ACTIVE, SUBMITTED, EXPIRED), `correct_count` smallint null, `score_pct` tinyint null, `started_at`, `submitted_at` null, `expires_at` | unique(public_id); index(user_id, started_at); index(status, expires_at) |
| `spell_items` | id, session_id (cascade), `position` smallint, `category`, `script` JSON (spoken script, section 3.4), `answer_key` JSON (canonical + accepted variants + distractors; server only), `answer_given` string(300) null, `is_correct` bool null, `diff` JSON null (per-character ops), `error_tags` JSON null, `plays` tinyint, `response_ms` int null | unique(session_id, position) |
| `spell_confusions` (append-only log) | id, user_id (cascade), session_item_id null (nullOnDelete), `kind` (LETTER, DIGIT, STRUCTURE), `expected` string(8), `actual` string(8) null (null = missed), `category`, `occurred_at` | index(user_id, occurred_at) |
| `spell_confusion_stats` (derived summary) | user_id, `expected`, `actual`, `kind`, `count` int, `last_at` | PK(user_id, kind, expected, actual); index(user_id, count) |
| `spell_levels` | user_id, `category`, `level` tinyint, `recent_pct` tinyint, updated_at | PK(user_id, category) |

SPL-30 limits what is stored: the raw typed answer only lives on `spell_items`; the log keeps (expected, actual) pairs. The summary table is rebuildable from the log. Volume (ASSUMPTION): 10 items/session, ~10 sessions/learner-week -> small.

### 1.7 Gamification

| Table | Columns | Keys |
|---|---|---|
| `xp_ledger` (append-only) | id, user_id, `event_type` string(24) (REVIEW, GAME_ROUND, LAB_SESSION, ...), `source_ref` string(40), `delta` int (always > 0; the application never writes negatives, GAM acceptance), `dedupe_key` string(80), `day_key` date, created_at | **unique(user_id, dedupe_key)** (e.g. `game:{session public_id}`, `lab:{session}`, `review:{client_event_id}`); index(user_id, day_key) (daily caps) |
| `daily_activity` (summary) | user_id, `day_key` date, `reviews` smallint, `game_rounds` smallint, `lab_sessions` smallint, `xp` int, `goal_met` bool | PK(user_id, day_key) |
| `user_gamification` (summary) | user_id PK, `xp_total` bigint, `level` smallint, updated_at | PK(user_id) |
| `user_badges` | user_id, `badge_key` string(40), awarded_at | PK(user_id, badge_key) |
| `user_quests` | id, user_id, `quest_key`, `period_key` string(10) (`2026-12-08` or `2026-W50`), `progress` smallint, `target` smallint, `completed_at` null | unique(user_id, quest_key, period_key) |

Badge and quest definitions and XP values live in `config/vocabulary.php` (no definition tables; at most 8 each per GAM-24, which is [Later]). Streak and freezes are NOT stored (section 8.2). Settings: `user_learning_settings` (user_id PK, `daily_new_cards` tinyint default 10, `accent` string(8) default `en-GB`, `show_vi` bool, `sound` bool, `speech_rate` decimal(2,1)); created lazily.

## 2. Spaced-repetition scheduler

### 2.1 Algorithm comparison

| Criterion | Leitner boxes | SM-2 | FSRS |
|---|---|---|---|
| Explainability | Highest: "box 3 = 4 days" | Medium: ease factor is opaque to learners | Low: stability/difficulty model |
| Testability | Table-driven, exact | Float math; rounding rules to pin down | Needs 17+ trained weights, library or port |
| Dependencies | None | None | Port or package (ADR-009 approval) |
| Tunable | Interval array in config | Constants | Needs review history to fit |
| Efficiency | Lowest | Good | Best |

Recommendation (matches VOC-13 REC): **Leitner, 5 boxes**; the review log keeps ratings so SM-2 or FSRS can replace it later by replaying the log. This is the PO's open decision #2.

### 2.2 Exact transitions

Intervals (config `vocabulary.srs.intervals`): box 1 = 1 day, 2 = 2, 3 = 4, 4 = 8, 5 = 16. New card: `box = 0`, `state = NEW`. For a rating on box `b` (`b = 0` for NEW):

| Rating | New box | Other effects |
|---|---|---|
| AGAIN | 1 | `lapses++` unless a failure was already recorded on the same `day_key` (`last_failed_on`), `consecutive_correct = 0` |
| HARD | `max(b, 1)` | `consecutive_correct = 0` |
| GOOD | `min(b + 1, 5)` | `consecutive_correct++` |
| EASY | `min(b + 2, 5)` | `consecutive_correct++` |

`due_on = day_key + intervals[newBox]` (a date, no time of day). `reps++`, `last_reviewed_at` set. A NEW card rated HARD or GOOD both land in box 1 (documented consequence of the product's "Hard stays" rule). `state`: NEW (box 0, never reviewed), LEARNING (box 1-2), REVIEWING (box 3-5), MASTERED (box 5 and `consecutive_correct >= 2`, VOC doc 8.1 REC). Leech: `lapses >= 5` (config) sets `leech = true` once and never auto-suspends; cleared after 3 consecutive GOOD/EASY (config) per VOC-15. An AGAIN card is re-queued by the client a few cards later in the same session; server due date remains tomorrow, so no minute-level timers are needed.

Games and lesson tests (GAM principle, "mastery only by SRS/typed recall", PO decision): events with `source != SRS` are logged with `applied = false`, update `times_correct/times_wrong` only, and never change box or due date.

### 2.3 Timezone and day boundary

All "days" (due_on, `day_key`, caps, streak) use `config('vocabulary.timezone')`, default `config('exam.quota_timezone')` = Asia/Ho_Chi_Minh (ASSUMPTION aligned with ADR-018 and VOC-13 AC). No `users.timezone` column exists; adding one later changes only the helper that maps an instant to a local date. `due_on` is a DATE so "due today" is exact and DST-free.

### 2.4 Daily caps and queue

New cards per day = `user_learning_settings.daily_new_cards` (5/10/15/20, default 10, capped by plan). New cards introduced today = `vocab_reviews` rows of the day with `box_before = 0` and `source = SRS` (index user_id, day_key). Review batch default 30 with "continue" fetching the next batch; overdue backlog is served oldest-first. Order: due reviews first, then new cards (VOC-14); interleaving of topics is a stable shuffle by `id % k` within the same `due_on` (cheap, deterministic).

### 2.5 Idempotent review submission, retries, replay

`POST /vocabulary/reviews` accepts a batch of events (`client_event_id` ULID, `user_word_id`, `rating`, `client_reviewed_at`, `latency_ms`). In one transaction per event: insert into `vocab_reviews`; on duplicate `(user_id, client_event_id)` return the stored result without re-applying. Then `lockForUpdate` on the `user_words` row and apply the pure scheduler. Server-side validation of time: `effective = client_reviewed_at` if within `[now - 72h, now + 2 min]` and not earlier than the word's `last_reviewed_at`; otherwise `max(received_at, last_reviewed_at)`. The client never sends state; the server returns the new `box`, `due_on`, `leech` per event. Events are applied in submission order; the client replays queued events oldest first. Two devices racing on one word are resolved by the row lock plus the clamp above (last writer's rating wins, both events stay in the log).

### 2.6 Implementation shape

`App\Services\Vocabulary\SrsScheduler` is a pure class (input: current card snapshot + rating + local day; output: new snapshot), no DB, no clock (`CarbonImmutable` passed in). `ReviewService` owns the transaction, the idempotency check and the caps. `QueueBuilder` is a method of the same service, not a class. Tests: a table-driven PHPUnit dataset (box, rating, expected box, interval, flags), a property check (box in 1..5 after any review, lapses monotonic), the day-boundary cases (23:59 and 00:01 Vietnam time), the leech threshold and recovery, idempotent replay, and clamped client times. The client has NO scheduler copy in MVP: it shows the server's due queue and the server's response. If offline preview is ever required, mirror only the `due_on` display, never box logic ([Later]).

## 3. Audio strategy

### 3.1 Options

| Criterion | (a) Browser SpeechSynthesis | (b) Pre-generated files via external TTS | (c) Hybrid (clip bank + fallback) |
|---|---|---|---|
| Quality | Varies by OS/browser; some voices poor | Consistent, QA-able | Consistent atoms; rhythm between atoms is artificial |
| Accent (GB/AU/US) | Only what the device has installed; AU often missing; cannot be forced reliably | Chosen per voice | Chosen per voice, per atom |
| Cross-device consistency | Low (iOS, Android, Windows, macOS differ) | High | High |
| Letters, "double seven", pauses | Letter names and "zed" vary; no exact pause control (comma tricks) | Whole phrases fine; per-letter pauses only if each letter is a separate file or SSML breaks | Exact pauses (we sequence them) |
| Cost | Zero | Per-character TTS cost once, then storage | Small: finite atoms (see 3.3) |
| Privacy | No data leaves | Only admin-authored pool text sent; no learner data (matches VOC doc 8.2) | Same as (b) |
| Offline | Works offline after voices load | Needs download; cacheable | Cacheable (about 25 MB, ASSUMPTION) |
| iOS/Android/desktop | Supported by Safari/Chrome/Edge/Firefox; voice lists load async; iOS needs user tap; Android Chrome voices vary | Plain `<audio>`/Web Audio, same everywhere | Same; Web Audio needs a user gesture to start on iOS |
| Testability | Cannot be asserted deterministically; mock the interface | Files verified by hash/duration; manual listening QA | Sequencer logic is pure and unit-testable |

### 3.2 Recommendation (PO decision #3)

Phased, behind one client interface:

- **Phase A (VT-2..VT-4 start):** SpeechSynthesis for word pronunciation (thousands of words; per-word files can come later) and as the Lab fallback. Cost: nothing new. Needs the device-voice spike (3.8).
- **Phase B (VT-4, if spikes pass):** clip bank for the Lab (option c). The Lab's content is a curated, finite pool plus a closed vocabulary of atoms, so pre-generation covers all of it; per-item TTS is never needed. Letters, digits, connector words and fillers are separate clips, names/streets/towns whole-word clips, all per accent. Estimated 600-800 clips per accent (ASSUMPTION), around 15 KB each.
- **Phase C ([Later]):** admin-triggered generation for new pool entries, optionally a queued job (cron-driven `queue:work --stop-when-empty`, no ffmpeg needed because TTS returns the format we store). Word-pronunciation files for the bank follow the same mechanism.

External TTS (Gemini TTS or Cloud TTS) is an external service and its licence terms for stored output must be verified; calls use Laravel's HTTP client (no package), the API key is an environment variable read through config, only admin-authored text is sent. PO approval required (ADR-009 spirit; also open decision in the product spec).

### 3.3 Client abstraction

```
SpeechSource (interface, client)
  prepare(plan: SpeechPlan): Promise<void>      // preload voices/clips
  play(opts: {rate, onEnd}): void ; pause(); stop(); state(): idle|loading|playing|ended|error
  implementations: SynthSpeechSource (SpeechSynthesis), ClipSpeechSource (Web Audio, sequenced), FileSpeechSource (single URL)
```

A `SpeechPlan` is a list of `{kind: 'text', text, lang} | {kind: 'clip', clip: opaqueId} | {kind: 'pause', ms}` produced by the server. Selection: `ClipSpeechSource` when every referenced clip exists for the learner's accent, else `SynthSpeechSource`. Justification for the layer: two real implementations are needed in Phase A/B and the player UI must not know which one runs. Its state machine reuses the shape of `AudioState` in `exam-player/logic/audio.ts` (idle, loading, playing, paused, ended, error), so the existing `audioAction` helper pattern can be reused; the exam `AudioPlayer` itself is not reused (it streams one signed file with server-granted play-once rules).

### 3.4 Script format (server-built, typed tokens)

The server turns an item into a `script`, a versioned JSON token list, never free text, so the answer key is built from the same structure:

```
script = {v:1, locale:"en-GB", tokens:[ Token... ]}
Token = {t:"say",     phrase:"carrier.name_is"}              // curated carrier phrases (ids)
      | {t:"spell",   value:"THOMPSON", group:0, double:true} // letters, "double P" for ll/pp when double:true
      | {t:"word",    value:"Thompson"}                      // whole name/street/town
      | {t:"digits",  value:"07700900123", groups:[5,6], zero:"oh"|"zero", multiples:true}
      | {t:"number",  value:15, form:"cardinal"|"ordinal"}
      | {t:"date",    value:"2027-03-22", style:"uk"|"us"}   // [Later] SPL-05
      | {t:"symbol",  value:"@"|"."|"-"|"_"|"/"}             // [Later] SPL-06 (email, URL)
      | {t:"pause",   ms:600}
      | {t:"filler",  phrase:"filler.um"}
      | {t:"correct", wrong:"50", right:"15", lead:"correction.sorry"}  // expands to say+digits(wrong)+pause+lead+digits(right)
```

Expansion (server `SpokenForms`, per locale table in code, unit-tested): UK/AU digit groups read "oh" for 0 in phone numbers and use "double/triple" for runs; US reads "zero" and repeats digits ("seven seven"); `spell` reads letters, with "double" only for UK/AU; Z is "zed" (GB/AU) or "zee" (US); postcodes are read letter by letter in groups; ordinals/dates follow the locale ("the twenty-second of March" vs "March twenty-second"). The expansion yields the `SpeechPlan` of 3.3: for clip playback a list of opaque clip ids plus gaps, for synthesis a list of short text chunks with explicit pauses (one chunk per letter, so the engine cannot merge them).

Realism (SPL-14 L4): fillers and corrections are tokens. `{t:"correct"}` makes the key hold only the final value (`right`); the wrong value is stored under `answer_key.distractors` so feedback can say "you wrote the number that was corrected". Pace comes from `pause` tokens scaled by the level and the learner's speed setting (3.5).

Answer-key exposure: the script reaches the client only as the compiled plan (3.3). With clip playback the plan holds opaque clip ids and gaps, no text, so the key is not in the response. With SynthSpeechSource the plan necessarily contains the text to speak, so the key is readable in the network response. KNOWN LIMITATION of Phase A; accepted for TRAINING mode only (the product states anti-cheating is not a goal). SIMULATION mode requires clips (PO decision, section 12).

### 3.5 Speed control and replay limits

- Speed (training only, SPL-12): normal / slow / letter-by-letter. Implemented by scaling `pause` and group gaps (and `SpeechSynthesisUtterance.rate` for synth). Clip playback does not change `playbackRate` because buffer sources change pitch (spike item 3.8); a separately generated "slow" clip set is [Later].
- Replays: stored per mode in config (`TRAINING` unlimited; `SIMULATION` 1 play, 2 at levels 1-2, SPL-11). The client enforces and reports `plays` on submit; the server records it and rejects submit when `plays` is higher than allowed only as a soft flag (analytics), not as a security control. A hard server-side play-once grant like `AudioGrantService` is not proposed for MVP (anti-cheating not a goal); recorded as a decision for the PO.
- Playback needs a user tap on iOS: explicit Play button, no autoplay (SPL-53).

### 3.6 Clip storage

Clips are `media_assets` rows (kind AUDIO) on the private disk (`MediaAssetService`, disk from `config('exam.media_disk')`), referenced by `spell_pool_entries.clip_refs` and atom clips in a small config map (`config/spelling.php`: atom id -> accent -> asset public id, loaded by a seeder/admin tool). Clips are opaque by id; they are served by an authenticated learner endpoint `GET /api/v1/spelling/clips/{id}` with `Cache-Control: private, max-age=31536000, immutable` (clips are content-addressed and carry no key, unlike exam audio, which stays `no-store`). Silence trimming: no ffmpeg, so the admin generation tool trims leading/trailing silence in PHP on PCM/WAV before storing (spike item). Delivered file size and count are small enough for a shared host.

### 3.7 Words

Headword pronunciation: SynthSpeechSource using `ipa`/accent preference (Phase A). `vocab_words.audio_uk_asset_id/audio_us_asset_id` are nullable and used by `FileSpeechSource` when present; the same learner clip endpoint pattern serves them.

### 3.8 Spikes before committing (1 day each)

1. Voice survey: list `speechSynthesis.getVoices()` and play a script (letters, "double seven", "oh", "zed") on Windows Chrome/Edge, macOS Safari, iOS Safari, Android Chrome; record available en-GB/en-AU/en-US voices and pause behaviour. Go/no-go for Phase A as Lab fallback.
2. TTS clip quality: generate about 60 atoms per accent with the candidate service and listen; check "zed", digits, "double", names with unusual spelling, trailing silence, licence of output. Go/no-go for Phase B.
3. Sequencing: assemble 10 clips with Web Audio, measure gap accuracy and iOS start behaviour; confirm that speed via gaps feels acceptable.

## 4. Spelling and Numbers Lab generator

### 4.1 Generation

`App\Services\Spelling\ItemGenerator` is a pure, seeded generator: `generate(category, level, accent, seed, n) -> list<Item{script, answer_key}>`. Randomness comes from a tiny in-house PRNG (e.g. splitmix32) in `SeededRandom`, not `mt_rand`, so the same seed reproduces the same items across PHP versions (SPL acceptance: re-create an item for support). `generator_version` is stored with the session so changed pools or rules never silently alter old sessions (items are also persisted, so history never depends on re-generation). Pools: `spell_pool_entries` seeded from versioned CSV files and editable by admin, using the same import tool as the word bank (5.3). "Preview 20 items" (SPL-51) is `GET /admin/spelling/preview?category&level&seed`.

### 4.2 Difficulty ladder (aligned with SPL-14; parameters are config, values are ASSUMPTIONS)

| Level | Items | Pace | Parameters |
|---|---|---|---|
| L1 | Isolated names 4-6 letters, no doubles; single letters | letter by letter, long gaps | confusable letters excluded |
| L2 | Names 6-9 letters with doubles; phone numbers with groups 3-4-4 | normal speed | doubles: 1 per item |
| L3 | In a carrier sentence; confusable letters (B/D/P/T/V, M/N, G/J); postcode patterns | normal | at least 2 confusable letters |
| L4 | Fillers, self-corrections, triples, "oh"/"zero", AU 4-digit postcodes, UK postcodes | natural | `correct` tokens in 30% of items |

Phone numbers use fictional ranges only (e.g. UK drama ranges; AU/US fictional ranges) from `PHONE_FORMAT` entries; the exact ranges must be verified before launch (SPL-50). Real-test simulation (SPL-40) is a sequence of items of one session in SIMULATION mode with a continuous plan; reusing the Sprint 8 player is not proposed: a lightweight page with the same input rules is cheaper (product risk table agrees).

### 4.3 Answer key and validation

`answer_key = {canonical, variants[], distractors[], category, normaliser}` is stored on `spell_items` and NEVER returned before submit. Validation reuses `AnswerNormalizer::normalize()` as the first step (NFC, trim, collapse spaces, lowercase, strip edge punctuation) and adds a `SpellingAnswerChecker` with per-category rules, because the exam scoring behaviour of `AnswerNormalizer` ("no automatic number-word conversion") must not change:

| Category | Extra rules after `AnswerNormalizer` |
|---|---|
| NAME / STREET / TOWN | Remove all internal spaces; unify typographic hyphens/apostrophes; hyphen/space/apostrophe optional only if listed in `variants` (e.g. `McDonald`, `Mc Donald`) |
| Phone | Strip spaces, hyphens, brackets; spelled digits ("seven", "oh", "double seven") converted to digits; letter `o` in a digit field is wrong with hint "type the digit 0" (SPL-20; lenient flag per learner setting [REC]) |
| Postcode / ZIP | Remove spaces; case-insensitive |
| Email / URL ([Later]) | Case-insensitive; symbol words ("at", "dot") converted only if variants allow |
| Date ([Later]) | Variants generated by the generator (`22 March`, `March 22`, `22/03`) |

Score: all-or-nothing per item (1 point); session score = correct / total. Feedback: `diff` computed by an alignment (Levenshtein with backtrace) on canonical forms producing ops `{op: match|sub|ins|del, expected, actual, pos}`, plus tags (`DISTRACTOR_TAKEN`, `TRANSPOSED`, `SPACE_ONLY`). The diff is returned only after submit. Rendered with text markers and an aria text ("position 3: you typed E, expected I", SPL-20). Spelled-out digits are accepted as variants (ASSUMPTION per SPL-20, content-owner to confirm).

### 4.4 Confusions and adaptive selection

On submit, each `sub`/`del` op becomes a `spell_confusions` row and an upsert into `spell_confusion_stats` (in the same transaction; idempotent because the submit endpoint is). Next-session selection in `ItemGenerator` with `mode=adaptive` ([Later] VT-5): take the top 3 weak pairs of the learner, choose pool entries containing the expected characters (matched against `value` at generation time, no precomputed table: pool is ~1-2k rows), fill 50% weak and 50% mixed (SPL-31 REC). `spell_levels` moves up when the last 10 items on a category score >= 80% (config) and down below 50% (assumption). Phone/digit confusions (13/30, 15/50) are `kind=DIGIT` and are generated by a dedicated "teen vs ty" item template rather than from the pool.

## 5. API surface (`/api/v1`)

Conventions per `API_CONTRACT.md`: `{data}` / `{data, links, meta}` envelopes, `page`/`per_page` (default 15, max 50), error envelope and `ApiErrorResponder`, `Idempotency-Key` (8-100 chars) where a retry must not repeat a write, owner-scoped lookups return 404 for foreign ids, `auth:sanctum`, `account.active`, `onboarded` as for the account area. New named throttles (config, not hard-coded): `vocab-read` 120/min, `vocab-write` 60/min, `vocab-review` 120/min per user, `spell-submit` 30/min, `vocab-admin-import` 6/min.

### 5.1 Learner

| Method and path | Purpose | Notes |
|---|---|---|
| GET `/vocabulary/words` | Browse/search PUBLISHED bank (`q`, `topic`, `level`, `pos`, `page`) | no auth-only data; ordered by `headword_key` |
| GET `/vocabulary/words/{id}` | Entry detail with senses | PUBLISHED only |
| GET `/vocabulary/topics`, `/vocabulary/decks` (`?scope=system|mine`) | Taxonomy and decks | |
| POST/PATCH/DELETE `/vocabulary/decks`, `/vocabulary/decks/{id}/words` | Personal decks | owner only; system decks read-only; deck count limited by plan |
| GET `/vocabulary/my-words` | Saved words (`status`, `leech`, `deck`, `q`, `page`) | owner |
| POST `/vocabulary/my-words` | Save bank word (`word_id`) or custom word; optional `source`, `source_ref` | duplicate -> 409 `already_saved` with the existing public id (VOC-26); restores a soft-deleted row |
| PATCH/DELETE `/vocabulary/my-words/{id}` | Edit custom, suspend, un-leech, remove | |
| GET `/vocabulary/review/queue?limit=30&deck=` | Due cards then new cards within caps; `meta.counts {due_total, new_remaining, done_today}` | `no-store` |
| POST `/vocabulary/reviews` | Batch of up to 50 events (section 2.5) | idempotent per `client_event_id`; returns per-event result |
| GET `/vocabulary/summary` | Counts by state, due today, accuracy, 7-day activity | feeds dashboard (section 9) |
| POST `/games/sessions` | Create session: `game`, `difficulty`, `source`; server builds rounds | returns rounds (prompt, options; typed games also the answer key for MCQ feedback, see 6.3); quota check |
| POST `/games/sessions/{id}/finish` | Submit `responses[{position, answer, response_ms}]`; `Idempotency-Key` header | server scores, writes reviews (GAME), XP; replay returns the same result with `Idempotent-Replayed: true` |
| POST `/spelling/sessions` | Create: `mode`, `category`, `level` or `recommended`, `accent`, `n`; returns `speech plans` per item, no key | quota check |
| POST `/spelling/sessions/{id}/items/{pos}/check` | TRAINING only: check one item, return result and diff | SIMULATION has no per-item check |
| POST `/spelling/sessions/{id}/submit` | `answers[{position, answer, plays, response_ms}]`; `Idempotency-Key` | scores all, diff, confusions, XP; returns result with keys revealed |
| GET `/spelling/sessions`, `/spelling/sessions/{id}` | History and review (keys visible once SUBMITTED) | |
| GET `/spelling/confusions`, `/spelling/recommendations` | Weak pairs; suggested category/level | |
| GET `/spelling/clips/{id}` | Authenticated clip stream (3.6) | |
| GET/PATCH `/me/learning-settings` | `daily_new_cards`, `accent`, `show_vi`, `sound`, `speech_rate` | |
| GET `/gamification/summary` | xp, level, streak (+ freezes), today's goal, quests, badges | |
| GET `/vocabulary/export` , DELETE `/vocabulary/data` | Learner export (JSON) and erase vocabulary data | section 10 |

### 5.2 Admin (`role:ADMIN`, `/api/v1/admin`, audit logged)

| Method and path | Purpose |
|---|---|
| GET/POST/PATCH `/admin/vocabulary/words`, `/{id}` | List by status/topic; create/edit with senses |
| POST `/admin/vocabulary/words/{id}/transition` | DRAFT -> IN_REVIEW -> PUBLISHED -> ARCHIVED with publish validation; records reviewer |
| GET/POST/PATCH `/admin/vocabulary/topics`, `/admin/vocabulary/decks` | Taxonomy and system decks |
| POST `/admin/vocabulary/imports` (`dry_run=1\|0`, multipart CSV) | Import (5.3) |
| GET `/admin/vocabulary/export` | CSV export |
| GET/POST/PATCH `/admin/spelling/pool`, `/admin/spelling/preview` | Pool CRUD, enable/disable, 20-item preview |
| POST `/admin/spelling/clips` | Attach a generated clip to an atom/pool entry (uses `MediaAssetService`) |
| GET `/admin/vocabulary/stats` | VOC-62 counts |

### 5.3 CSV import design

Template columns: `headword, pos, ipa_uk, ipa_us, cefr, band_min, band_max, topics (;-separated slugs), definition_en, meaning_vi, example_en, example_vi, collocations (;), synonyms (;), antonyms (;), source, licence, sense_position`. Limits: UTF-8, 5 MB, 2,000 rows. Flow: parse and validate every row in memory (field lengths, enum values, topic slugs exist, `source` and `licence` present, duplicate keys inside the file); `dry_run=1` returns `{rows_total, will_create, will_update, errors:[{row, field, message}]}` and writes nothing. A real run upserts in one transaction per row batch by `(headword_key, pos)` (sense by `sense_position`), always as DRAFT, and returns the same report. Rows with errors are skipped and reported, valid rows are imported (partial success); nothing is published automatically (VOC-30: "no partial publish of invalid rows" is satisfied because import only creates DRAFT). Cell values beginning with `= + - @` are treated as plain text and exported with a leading quote to avoid CSV formula injection. Each run writes one `audit_logs` entry (actor, file sha256, row counts, no row contents) through the existing audit mechanism. Reuse the same endpoint shape for `spell_pool_entries` (`category` column).

## 6. Frontend architecture

### 6.1 Folders and routes

```
frontend/src/features/
  vocabulary/   VocabularyHome, WordBank, WordDetail, MyWords, Decks, ReviewSession, api.ts, queries.ts, reviewQueue.ts (retry queue)
  games/        GamesHome, GamePlay, GameResult, rounds/ (renderers), api.ts
  spelling/     SpellingHome, SpellingSession, SpellingResult, Confusions, api.ts, speech/ (SpeechSource impls)
  practice-core/  pure TypeScript: sessionReducer.ts, types.ts (no DOM; shared by games and spelling; future React Native reuse)
  admin/vocabulary/  WordTable, WordForm, ImportDialog, PoolEditor
frontend/src/pages/ (thin route components)       frontend/src/api/ (typed contracts, query keys)
```

Routes (lazy modules in `src/router/routes.tsx`): `/dashboard/vocabulary`, `/dashboard/vocabulary/words/:id`, `/dashboard/vocabulary/decks/:id`, `/dashboard/vocabulary/review`, `/dashboard/games`, `/dashboard/games/:game`, `/dashboard/spelling`, `/dashboard/spelling/:sessionId`; admin `/admin/vocabulary`, `/admin/spelling`. Navigation: add a "Learn" group to `customerNav()` in `src/layouts/navItems.ts` with three items (Vocabulary, Games, Spelling lab) and `adminNav` items; these are new `MessageKey`s. Update the "Coming soon" hero slides only when pages ship (existing product rule).

### 6.2 Shared engine, smallest sufficient abstraction

`practice-core/sessionReducer.ts` is a pure reducer: state `{rounds, index, responses, status, hearts?, combo?}`, actions `answer`, `next`, `pause`, `finish`; it knows nothing about DOM, timers or fetch (timers are dispatched as `tick` actions by a hook). It is justified because games, the review session and the Lab all repeat "ordered items, collect responses, end", the mobile-readiness rule requires logic free of the DOM, and testing is trivial without rendering. Games are not classes: a game is server generator + a `roundKind` renderer. Round kinds (3 MVP renderers): `CHOICE` (GAM-01 and GAM-05 cloze, options), `MATCH` (GAM-02 tiles), `TYPE` (GAM-04 and the Lab input). Adding a game = a server generator class (`app/Services/Games/Generators/*`) plus, if it needs a new interaction, one renderer. No plugin registry, no game base class on the client. Review flashcards use their own small view (flip, rate) over the same reducer idea but are not forced into it.

### 6.3 Where logic lives (answer key)

Vocabulary games are low stakes: round payloads include the correct option so the UI gives instant feedback, and the server RE-SCORES on `finish` from the stored `game_rounds.payload` (XP and counters come from the server score). Typed answers are checked client-side only for instant UI, again re-checked on the server. The Lab differs: no key is sent; TRAINING uses the `check` endpoint per item, SIMULATION uses submit-only.

### 6.4 Accessibility, motion, sound

Keyboard-complete flows (flashcard: Space flips, 1-4 rate; games: number keys, Enter, Esc to pause), visible focus, `aria-live` regions announcing flip/result, feedback never colour-only (icon + text), `prefers-reduced-motion` removes flip and confetti, sound effects off by default with a persistent toggle (`user_learning_settings.sound`), a "no timer" setting, text alternatives for audio except in listening objectives, large hit targets on touch. Lab diff uses text markers.

### 6.5 i18n

Keys in `src/i18n/messages/en.ts` (source of truth) and `vi.ts`, namespaced `vocab.*`, `games.*`, `spelling.*`, `gamification.*`, `nav.app.vocabulary|games|spelling`. Bank content is bilingual by data, not by dictionary keys. The Lab's audio and prompts stay English regardless of UI language (spec 8.4). Accent preference is a learning setting, not the UI locale.

### 6.6 Retry queue, performance

Unsent review events go to a localStorage queue (`vocab.pendingReviews.v1`) with every access in try/catch (private mode, quota), flushed on reconnect and on session end in order. This is a retry buffer, not offline mode: the product spec defers offline (8.5); the server design (idempotent client ids, time clamp) already allows promoting it later. Large lists: My words and the bank use server pagination (50 per page) with infinite scroll; list virtualisation is added only when a single rendered list exceeds about 500 rows (assumption; no library by default, ADR-009: native `content-visibility` / windowing hook first). TanStack Query keys: `['vocab','queue']`, `['vocab','my-words',filters]`, invalidated after a review flush.

## 7. Entitlements and limits

ADR-018 quotas apply to exams only and stay unchanged. Proposal: `config/vocabulary.php` holds limits per `PlanTier` (FREE, PLUS, PREMIUM; values are placeholders for the PO, see VOC product section 7), enforced in services via `PlanService::tierFor($user)` and a small `VocabularyLimits` helper (one class, reads config, counts today's rows):

| Limit | FREE (placeholder) | PLUS/PREMIUM | Counted from |
|---|---|---|---|
| New cards/day | 10 | 20 | `vocab_reviews` (box_before = 0) |
| Reviews/day | 30 per session with continue, soft cap | unlimited | `vocab_reviews` |
| Saved words | 200 | unlimited | `user_words` |
| Personal decks | 3 | unlimited | `vocab_decks` |
| Game sessions/day | 3 | unlimited | `game_sessions` |
| Lab sessions/day | 3 | unlimited | `spell_sessions` |
| Adaptive practice, categories | basic categories | all | feature flag in config |

Refusal reuses the existing shape: HTTP 403, code `quota_exceeded`, `reason` such as `vocab_daily_new`, with a `/pricing` link, and resets at local midnight. Reviewing already-saved due words is never blocked (product requirement). The `access-feature` gate and `entitlement_features` are NOT used in MVP: they model feature scope granted by packages and no package rows exist for vocabulary; if the PO decides to sell vocabulary as a package feature, add a feature key later. No schema change to entitlements. PO decision #4 stands.

## 8. Gamification ledger

### 8.1 XP

XP rules (config, ASSUMPTIONS): review card +1 (daily cap per activity type, e.g. 100 XP from reviews), game round +10 scaled by accuracy (cap 5 rounds/day), lab session +10 scaled by accuracy (cap 5 sessions/day). XP is awarded in the same transaction as the event that earns it (review batch, `games/finish`, `spelling/submit`) by `XpService::award(user, type, sourceRef, points, dedupeKey, dayKey)`: insert into `xp_ledger` (unique `(user_id, dedupe_key)`), skip silently on duplicate, then increment `user_gamification.xp_total` and `daily_activity.xp` only when the insert happened (check `insert-or-ignore` affected rows). Retried requests therefore never double-pay, matching the entitlement idempotency pattern (`payment_events`). Level = pure function of `xp_total` with thresholds in config; the application never writes negative deltas (GAM acceptance).

### 8.2 Streak and freeze (derived, not stored)

Active day = a local date with `daily_activity.goal_met` (threshold per PO decision: e.g. >= 5 reviews or 1 game round or 1 lab session) UNION the local dates with an exam attempt (what `ProgressService::streak()` uses today). Proposal: extract the date-set to current/longest/freezes into one pure class `StreakCalculator` used by both `ProgressService` and `gamification/summary`, so there is ONE streak (GAM-21 REC, PO decision #8). Freezes (GAM-22): scanning the active dates in order, one freeze is earned each 7 consecutive active days (max 2 held); a missing single day consumes a held freeze and keeps the run, otherwise the run resets; `longest` is retained. Because it is recomputed from dates (400-day lookback as today) there is no counter that can drift or be double-incremented. Risk: changing `ProgressService` behaviour (the existing streak has no freezes) is a visible behaviour change; apply freezes only in the combined streak after PO approval and keep the exam-only streak test intact.

### 8.3 Badges and quests ([Later], GAM-24)

Evaluated after the same events, inserted with insert-or-ignore (`user_badges` PK; `user_quests` unique key with period key by local day/ISO week). Anti-abuse basics: per-type daily XP caps, server-side scoring, a minimum response time per round (rounds answered faster than ~300 ms each earn no accuracy bonus), no XP for repeated identical sessions (same seed within a day), rate limits, no client-submitted score or XP anywhere. Leaderboards are not designed (opt-in, later, PO decision #7).

## 9. Integration points

| From | To | Design |
|---|---|---|
| Reading passage / Listening transcript on a finished attempt's review page | Save to vocabulary (VOC-24) | Client text selection on the review view (frontend change in the existing result pages, feasibility `[unverified]`), then `POST /vocabulary/my-words` with `source=READING|LISTENING` and `source_ref {attempt_public_id, question_number, context}`. The server verifies the attempt belongs to the user and is submitted (not in progress). |
| Wrong answers in a result | Save from mistakes (VOC-25, [Later]) | Offer built on the existing result payload; no new attempt API. |
| Listening form-completion mistakes | Drill link (SPL-41, [Later]) | `QuestionType::FORM_COMPLETION` exists in `app/Enums/QuestionType.php`; the result page links to `/dashboard/spelling?category=NAME`, chosen on the client from the result's question type and answer shape. Server `GET /spelling/recommendations` can add history-based advice. |
| `ProgressService` | Dashboard | Add a separate `GET /vocabulary/summary` and `GET /gamification/summary`; the dashboard vocabulary block switches from sample data to these. `ProgressService::summary` is not extended (it is exam-only and computed in PHP over the quota timezone) except for the shared streak (8.2). |
| Study time | `study_sessions`, `ProgressService::study` | Vocabulary time is not added to `by_day` in MVP (PO decision #13 open). |

## 10. Security, privacy, NFR

- Authorization: all learner endpoints are owner-scoped (foreign ids return 404); admin endpoints sit behind `role:ADMIN`; frontend guards are UX only. Published-only filter for the bank; DRAFT and IN_REVIEW never reach learners.
- Validation at boundaries: FormRequests with length limits (`term` 120, answers 300), enum validation, batch size 50, CSV limits and formula-injection handling (5.3), the clip endpoint accepts only known ids. Answers and user text are stored as data and rendered by React (escaped); no HTML is accepted in definitions (plain text only), unlike the Reading body.
- Secrets: TTS API key via environment and `config()`; never logged; the generation tool is admin-only.
- Rate limits: section 5.
- Privacy: saved words, review history, answers and confusions are personal data, readable only by the owner (and ADMIN support under existing permissions, ASSUMPTION). Only admin-authored content ever goes to an external TTS or AI service; never learner data (SPL, VOC 8.2). Export `GET /vocabulary/export` returns JSON of the learner's words, decks, reviews, lab history; `DELETE /vocabulary/data` deletes them (transaction; the ledger rows are removed with the account, XP totals reset). Retention of `vocab_reviews`, `spell_confusions`: indefinite while the account exists (assumption); purge/aggregate policy is a PO question.
- Logging (`.claude/rules/logging.md`): log operations, counts, request id and error category; never typed answers, saved word lists, tokens or API keys; TTS failures at WARNING with asset/atom id only. Admin imports and publish transitions go to the audit trail, not application logs.
- Performance targets (ASSUMPTIONS): queue endpoint p95 < 200 ms for 5,000 saved words; review batch of 50 < 500 ms; spelling session create < 300 ms; clip first-byte < 300 ms; per-session client memory small. Check with `EXPLAIN` on the due query and the daily-cap queries in a QA task.
- Jobs: none are required in MVP. A daily scheduler command `vocabulary:prune` (expired ACTIVE game/lab sessions to EXPIRED) mirrors `attempts:expire` (`routes/console.php`), cheap on cron. A queued TTS generation job is [Later] (queue is database driver, cron `queue:work --stop-when-empty`).
- Testing: PHPUnit (scheduler tables, review idempotency, day boundary, caps, generator determinism by seed, checker table SPL-21, diff, confusion upsert, XP idempotency, streak calculator, owner scoping 404, quota refusal, admin import dry run and partial failure, audit entry); Vitest (reducer, retry queue with failing localStorage, keyboard flows, reduced motion, SpeechSource fake, i18n keys parity); Playwright (review session happy path, game by keyboard, Lab session with a stubbed SpeechSource, import flow). SpeechSynthesis and real TTS are never called in automated tests.

## 11. Implementation phases (technical view of VT-1..VT-5)

| Phase | Backend | Frontend | Parallel |
|---|---|---|---|
| Spikes (before VT-1/VT-4) | Voice survey, TTS clip quality, sequencer (3.8) | same | yes, 1 day each, 1 engineer |
| VT-1 Word bank | Migrations 1.2 and 1.3 (`user_words` without SRS use), `WordBankService`, publish validation, import service, admin and learner endpoints, seed 100-200 words | Word bank, detail, My words, decks; admin pages and import dialog; i18n; nav | Backend and frontend after the endpoint contracts in `API_CONTRACT.md` are agreed |
| VT-2 SRS | `vocab_reviews`, `SrsScheduler`, `ReviewService`, queue, summary, settings, `VocabularyLimits` | Review session, retry queue, dashboard block | Scheduler class and its table tests start immediately, independent of UI |
| VT-3 Games and XP | `game_*`, 3 generators, `XpService`, `daily_activity`, `StreakCalculator` and its tests, gamification summary | Reducer in `practice-core`, 3 renderers, results, XP/streak widgets | Generators vs renderers in parallel |
| VT-4 Lab | `spell_*`, `SeededRandom`, `ItemGenerator`, `SpokenForms`, `SpellingAnswerChecker`, diff, clip endpoint, pool admin | `SpeechSource` + implementations, Lab session UI, results with diff | Needs no word bank: backend start can begin during VT-1, reusing the same shell |
| VT-5 Adaptive and more | `spell_confusion_stats`, adaptive selection, recommendations, badges/quests, extra games, SPL-05/06, mistake and Listening integrations | Confusions panel, drills link in results | Frontend integrations only after VT-4 contracts are stable |

Because the PO values the Lab first, a recommended alternative order is: spikes -> VT-4 backend and UI core (training mode, SynthSpeechSource, with an XP stub) in parallel with VT-1 -> VT-2 -> VT-3 -> clip bank and VT-5. The product spec allows this reorder (its section 10); it is PO decision #12.

Migration order (forward-only; one migration per phase): VT-1 `create_vocabulary_bank_tables` (words, senses, topics, pivot, decks, deck_words, user_words, learning_settings); VT-2 `create_vocab_reviews_table`; VT-3 `create_games_and_gamification_tables`; VT-4 `create_spelling_lab_tables`; VT-5 `create_spelling_confusion_tables`, `create_badges_quests_tables`. `docs/database/SCHEMA.md` and `docs/api/API_CONTRACT.md` are updated in the same change as each migration (cross-layer rule).

Top risks: (1) audio quality on devices and TTS licence (spikes); (2) content volume and licensing of seed words; (3) scheduler edge cases around the day boundary (mitigated by DATE-based due and tests); (4) XP abuse (server scoring and caps); (5) the shared streak changes existing progress numbers; (6) key exposure under SpeechSynthesis; (7) shared hosting limits (no ffmpeg, cron-only queue) - design needs neither.

## 12. Open technical questions and PO decisions

| # | Question | Recommendation |
|---|---|---|
| T1 | SRS algorithm (VOC-13, product #2) | Leitner 5 boxes, intervals 1/2/4/8/16, configurable; revisit FSRS after the log has enough data |
| T2 | Audio approach (product #3) | Phase A SpeechSynthesis for words and Lab fallback, Phase B pre-generated clip bank for the Lab after spikes pass |
| T3 | External TTS vendor and licence for stored output | Decide after spike 2; admin-authored text only; API key in environment |
| T4 | Is SIMULATION mode allowed to use SpeechSynthesis (key visible in network)? | No: SIMULATION requires clips; TRAINING may use synthesis (limitation documented) |
| T5 | Day boundary: Vietnam time for all learners, or per-user timezone | Vietnam time (ADR-018 alignment); revisit if non-VN learners matter |
| T6 | Do games move SRS boxes? | No, counters only (product 4 principle), PO to confirm |
| T7 | One shared streak with exam activity, freezes via derived calculation | Yes, one `StreakCalculator`; PO confirms the daily goal threshold |
| T8 | Limits and numbers in section 7; `access-feature` vs plan tier | Plan tier config, no entitlement change; numbers are placeholders |
| T9 | Play-once enforcement in SIMULATION is client-enforced plus soft flag | Accept for MVP (anti-cheating not a goal) |
| T10 | Spelled-out digits and `o` vs `0` leniency; fictional phone ranges per country | Accept spelled digits as variants; strict `0`; verify ranges before launch |
| T11 | Retention/purge for `vocab_reviews` and `spell_confusions`; export/delete scope | Keep while the account exists; export and delete endpoints in VT-2 |
| T12 | A reviewer role for Vietnamese meaning (product #10) | Status workflow now; separate role only if PO asks |
| T13 | Users with bank words later ARCHIVED | Keep learner row, show note (VOC-32); `word_id` FK is restrict, never deleted |

ADR candidates (do not create until the PO agrees): ADR-020 Vocabulary SRS algorithm and learner day boundary (T1, T5); ADR-021 Speech and audio strategy for words and the Lab, including external TTS (T2-T4); ADR-022 XP ledger and derived streak (T6, T7). Nothing is approved.

Unverified in this design: whether Reading/Listening review pages allow text selection; exact `daily_activity` goal threshold; the current audit service API (only its existence per `SCHEMA.md` was read); real TTS quality and cost; real SpeechSynthesis voices per device; MySQL behaviour of the proposed indexes at volume (not benchmarked).

## Approval history

| Date | Change | Approved by |
|---|---|---|
| 2026-12-08 | Initial DRAFT by the architect agent | Pending |
