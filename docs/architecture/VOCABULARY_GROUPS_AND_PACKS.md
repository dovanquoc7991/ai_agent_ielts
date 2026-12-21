# Vocabulary Types, Packs and Stations

Status: DRAFT (proposal by the architect agent, 2026-12-19, revised the same day after the PO corrected the hierarchy; nothing here is approved or implemented. Every "Recommendation" and "Assumption" awaits a human decision.)

Scope: a type layer (IELTS, TOEIC, Conversation), packs of different size and difficulty inside each type, the topics of each pack as the stations of a per-pack journey, and admin management of all of it. Product behaviour of the existing journey is in `docs/features/vocabulary-learning.md` (which lists "content and grouping for conversational vocabulary" as open). SRS, games, XP and the study screens are not changed.

Vocabulary used here (PO wording): TYPE (code and table name: group) > PACK (a level group such as "50 basic words") > TOPIC placed in a pack = STATION on the journey map > WORDS of that station.

## 1. Goal

The learner picks a type, then a pack (for example "50 basic words"), then follows the train journey of that pack: each topic of the pack is one station, and the pack's words are split roughly evenly across its topics (about 5 stations of about 10 words for a 50-word pack; many more stations for a 1000-word pack). Admin customises types, packs, the topics of each pack (add, remove, reorder, rename) and the words of each topic inside a pack (add from the bank, create, AI draft, remove, move between topics), with a helper that distributes a pack's words evenly across its topics.

## 2. Current baseline (inspected 2026-12-19)

| Area | As built |
|---|---|
| Hub page | `features/practice/VocabReviewPage.tsx`: "Start reviewing" card plus a "Vocabulary groups" card with two hard-coded tiles: IELTS (link to `/dashboard/practice/vocabulary/ielts`, "N topics, P% learned" from `GET /vocabulary/roadmap`) and Conversational ("Coming soon", not a link). Art: `VocabGroupArt.tsx`. No TOEIC. |
| Journey page | `roadmap/RoadmapPage.tsx`: title, "P% of the journey, D of T stations completed", "Continue: <station>" button, `LevelTrack` strip (Basic 3.0-4.5, Fundamental 5.0-6.0, Advanced 6.5-8.0; static `IELTS_LEVELS`/`LEVEL_BANDS`), one winding map (`RoadmapMap`) per level with circular stations and progress rings, level travel button. `upcoming.ts` adds about 88 "soon" placeholder stations to every level. |
| Station | A system deck (`vocab_decks`, `owner_user_id` null) = ONE topic at ONE level (`topic_id`, `ielts_level`). Its words are `vocab_deck_words` rows. Art comes from `stationArt` (theme from the topic slug). |
| Journey API | `GET /vocabulary/roadmap`: `{current_level, levels[{level, stages[Deck + progress]}]...}` from `DeckStepService::roadmap()`; stages = published system decks with at least one visible word. |
| Steps and progress | `DeckStepService::plan(words)`: sessions of 10 words (`session_min_words` 5) plus a quiz every 3 sessions and after the last; only finished steps stored in `vocab_deck_steps` (unique user, deck, kind, number). `GET /vocabulary/decks/{id}` and `POST .../steps` work for any published system deck. Percent of a level = sum of steps done / sum of steps total (`sum()`/`percent()`). |
| Word bank | `vocab_words` unique(`headword_key`,`pos`) globally; `vocab_topics` (slug, names, position); `vocab_word_topic` (a word has ONE topic by service rule); `vocab_decks`; `vocab_deck_words`. |
| Admin | `TopicWordService`: topic JSON editor with the three levels, `place()` removes a word from every other system deck, `update`/`delete` require `topicOf()`, global duplicate check, audited writes. AI drafts of topics and words are never saved by the draft endpoint; admin saves through the normal endpoints. |
| Learner state | `user_words`: one row per learner and bank word (SRS box, due, counters), independent of decks. |

Key observation: today's IELTS structure already IS "pack (= level) > topic station > words", only without a pack entity. A (topic, level) deck is exactly a "pack-topic word list". The model below names that structure instead of replacing it.

## 3. Proposed model

```
Type  (vocab_groups)             IELTS | TOEIC | Conversation          ~3 rows, admin editable
  1-n Pack (vocab_packs)         "Basic", "50 basic words", "1000 common words"
        1-n Station = system deck (vocab_decks, new pack_id)           one per topic placed in the pack
              n-1 Topic (vocab_topics)                                  reusable entity
              n-n Word (vocab_deck_words)                               that pack's word subset for that topic
Learner:  vocab_deck_steps (per station)       user_words (ONE row per learner and word, shared everywhere)
```

### 3.1 Recommendation: reusable topics, with a per-pack word list

A topic is a reusable entity (`vocab_topics`, unchanged) that can be placed in many packs; each placement is a station (deck) holding its own word subset. Pack-specific topics are the alternative.

| Criterion | Reusable topic + per-pack word list (recommended) | Pack-specific topics |
|---|---|---|
| Fit with today | Exactly today's (topic, level) deck: IELTS migrates by attaching existing decks to packs; no data moves | Needs a topic copy per pack, or a topic table with `pack_id`, and a rewrite of IELTS slugs |
| Names and translations | One English and Vietnamese name, one art theme per topic; "Food and Drink" exists once | "Food" duplicated in every pack, names drift |
| Different words per pack | Yes, the station deck holds the subset | Yes |
| Rename | Topic rename affects all packs (intended); a pack-level title override exists on the station when one pack needs a different label | Local only |
| Cost | Topic deletion needs a guard (409 `topic_in_use` while any station uses it); topic edits are global | Many near-duplicate topics to maintain |

Because no new word-list table is needed, the new pieces are small: `vocab_packs`, `pack_id` on `vocab_decks`, and a pack-aware admin service. A station keeps its progress (`vocab_deck_steps` is keyed by the deck), its study screen and its steps API unchanged.

### 3.2 Pack difficulty and size

A pack has `difficulty` (1 to 5, orders packs and shows dots), a `range_label` shown on the strip and tile (IELTS bands "3.0-4.5"; TOEIC score range; Conversation level label), a planned `target_words`, and its real size computed from its stations. There is no fixed tier list on the type: packs themselves are the levels.

## 4. Data model changes (additive, forward-only; IELTS keeps working)

| Change | Detail |
|---|---|
| NEW `vocab_groups` (types) | `id`, `slug` string(40) unique (`ielts`, `toeic`, `conversation`), `name_en`/`name_vi` string(80), `lead_en`/`lead_vi` string(160) null, `art` string(24) (picture key: `ielts`, `toeic`, `talk`, `generic`), `visible` bool default 1, `position` smallint, timestamps. |
| NEW `vocab_packs` | `id`, `public_id` ULID, `group_id` FK (restrict), `slug` string(60), `name_en`/`name_vi` string(100), `description_en`/`description_vi` string(255) null, `difficulty` tinyint, `range_label` string(40) null, `target_words` smallint null, `art` string(24) null (tile picture, default from the type), `status` (DRAFT, PUBLISHED, ARCHIVED), `position` smallint, timestamps. unique(`group_id`,`slug`); index(`group_id`,`status`,`position`). |
| `vocab_decks` + `pack_id` | FK `vocab_packs` null (restrict); null for learner decks. unique(`pack_id`,`topic_id`) (a topic appears once per pack; MySQL allows NULLs for learner decks). Index(`pack_id`,`status`,`position`). `position` orders stations on the map. |
| `vocab_decks` + `title_vi` | string(120) null. Station label = `title`/`title_vi` when set (pack-level rename), else the topic's names. |
| Reused as is | `vocab_topics`, `vocab_deck_words` (position, one deck per word per row; a word may be in many decks), `vocab_deck_steps`, `vocab_decks.status` (station visible only when PUBLISHED, its pack PUBLISHED and it has at least one visible word), `cover_path`, `ielts_level` (legacy, still written for IELTS, can be retired later). |
| `vocab_word_topic` | Kept as the word's optional home-topic taxonomy (still filled for IELTS words, used by search and messages). It is NOT authoritative for packs: pack membership is `vocab_deck_words`. A word without a topic row is valid. |
| `vocab_words` | No change. Non-IELTS words have no band (`fill()` must leave `band_min/max` null when no IELTS level applies). |

Rules enforced by `PackService`, not by constraints: a word appears in at most one station per pack (so even distribution is well defined); it may appear in stations of other packs and other types (one bank row). Update `docs/database/SCHEMA.md` in the same change.

## 5. IELTS migration (clean)

Migration B (idempotent data step after the schema step):
1. Insert type `ielts`.
2. Insert three IELTS packs from `IeltsVocabLevel`: slugs `basic`, `fundamental`, `advanced`; names "Basic", "Fundamental", "Advanced" (Vietnamese from the existing level labels); `range_label` 3.0-4.5, 5.0-6.0, 6.5-8.0; `difficulty` 1, 2, 3; PUBLISHED.
3. Set `vocab_decks.pack_id` on every system deck by `ielts_level` (null counts as FUNDAMENTAL, as the roadmap does today).
4. Insert types `toeic` and `conversation` (no packs yet, so they show "Coming soon").
Nothing else changes: topics, decks, words, steps and learner rows are untouched, stations keep their ids, and every learner's progress stays. `TopicWordService::deck(topic, level)` resolves the pack of that level; `createTopic` keeps creating the three IELTS station decks (one per IELTS pack); the existing topic JSON editor keeps working (it edits one topic across the three IELTS packs). One change inside `TopicWordService::place()`: remove the word from other decks of the SAME topic only (instead of every system deck), so a word placed in a TOEIC pack is not dropped when an IELTS topic is edited. `update()`/`delete()` must tolerate a word with no topic.
Rollback: new columns are nullable and old code ignores them.

## 6. Shared words: one SRS state

A station references bank words only (`vocab_deck_words.word_id`). Saved words and SRS state live in `user_words`, unique(`user_id`,`term_key`,`pos`), one row per learner and word. A word in several stations, packs or types is therefore the same card: one box, one due date, one counter set, one entry in "Start reviewing" and "My words". Station and pack progress are separate on purpose (steps are per station), so finishing a word in pack A does not tick steps in pack B. If the word is deleted from the bank, existing behaviour applies (learners keep a personal copy and progress). Optional later: show "learned" dots on a station from `user_words.state`; not part of percent.

## 7. Progress computation

| Level | Value |
|---|---|
| Station | steps done / steps total of its deck (`DeckStepService::forDeck`): sessions of 10 words and a quiz every 3 sessions and after the last. Status NOT_STARTED, IN_PROGRESS, COMPLETED. Unchanged. |
| Pack | sum of steps done / sum of steps total over its visible stations (same `sum()`, percent rounded down, so 100 means all finished). "D of T stations completed" counts COMPLETED stations. |
| Type | same sum over all visible stations of its published packs. Hub tile shows this percent. (A very large pack weighs more; alternative is the average of pack percents, see decision 6.) |
| "Current" | station practised last (existing `updated_at` rule), pack of that station, type of that pack. |

Stations are small (about 10 to 30 words), so even a 1000-word pack avoids the 100+ step list of a single big deck: this is the reason stations are topics, not whole packs.

## 8. API changes (`/api/v1`; update `API_CONTRACT.md` before implementing)

### 8.1 Student

| Method and path | Purpose |
|---|---|
| `GET /vocabulary/groups` | Type tiles: `[{id: slug, name, name_vi, lead, lead_vi, art, status: ACTIVE\|COMING_SOON, packs_count, words_count (distinct), stations_count, steps_done, steps_total, percent}]`. COMING_SOON is derived: no published pack with a visible station. |
| `GET /vocabulary/groups/{type}/packs` | Pack picker: `{group, current_pack, packs: [{id: slug, name, name_vi, description, difficulty, range_label, target_words, words_count, stations_count, steps_done, steps_total, percent, status}]}` by difficulty then `position`. |
| `GET /vocabulary/groups/{type}/packs/{pack}/journey` | The map: `{group, pack, packs: [{id, name, range_label, percent}] (for the strip), stations: [Deck + title_vi + topic + word_count + steps_done/steps_total/percent/status], steps_done, steps_total, percent, current_station}`. 404 for unknown, hidden or non-published type or pack. |
| `GET /vocabulary/roadmap` | Kept for one release as an adapter over the IELTS packs: `levels[]` = packs by slug, `current_level` from the current pack, legacy keys. Removed after the SPA moves (assumption: no external clients). |
| Unchanged | `GET /vocabulary/decks/{id}` (station detail with steps; adds `pack`, `group`), `POST /vocabulary/decks/{id}/steps`. |

### 8.2 Admin (`role:ADMIN`, audited, existing write throttle; ids in paths are slugs or ULIDs as noted)

| Area | Endpoints |
|---|---|
| Types | `GET/POST /admin/vocabulary/groups`, `PATCH /admin/vocabulary/groups/{slug}` (names, lead, art, visible, position). No delete; hide it. |
| Packs | `GET/POST /admin/vocabulary/groups/{type}/packs`; `GET/PATCH/DELETE /admin/vocabulary/packs/{id}` (ULID); `PUT /admin/vocabulary/groups/{type}/packs/order`. Create gives DRAFT with `name`, `slug`, `difficulty`, `range_label`, `target_words`. DELETE = ARCHIVED, never hard; learner step rows are kept so restore returns them. Publish needs at least one station with `session_words` (10) words (422 `pack_too_small`); fewer than `target_words` is a warning. |
| Reusable topics | Existing `GET/POST /admin/vocabulary/topics`; NEW `PATCH /admin/vocabulary/topics/{slug}` (rename English and Vietnamese) and `DELETE` (409 `topic_in_use` while any station exists). The existing topic JSON editor stays for the IELTS type. |
| Stations (topics of a pack) | `GET /admin/vocabulary/packs/{id}` returns stations with words and a `revision`. `POST /packs/{id}/stations` `{topic: slug}` (existing topic) or `{topic: {slug, name, name_vi}}` (create and place; a removed station of the same topic is restored); `PATCH /admin/vocabulary/stations/{id}` (`title`, `title_vi` = pack-level rename, `position`); `PUT /packs/{id}/stations/order`; `DELETE /stations/{id}` removes the topic from the pack (the deck is archived with its learner step rows; bank words untouched). |
| Words of a station | `POST /stations/{id}/words`: `{word_id}`/`{word_ids}` (attach from the bank) OR new-word fields (create in the bank and attach; a duplicate of a bank word is attached and reported). `POST /stations/{id}/words/bulk` (same, many; report `{created, attached, skipped}`). `DELETE /stations/{id}/words/{wordId}` (remove from this station only). `PUT /stations/{id}/words/order`. `POST /stations/{id}/words/{wordId}/move` `{to_station}` (same pack, atomic). A word already in another station of the same pack gives 409 `word_in_pack` naming that station (use move). |
| Word bank | NEW `GET /admin/vocabulary/words?q=&type=&pack=&not_in_pack=&page=` (max 50) for the picker; existing `PUT/DELETE /admin/vocabulary/words/{publicId}` (edit everywhere, delete from the bank and so from every station; the confirm lists the packs it is in; `level` becomes optional). |
| Auto-distribute | `POST /admin/vocabulary/packs/{id}/distribute` `{mode, stations?: [ids] (default all, in map order), word_ids?, words_per_station?, dry_run, confirm}`. See 8.3. |
| Pack-level intake | `POST /packs/{id}/words/bulk` `{words[], distribute: true}`: creates or attaches many words to the pack and spreads them with the helper (422 `pack_has_no_stations` when it has none). |
| AI draft | Existing `POST /admin/vocabulary/ai/words/draft` accepts `station` (id) or `pack` + `topic` instead of IELTS `topic`+`level`; prompt chosen by type (IELTS academic, TOEIC workplace, Conversation everyday words and short phrases); words already in the station (cap `EXCLUDE_CAP` 300) are excluded; drafts are not saved, the admin edits them and saves through `.../words/bulk`. Only admin text and generic words go to the provider. |

New `reason` values: `duplicate_pack`, `pack_too_small`, `topic_in_use`, `word_in_pack`, `pack_has_no_stations`, `rebalance_confirm_required`. Audit events: `vocab_group.*`, `vocab_pack.created|updated|archived|reordered|distributed`, `vocab_station.added|renamed|removed|reordered`, `vocab_station.word_added|word_removed|word_moved`.

### 8.3 Even distribution helper

- `rebalance` (default): take the words currently in the chosen stations in map order and word order, and re-split them into consecutive blocks whose sizes differ by at most 1 (the first stations receive the remainder). Within a pack a word stays in one station.
- `append`: given `word_ids` (new words in the pack, for example from an AI draft or paste), add them so that station totals become as even as possible (fill the smallest first, keep order). With `words_per_station` the helper only reports how many stations the pack would need (creating topics stays an explicit admin action).
- `dry_run` returns, per station, count before and after and the list of moved words; applying runs in one transaction under a row lock on the pack and writes one audit entry. It never creates or deletes bank words.
- A rebalance of a PUBLISHED pack that learners have started requires `confirm: true` (it shifts words between sessions and steps).

Service shape: one new class `PackService` in `app/Services/Vocabulary` (types, packs, stations, station words, distribution). It reuses `TopicWordService` for creating and validating a word (made callable without a topic) and `DeckStepService` for progress. Justification: `TopicWordService` is built around invariants that packs relax (one topic and one deck per word, topic required) and is 475 lines; `DeckStepService` gains `groups($user)`, `packs($user, $type)` and `journey($user, $pack)` instead of a new progress class.

## 9. UI/UX (reuse the existing journey)

Navigation: hub (type tiles) > journey of the pack (the `:type` route redirects to the pack practised last, else the first pack; no pack picker since 2026-12-21).

- Hub: `GroupsCard` renders the type tiles from `GET /vocabulary/groups` (same tile: picture, name, one line "N topics, P% learned" (N = `topics_count`, distinct topics); "Coming soon" badge when derived). New picture `ToeicGroupArt`.
- Pack picker (route `/dashboard/practice/vocabulary/:type`): tiles in the hub tile style, ordered by difficulty. Each shows the pack picture (type art by default), name ("50 basic words"), `range_label`, a difficulty indicator (dots plus text, not colour alone), "N words, M stations", a progress ring with percent, and a status chip (Not started, In progress, Completed); the pack practised last carries "Continue". Opens the journey. IELTS shows three tiles (Basic, Fundamental, Advanced). Superseded (2026-12-21, user request): the picker is removed; the route redirects to the pack practised last, else the first pack.
- Journey (route `/dashboard/practice/vocabulary/:type/:pack`): the existing `RoadmapPage`, now parameterised by pack. Title: pack name; summary "P% of the journey, D of T stations completed"; Continue button; one winding map of the pack's stations (no per-level maps any more); the station picture comes from the topic theme (`stationArt`) with the existing index-based fallback so new topics look right without new art (exact `themeOf` fallback is unverified; add themes for TOEIC and Conversation topics later). Station label shows the topic name and a small "N words" chip.
- Strip (`LevelTrack` becomes a pack strip): markers = the type's packs in order with `range_label` (IELTS looks exactly like today: Basic, Fundamental, Advanced). For types with more than 4 packs the strip is replaced by previous/next pack buttons and an "All packs" link (artwork supports 3; fitting 4 is to be checked by frontend-engineer). The travel button goes to the next pack.
- "Soon" placeholder stations (`UPCOMING_NAMES`) apply to the IELTS packs only.
- Old URLs: `/dashboard/practice/vocabulary/ielts` redirects to the journey of the current IELTS pack; `?level=basic` maps to the pack slug.
- Admin: a "Types and packs" area next to the topics page: type list; pack list with status, difficulty, counts, order; pack page showing stations as an ordered list, each expandable to its words (remove, move to another station, reorder), "Add topic" (existing or new), rename station, "Add words from the bank" (search dialog), "Create word" (existing `WordModal`), "AI draft" (existing `AiWordsModal`), "Distribute evenly" dialog with preview, publish and archive with a learners-started warning. New strings in `en.ts` and `vi.ts`.

## 10. Edge cases

| Case | Rule |
|---|---|
| Word in several packs or types | Allowed; once per pack; one SRS state (section 6). Admin sees "also in: ..." chips. |
| Same word in IELTS and TOEIC | Same bank row; one shared meaning and example (the model has `vocab_senses.position` but the UI shows the first sense): documented limitation. |
| Topic in several packs | Allowed (unique per pack); a topic with no words in a pack is hidden from the map there. |
| Minimum sizes | A pack publishes with at least one station of at least 10 words. A station under 5 words (`session_min_words`) gets an admin warning; a station with 0 words is hidden (current rule). |
| Removing a word or station while learners study | Step boundaries are recomputed from the new word count; finished rows are matched by (kind, number) and never deleted, so completed numbers stay but cover different words, and percent can fall. Archiving a station keeps its step rows (restorable). `user_words` and SRS are never touched. The admin UI shows `learners_started` first. |
| Adding words | Appended at the end, so existing sessions keep their words; a COMPLETED station can become IN_PROGRESS. |
| Moving a word between stations | Shifts steps of both stations; same warning. |
| Rebalance after publish | Needs `confirm`; best done before publishing. |
| Archived pack | Hidden everywhere; its steps kept; type percent excludes it. |
| Concurrent admin edits | Writes lock the pack row (as `TopicWordService::lock` does per topic). |
| Phrases in Conversation | `headword` up to 120 chars with `pos = phrase` (assumption); games and the spelling lab were built for single words, behaviour with phrases is unverified. |
| IELTS admin editor | Still works across the three IELTS packs; `place()` change in section 5 keeps it from touching other types. |

## 11. Content seeding plan (proposal; lists, names and sizes need PO and content review)

1. The seeder creates the types, pack skeletons, reusable topics and empty stations, all DRAFT. Suggested skeleton (stations about 10 to 30 words; the number shown is a target, the helper splits evenly):

| Type | Pack (difficulty) | Stations (about) |
|---|---|---|
| Conversation | Starter 50 (1), Basic 100 (1), Basic 200 (2) | 5, 8, 12 |
| Conversation | Everyday 300 (2), Everyday 500 (3) | 15, 20 |
| Conversation | Common 1000 (4) | 30 |
| TOEIC | Core 200 (1), Core 500 (3), Core 1000 (4) | 10, 20, 30 |

Reusable Conversation topics (greetings, numbers and time, family, food and drink, shopping, travel and directions, health, home, work, weather, feelings, hobbies, and so on, about 30) are placed in several packs with different words each. TOEIC topics (office, meetings, finance and banking, HR and hiring, marketing and sales, travel and hotels, dining, manufacturing and logistics, health, technology, real estate). Totals if disjoint: about 2,150 Conversation and 1,700 TOEIC words.
2. Words: AI draft per station (the topic gives the model a clear theme), 10 to 30 words per call, or per pack with `append` distribution when the topic split is secondary; admin reviews every draft (Vietnamese meaning, IPA, examples) before saving. Packs stay DRAFT, hidden from learners, until published (this is the human-review gate; there is no per-word status).
3. Provenance: the current flow stores default `source`/`licence` for IELTS words; pack words need their own value (for example "AI draft, human reviewed"); NOT NULL columns stay. No copied commercial word lists unless the PO confirms the licence.
4. A type shows "Coming soon" until its first pack has a visible station, so TOEIC and Conversation can ship before content is complete.

## 12. Test plan

| Layer | Cases |
|---|---|
| Backend (PHPUnit) | Migration B (IELTS decks get the right pack by `ielts_level`, null becomes FUNDAMENTAL, learner decks null; percent per IELTS pack equals today's per-level percent); journey, picker and groups endpoints (published only, hidden or unknown 404, ordering, COMING_SOON derivation); legacy `/roadmap` adapter equals old shape; types and packs CRUD, `duplicate_pack`, publish rule; stations add, rename, reorder, remove (steps kept, restore); `topic_in_use`; words attach, create, bulk with attach-existing, `word_in_pack`, move, remove (bank word and `user_words` untouched); same word in two packs gives one `user_words` row and independent step rows; `place()` scoped to topic; topic-less word update/delete; distribution: even sizes differ by at most 1, order kept, dry run writes nothing, confirm rule, transaction rollback, audit; progress after add/remove/move; AI draft with fake provider, station exclude list; authorization (non-admin 403); audit entries. |
| Frontend (Vitest) | Hub tiles from data (link vs Coming soon); pack picker tiles (size, difficulty, progress, Continue, status chip not colour-only); journey for packs with 3 and 8 stations; pack strip for 3 packs vs prev/next for more; no placeholders outside IELTS; redirect of the old IELTS URL; admin station and word operations, distribute dialog preview and confirm, learners-started warning; i18n key parity en/vi. |
| E2E (optional) | Admin builds a TOEIC pack with two topics, distributes words, publishes; learner picks the pack and finishes a session. |
| Manual | Visual check of maps with 5 and 30 stations; mobile layout. |

## 13. Risks

| Risk | Mitigation |
|---|---|
| Editing live packs shifts steps and can lower percent | Append default, warning with `learners_started`, confirm for rebalance, archive instead of delete. |
| Relaxing `TopicWordService` rules breaks the IELTS admin | New rules live in `PackService`; only two small changes in `TopicWordService` (scoped `place()`, topic-less words); regression tests. |
| Content volume (about 3,900 words) and AI quality | Draft packs hidden; human review; start with one small pack per type. |
| Reusable topic edits are global | Pack-level rename on the station; clear admin wording. |
| Maps with 30 or 100 stations | Existing map already handles 100 stations (`useInView` drawing); verify performance with a 1000-word pack. |
| Pack strip with many packs | Prev/next fallback; designer to confirm. |
| Phrases may not fit games or the spelling lab | Decision 7; test with a few first. |
| Licence of any imported list | No copied lists without PO confirmation. |
| Shared senses across types | Documented limitation. |
| XP repetition across overlapping packs | Same exposure as today (ADR-021 records ranked XP is uncapped and partly browser-reported); backend to check per-word XP dedupe; not designed here. |
| Roadmap response change | Adapter kept one release. |

## 14. Implementation breakdown (ordered; S under half a day, M 1 to 2 days, L 3 to 5 days; rough)

| # | Agent | Task | Size | Depends on |
|---|---|---|---|---|
| 0 | Main/architect | PO decisions; update `API_CONTRACT.md`, `SCHEMA.md`; ADR-022 if approved | S | PO |
| 1 | database-engineer | Migration A: `vocab_groups`, `vocab_packs`, `pack_id` and `title_vi` on `vocab_decks`, indexes, models and factories | M | 0 |
| 2 | database-engineer | Migration B and seeder: types, three IELTS packs, deck backfill, TOEIC and Conversation skeleton (packs, topics, empty stations, DRAFT); `TopicWordService::deck()` and `VocabularySeeder` set `pack_id` | M | 1 |
| 3 | backend-engineer | `DeckStepService` generalisation (groups, packs, journey), student endpoints, legacy `/roadmap` adapter, deck resource fields | M | 2 |
| 4 | backend-engineer | `PackService` and admin endpoints: types, packs, topics PATCH/DELETE, stations, station words (add, create, bulk, remove, move, order), bank search, audit; `place()` scope and topic-less words | L | 2 |
| 5 | backend-engineer | Distribution helper (rebalance, append, dry run, confirm), pack-level bulk intake | M | 4 |
| 6 | backend-engineer | AI draft by station or pack with per-type prompt and exclude list, provenance parameter | M | 4 |
| 7 | ui-ux-designer | TOEIC picture, pack tile, pack strip for many packs, admin pack page specs, `VOCABULARY_UI_SPEC.md` | M | 0 |
| 8 | frontend-engineer | Hub tiles from API, pack picker page, journey by pack (strip, station chips, redirects, no placeholders outside IELTS), i18n, tests | L | 3, 7 |
| 9 | frontend-engineer | Admin types, packs, stations and words UI, distribute dialog, AI draft, warnings, i18n, tests | L | 4, 5, 6 |
| 10 | qa-engineer | Backend and frontend suites per section 12; IELTS regression | M | 3 to 9 |
| 11 | Main/content owner | Draft, review and publish pack content | L, ongoing | 6, 9 |
| 12 | code-reviewer, architecture-reviewer | Independent review | M | 8, 9 |

Tasks 3 and 4 can run in parallel (small shared touch points: `DeckStepService`, `TopicWordService`). Frontend 8 and 9 can start against the agreed contract.

## 15. Decisions for the PO (recommended defaults)

1. Confirm the hierarchy: Type > Pack > Topic (station) > Words, and that the current IELTS content becomes three IELTS packs (Basic, Fundamental, Advanced) with the same topics and learner progress. Default: yes.
2. Is a topic one reusable item that several packs use, each pack with its own words (for example "Food" in the 50 pack and in the 200 pack), or should each pack have its own separate topics? Default: reusable, with the option to rename it inside one pack.
3. May the same word appear in more than one pack or type (each learner still has one review history for it)? Default: yes, but only once inside a pack.
4. Which packs and how big are the stations? Default: Conversation 50, 100, 200, 300, 500, 1000 and TOEIC 200, 500, 1000 as in section 11, with about 10 to 30 words per topic (50 words is about 5 topics, 1000 words about 30), words split evenly by the admin helper.
5. Pack picker: always show the pack tiles after choosing a type (IELTS then shows three tiles instead of opening the map directly)? Default: yes; the old IELTS link opens the learner's current pack. Decided 2026-12-21: no, the type opens its journey directly (pack practised last, else the first).
6. Progress and editing: is it OK that a pack's percent can change after admin edits, and that the type percent counts all steps of all packs (big packs weigh more)? Default: yes; the admin sees how many learners have started before changing a live pack.
7. Does the Conversation type include short phrases ("How are you?") as well as single words? Default: yes, marked as phrases; we test games and spelling with a few first.
8. Content and visibility: AI-drafted, admin-reviewed words only (no copied word lists unless you confirm the licence); a type shows "Coming soon" automatically until its first pack has content; admin may create new types (generic picture until a designer draws one). Default: yes to all.

## Approval history

| Date | Change | Approved by |
|---|---|---|
| 2026-12-19 | Initial DRAFT (station = pack) by the architect agent | Superseded same day |
| 2026-12-19 | Revised DRAFT: Type > Pack > Topic station > Words, per the PO correction | PO approved the defaults of section 15 (2026-12-19); schema tasks 1 and 2 implemented, see `docs/database/SCHEMA.md` section 27 |
