# Vocabulary Learning Domain

Status: DRAFT (nothing here is approved; every "Recommendation" is a proposal for the PO)

Scope of this document: Vocabulary Learning, Vocabulary Practice Games and the Listening Spelling and Numbers Lab, plus the delivery plan "Vocabulary Track" (VT-1..VT-5). Technical design lives in `docs/architecture/VOCABULARY_ARCHITECTURE.md` (written in parallel by the architect; this document makes no technology decisions). Gamification mechanics shared with other domains are referenced from `docs/features/gamification.md`.

Legend: **[MVP]** first release of the track, **[Later]** deferred, **[REC]** recommendation not yet decided, **[ASM]** assumption, **[PO]** decision needed (see section 14).

## 0. Context and starting point

- PO (2026-12-08) paused Phase 2 Sprints 10 (Writing / AI evaluation) and 11 (Speaking recording) and asked for this track first. Previously `PHASE_2_REQUIREMENTS.md` listed vocabulary, flashcards and games as "out of scope for Phase 2". This track therefore supersedes that exclusion by PO direction. **[ASM]** The PO instruction in chat is sufficient; the Phase 2 documents should be amended after this spec is reviewed (reported, not changed here).
- What exists today (verified by inspection, front end only): the home page hero slides "flashcards" and "games" and the panel "Learn smarter with flashcards and games" (Word Match, Spell It, Sentence Builder, Speed Quiz, weekly XP leaderboard) are all marked "Coming soon" with no working pages (`heroSlides.ts`, `FEATURE_CATALOG.md` notes 2026-11-29/30). The Dashboard "vocabulary" block shows sample data. `GET /api/v1/progress/summary` already returns a study streak (`current`, `longest`) and study time per day (`frontend/src/api/progress.ts`); the first release should reuse this streak concept rather than create a second one (see GAM-21).
- Existing product decisions that apply: plans FREE / PLUS / PREMIUM with monthly quotas (ADR-018, DRAFT); Fluent Emoji icons and Recharts with text summaries and reduced-motion support (ADR-013, Accepted); UI languages en and vi (`LOCALIZATION.md`); the Listening and Reading players (Sprints 8-9) and their results pages.
- Games named on the home page (Word Match, Spell It, Sentence Builder, Speed Quiz) are already promised to visitors. This spec maps them: Word Match = GAM-02, Spell It = GAM-04, Sentence Builder = GAM-05 (cloze, [Later] for a reorder-the-words variant), Speed Quiz = GAM-08. **[PO]** keep or rename the promised games and the weekly leaderboard promise (leaderboard is [Later], see GAM-25).

## 1. Learning science basis

Claims are kept modest; these are widely accepted findings in language-learning research, not guarantees of score gains.

| ID | Method | What it is | Why included | Release |
|---|---|---|---|---|
| VOC-01 | Spaced repetition | A word is shown again after growing intervals, sooner if forgotten | Memory lasts longer when reviews are spread out than when crammed | [MVP] |
| VOC-02 | Retrieval practice (active recall) | The learner produces the answer (types or recalls first, then checks) instead of only recognising it | Recalling is a stronger memory builder than re-reading | [MVP] |
| VOC-03 | Interleaving | Mixing topics, word types and activities in a session | Improves discrimination between similar words; avoids "blocked" cramming | [MVP] light (review queue mixes topics); [Later] tuned |
| VOC-04 | Contextual learning | Example sentences, collocations, word families, IELTS topic grouping | IELTS tests words in context (Reading, Listening, Writing), not in isolation | [MVP] |
| VOC-05 | Dual coding | Word plus an image and/or audio | Two memory routes; helps concrete nouns | [Later] images (only where licensed/original); audio [MVP] |
| VOC-06 | Pronunciation | IPA plus audio (British default, other accents [Later]) | Needed for Listening and Speaking recognition | [MVP] |
| VOC-07 | Daily session design | Review first, then new words; capped new words; short sessions | Keeps load predictable and avoids review backlog | [MVP] |
| VOC-08 | Learn -> quick test -> review loop | New word is introduced, tested within the same session, then enters the SRS | Immediate retrieval after exposure strengthens first encoding | [MVP] |
| VOC-09 | Leech handling | A word failed repeatedly is flagged and treated differently | Prevents the learner wasting time on a card that is not working | [MVP] |
| VOC-10 | Self-rating | After seeing an answer: Again / Hard / Good / Easy | Lets the learner's own confidence tune the interval | [MVP] |
| VOC-11 | Mastery levels | New -> Learning -> Reviewing -> Mastered (names for UI to confirm) | Visible, explainable progress | [MVP] |
| VOC-12 | Learner goals | Daily target (words/minutes) and optional exam date | Gives pacing and a reason to return | [MVP] daily target; [Later] exam-date pacing |

### Scheduler (VOC-13)
- **[REC]** Start with a simple, explainable scheduler: Leitner-style boxes (e.g. 5 boxes with intervals 1, 2, 4, 8, 16 days; a correct answer moves up one box, "Again" returns to box 1, "Hard" stays, "Easy" jumps two boxes). Reason: easy to test, easy to explain to learners and to QA, deterministic. SM-2 is an acceptable alternative (per-word ease factor); FSRS is a **[Later]** option once enough review history exists and the PO wants better efficiency. Interval values above are a proposal and configurable by admin or config, not hard-coded business rules. **[PO]**
- Acceptance: for a fixed fixture of rating sequences the next due date matches the documented table exactly (deterministic, unit-testable); due dates are computed on the Vietnam calendar day (Asia/Ho_Chi_Minh, as ADR-018) **[ASM]**.
- The scheduler algorithm must be replaceable without losing review history (history stores the learner rating and time, not only the next date). Architect to confirm.

### Words to review (practice) [MVP]
A word needs review when it is not suspended and its `due_on` day has come: either its SRS interval ended (a learned word comes back by itself, at most 16 days after its last good review) or it was missed at the end of a practice round (set due today). Finishing a round of deck-style practice (own words) reports each own word to `POST /vocabulary/practice-results`: right on a word that needs review makes it learned again, missed puts it back to review today. The vocabulary banner starts practice of these words (`/practice/flashcards?source=review`), the "Your words" card starts practice of all own words (`?source=mine`), and the "Past mistakes" card on the practice hub shows the count and opens the list (`/dashboard/practice/vocabulary/review`). Everything is stored in `user_words`/`vocab_reviews`, so it survives logout.

### Daily session design (VOC-14) [MVP]
- Session order: due reviews first, then new words, with a quick test of the new words at the end of the learn step.
- **[REC]** Defaults: 10 new words per day (learner may choose 5/10/15/20), review cap per session 30 cards with "continue" option, so a long absence never shows a wall of hundreds of cards. Overdue backlog is shown oldest-first and rate-limited; no punishment for missed days.
- Session length target 5-10 minutes; the learner can stop at any card and progress is saved after each card.
- Acceptance: with 50 due cards and a 10-new-word target the session offers reviews first (up to the cap), then new words only after due reviews of the session are done; ending early keeps every answered card recorded.

### Leech handling (VOC-15) [MVP]
- **[REC]** A word failed (rated Again / answered wrong) 5 times is marked "difficult". It appears in "My difficult words", is offered a different presentation (example sentence plus typing recall plus a hint) and is not suspended silently. The learner may un-flag or suspend it.
- Acceptance: after the configured failure count the word is flagged exactly once and shows in the difficult list; resolving it (3 consecutive correct) removes the flag **[ASM: 3]**.

## 2. Vocabulary content model (learner's view)

### 2.1 System word bank
- VOC-20 [MVP] Each system word entry: headword, part of speech (one entry per POS or sense), Vietnamese meaning, English definition, IPA, audio, 1-3 example sentences, collocations, synonyms, antonyms, word family, common mistakes (short note, e.g. confusable words), IELTS topic(s) (e.g. Education, Environment, Technology, Health, Work, Travel, Housing, Crime), level (CEFR B1-C1 and an indicative IELTS band range), optional image [Later].
- VOC-21 [MVP] Browse and search by topic, level, POS, text; entry detail page; "Save to my words" and "Add to deck".
- VOC-22 [ASM] Level labels (CEFR/band) are editorial judgements by the content author, not an official classification.
- Acceptance: a published entry shows every field that has content and hides empty fields; Vietnamese meaning is shown in the vi UI and optionally in en UI (learner setting) **[PO: bilingual display default]**.

### 2.2 User-saved words
- VOC-23 [MVP] Learner can save a system word, or add a custom word manually (word, meaning, optional example, optional note). Custom words are private to the learner.
- VOC-24 [MVP] Save from content: from the Reading passage and Listening transcript on the results/review screen of a finished attempt (the learner selects a word or phrase -> "Save"; the source attempt and question are remembered as context). Not available during an in-progress attempt (exam integrity, no distraction) **[REC]**.
- VOC-25 [Later] Save from mistakes (words in missed Listening answers / wrong gap-fill answers) as an offer on the results page.
- VOC-26 Duplicate handling [MVP]: the same headword + POS cannot be saved twice by one learner; saving again shows "already in your words" and offers to open it or add the new context/example to the existing entry. If a custom word matches a system word, offer to link it to the system entry (case-insensitive, trimmed comparison).
- Acceptance: saving a word already saved creates no second record and reports the existing one; saved words from an exam keep a link back to that attempt (hidden if the attempt is no longer available).
- Privacy: saved words are personal data of the learner; visible only to the owner and to ADMIN for support under existing admin permissions **[ASM]**.

### 2.3 Collections and decks
- VOC-27 [MVP] System decks (admin-curated, by topic or level) and personal decks (learner-created, name + words, a word may be in several decks). A learner "studies" a deck: its words enter the learn/review flow.
- VOC-28 [Later] Sharing personal decks between learners, public deck marketplace, user-generated public content. **[REC]** Not in MVP: moderation, abuse and licensing obligations. **[PO]**
- VOC-29 [MVP] Learning status per word per learner (New / Learning / Reviewing / Mastered / Difficult / Suspended).

#### 2.3a IELTS roadmap and stage practice (DRAFT, implemented 2026-12-17 at the user's request)

- The vocabulary page shows two groups: IELTS (a railway roadmap) and conversational ("coming soon", no content yet). Personal words and personal decks are two tabs below.
- The roadmap has three levels: Basic (band 3.0-4.5), Fundamental (5.0-6.0), Advanced (6.5-8.0). Every published system deck with words is a station of its level; all levels and stations are open, the order is a suggestion.
- A station is learned in sessions of 10 words in deck order (a last group under 5 words joins the previous session). A quiz of up to 20 random words follows every 3 sessions and the last one. A step opens when the one before it is finished; finished steps can be repeated and keep the best score. There is no pass mark.
- Sessions follow the flashcard rules (missed words come back, wrong answers cost hearts). A quiz asks each word once and costs no hearts.
- Progress is finished steps out of all steps, rounded down. Progress is stored per step number, so adding or removing words of a deck can move words between steps that are already finished.
- The page of a station shows its drawing in a round frame with the progress ring, its level next to the name and the number of words.
- Content: fixed topics, each with one station per level. Now 100 topics (300 stations, 3090 words: 25 per station in Education and Work, 10 in the others; part of speech, British IPA, Vietnamese meaning, English definition and 3 example sentences per word). Topics 13-100 (dataset v4, 2026-12-21) are the 100-station map's former "coming soon" list, in the same order. The gap-fill game uses any example that contains the word as written.
- Pictures of stations 13 to 100 are drawn ahead of their vocabulary (88 scenes, each with its own building per level, day and night). Every level of the map that has words shows them after its own stations, marked "coming soon" and not clickable; they do not count in the progress or the number of stations. Such a station opens once a topic with the matching slug has words: the slug is the English topic name in lower case with hyphens, without "of" and "&" (`food-nutrition`, `happiness-quality-life`); the full list is the keys in `frontend/src/features/practice/roadmap/stations/`. In development all 100 can be viewed at `/dev/ui/stations`.
- Open: content and grouping for conversational vocabulary; until then every published system deck counts as IELTS vocabulary.

### 2.4 Admin content authoring and QA
> Changed 2026-12-17 at the user's request (DRAFT), this replaces VOC-30 to VOC-32 below: topics are part of the system and only developers add them. Admins add, edit and delete the words of each topic, in a form or by editing the topic as JSON (the changes are listed before saving). Words are live at once, without a review status. Learners who saved a deleted word keep their own copy with its progress. CSV import and export were removed.

- VOC-30 [MVP] ADMIN can create, edit and bulk import entries by CSV (template provided; import preview with row errors; no partial publish of invalid rows; import can update existing rows by a stable key such as headword + POS + sense) and export CSV.
- VOC-31 [MVP] Review workflow per entry: DRAFT -> IN_REVIEW -> PUBLISHED -> ARCHIVED. Only PUBLISHED entries are visible to learners. Publishing requires mandatory fields (headword, POS, Vietnamese meaning, English definition, at least one example, topic). A second admin review step is **[REC]** for Vietnamese meanings (see section 14). Whether a distinct reviewer role exists is **[PO]**; ADMIN is the only back-office role today.
- VOC-32 [MVP] Archiving a word never deletes learners' progress; learners keep seeing their saved word with a note if it is no longer in the system bank **[REC]**.
- VOC-33 [MVP] Each entry records source/licence note (original / openly licensed + licence name) and author; import rejects rows missing it **[REC]**.
- Licensing **[REC]**: ORIGINAL authored content or openly licensed sources only. Wordlists such as the Academic Word List (AWL) and the General Service List, Oxford, Cambridge and Longman data, and dictionary definitions or audio must **not** be copied until licensing is verified (flagged "to verify": AWL licence terms for redistribution, any open dictionary licence such as Wiktionary CC BY-SA share-alike obligations). Word lists of single headwords may be non-copyrightable facts but the compilation/definitions may not be; legal check needed. **[PO]**
- Optional AI drafting [Later, REC]: admin may use an AI (the PO chose Google Gemini free tier for Writing AI) to draft examples/definitions; every draft needs human review before publish; only word content is sent, never learner data, accounts or saved-word lists. Not required for MVP. **[PO]**

## 3. Learning modes (learner)

| ID | Mode | Behaviour | Release |
|---|---|---|---|
| VOC-40 | Flashcards | Front shows word (and optionally audio); tap/space to flip; back shows meaning, IPA, example; rate Again/Hard/Good/Easy; audio button; keyboard shortcuts (Space flip, 1-4 rate) | [MVP] |
| VOC-41 | Daily Review | The SRS queue of due cards (VOC-13/14), shows count of due today, completion summary | [MVP] |
| VOC-42 | Learn New Words | Introduce N new words (card with meaning, example, audio), then a quick test of those words, then they enter SRS | [MVP] |
| VOC-43 | Quick Test | 5-10 questions on recent words (choice, then typed); results feed the scheduler | [MVP] |
| VOC-44 | Typing recall | Show meaning (or audio), learner types the word; spelling check with near-miss hint (one letter off = "almost") | [MVP] |
| VOC-45 | Topic study | Choose a topic or a system deck and study its words | [MVP] |
| VOC-46 | My difficult words | List and focused practice of leech words (VOC-15) | [MVP] |
| VOC-47 | Create custom flashcards | Personal words and decks feed all modes | [MVP] |

- States: loading, empty ("nothing due today, learn new words or play a game"), error with retry, offline note, completion summary (cards done, accuracy, next due).
- Acceptance (flashcards): rating a card persists immediately and the card does not return in the same session unless rated Again (re-queued after a few cards); closing the page mid-session loses no rated card; every control is reachable by keyboard; flip state and rating are announced to screen readers.

## 4. Practice games

Principle: games train the same learning methods as VOC modes and write results back into word progress (a correct answer in a game counts as a review at reduced weight **[REC]** so games cannot inflate mastery; mastery is only advanced by SRS/typed recall **[PO]**).

### 4.1 Game ranking

| ID | Game | Trains | Release |
|---|---|---|---|
| GAM-01 | Multiple choice (word <-> meaning, both directions) | Recognition, quick feedback | [MVP] |
| GAM-02 | Matching pairs (tiles: word with meaning/synonym) | Association, pace | [MVP] |
| GAM-04 | Type the word / Spelling bee (from definition or audio) | Retrieval, spelling, listening | [MVP] |
| GAM-05 | Cloze / fill the gap in an example sentence | Contextual use, collocation | [MVP] |
| GAM-06 | Synonym/antonym sort (drag or select into two groups) | Word relations | [Later] |
| GAM-07 | Word scramble (unscramble letters) | Spelling pattern | [Later] |
| GAM-08 | Speed round (timed multiple choice) | Fluency under time pressure | [Later] (after GAM-01 proves timer UX) |
| GAM-09 | Topic boss/challenge round (mixed questions from one topic, interleaved) | Interleaving, consolidation | [Later] |

**[REC]** MVP set = GAM-01, GAM-02, GAM-04, GAM-05: four games, all reusing one "question" and "round" structure, covering recognition, association, recall and context.

### 4.2 Common game rules (all MVP games)
- GAM-10 Round = 10 questions (5 for matching: 6 pairs) from the learner's own words or a chosen deck/topic, about 2-4 minutes; minimum words to start: 6 **[ASM]**; if fewer, the game offers system words from the chosen topic.
- GAM-11 Scoring [REC]: base points per correct answer, small bonus for speed only in timed rounds, no penalty below zero; accuracy % always shown. Difficulty: Easy (choice, no timer), Normal (typed from definition), Hard (typed from audio / timed). Timers are optional (off by default; [Later] for speed round). A "no timer" setting must exist for accessibility.
- GAM-12 Feedback: after each answer show correct/incorrect with text and icon (never colour only), the correct answer and one example; wrong words are queued again at round end ("retry missed").
- GAM-13 Results screen: score, accuracy, words missed (with "add to difficult/ study"), XP earned.
- GAM-14 Solo play first. Competitive modes are [Later].
- Accessibility: keyboard-only play (number keys for options, Enter to submit, Esc to pause); sound effects off by default or with a persistent toggle, sound never the only signal; respects `prefers-reduced-motion` (no flip/confetti animation); audio prompts have a text alternative (word shown) unless the game objective is listening (GAM-04 audio mode, SPL lab) **[ASM]**; touch targets sized for mobile web.
- Acceptance: in every MVP game a full round can be completed by keyboard only; each answer's correctness is visible without colour; reduced motion disables animations; a round of 10 produces a result record with count correct and duration; results update the involved words' counters.

## 5. Gamification integration

Shared mechanics are proposed in `gamification.md` (all PROPOSED). The smallest sufficient set for this track:

- GAM-20 [MVP] XP: points per completed review card, game round, and lesson step; daily XP cap per activity type **[REC]** to prevent farming (repeating the same easy round). Same XP ledger is reusable for exams later.
- GAM-21 [MVP] Daily streak: a day counts when the learner completes a "daily goal" (e.g. ≥ 5 reviews or one game round or one lab session; threshold **[PO]**). Reuse the existing study streak concept from progress (`streak.current/longest`) so the learner sees one streak. **[PO]** whether the existing time-based streak is redefined or a vocabulary streak is separate.
- GAM-22 [MVP, REC] Streak freeze: the learner earns one freeze per 7-day streak (max 2 stored); a missed day uses a freeze automatically. Freezes cannot be bought with money. Streak reset on missed day is soft ("longest streak" is kept and displayed; message encouraging, not shaming).
- GAM-23 [MVP] Levels derived from total XP (thresholds configurable).
- GAM-24 [Later] Badges (first 50 words, 7-day streak, 100 spelled letters correct, etc.) and daily quests (e.g. "review 10 cards", "play one game", "finish one spelling drill"); small set (≤ 8 each) **[REC]**.
- GAM-25 [Later] Leaderboard: **[REC]** opt-in only, weekly XP, display name or avatar only (no real names), exclude suspended/ cheating accounts, show learner's own rank among a small cohort rather than global; fairness issue: heavy users and free-time differences; privacy issue: learners are minors or adults, displayed identity. XP caps and server-side scoring (no client-trusted score) are required before any leaderboard. **[PO]**
- Anti-patterns to avoid: punishing streak loss (no loss of XP/levels, no guilt copy), pay-to-win (paid plans never increase XP rate or buy streaks), dark patterns (fake urgency timers, forced sharing, notification spam, hidden opt-outs), rewarding speed over learning. Notifications/reminders are opt-in and not part of MVP **[ASM]**.
- Icons and charts follow ADR-013 (Fluent Emoji decorative by default, Recharts with text summary).
- Acceptance: XP awarded once per completed activity (idempotent on retry/double submit); the streak day boundary uses Vietnam calendar day; a freeze is consumed only when a day is missed and available; no code path reduces XP or level.

## 6. Listening Spelling and Numbers Lab

Purpose: train what IELTS Listening Part 1 typically tests: spelled names, addresses, phone numbers, dates, emails. Practice only; not an official test or score.

### 6.1 Drill categories

| ID | Category | Content examples | Release |
|---|---|---|---|
| SPL-01 | Alphabet and confusable letters | Letter names; pairs A/E/I, B/D/P/T/V, F/S, M/N, G/J, C/S, Q/U/W, Z (UK "zed" vs US "zee") | [MVP] |
| SPL-02 | Spelling names | First and last names, diverse and original pool (English, Irish, Welsh, South Asian, East Asian, European, etc.), spelled letter by letter with "double L" patterns | [MVP] |
| SPL-03 | Phone numbers | Digit grouping per UK / AU / US / VN-international style, "double seven", "triple five", "oh" vs "zero", mobile vs landline formats | [MVP] |
| SPL-04 | Addresses | House/flat number, street name (spelled when unusual), town, postcode in UK (e.g. `SW1A 2AA` shape), AU (4 digits), US (ZIP 5 digit) formats. Use invented/ non-real addresses | [MVP] |
| SPL-05 | Dates and times | "the twenty-second of March", "quarter past", "half seven" | [Later] (after MVP lab) |
| SPL-06 | Emails and web addresses | "dot", "at", "hyphen", "underscore", "slash", "dash", mixed letters/digits | [Later] |
| SPL-07 | Money and measurements | "fifteen pounds fifty", "two point five kilos" | [Later, optional] |

**[ASM]** The Part 1 form conventions above reflect the common Academic and General Training format; exact frequency of each item type was not verified against official materials.

### 6.2 Core flow (SPL-10) [MVP]
1. Learner picks a category and difficulty (or "recommended for me").
2. Audio plays; learner types the answer into an input.
3. Submit -> immediate result: correct/incorrect, the correct answer, per-character diff, option to replay at slow speed.
4. Next item; the session ends after N items with a summary and weak spots.

- SPL-11 Plays: training mode = unlimited replays; **test-simulation mode = 1 play** (2 for the early levels) mirroring the real test ("you will hear the recording once"); setting stored per mode, not chosen ad hoc **[REC]**.
- SPL-12 Speed control: normal, slow (e.g. 0.75x) and "letter-by-letter" ; speed control is available in training and hidden in simulation.
- SPL-13 Accents **[REC]**: British default, plus Australian and American as available; other accents (Indian, Canadian, NZ) [Later]. What is possible depends on audio production (6.5).
- SPL-14 Difficulty ladder: L1 slow, letter-by-letter, isolated items -> L2 normal speed isolated -> L3 in a short sentence ("It's Wright, W-R-I-G-H-T") -> L4 natural speed with fillers and self-corrections ("Sorry, that's 17, not 70" / "no, double-M") as in real recordings. **[ASM]** Ladder is editorial; the learner progresses after e.g. 80% over 10 items on a level (threshold **[PO]**, REC 80%).
- SPL-15 Session length: 10 items (about 5 minutes); learner may choose 5 / 10 / 20. Daily goal counts completed lab sessions toward the daily goal (GAM-21).

### 6.3 Answer validation (SPL-20) [MVP]
- Normalisation: case-insensitive; leading/trailing spaces trimmed; internal spaces ignored for spelling and number answers (`07700 900123` = `07700900123`); hyphens in phone numbers and postcode spaces optional; typographic dashes treated as hyphens.
- Digits vs words: digits are the expected form for numbers ("7" accepted; "seven" accepted as a variant in names/dates only where the test would accept it **[ASM]**). "oh" and "zero" both are heard; the answer is `0` (the learner may type `O` for a number field -> marked wrong with hint "type the digit 0", **[REC]** lenient first attempts for beginners via setting). Double/triple expansion: "double seven" = `77`.
- Accepted variants per item are defined in the generated item (e.g. `Mc Donald` vs `McDonald` listed, hyphenated surnames with/without hyphen **[ASM]**), configurable by admin for the item pool.
- Scoring: all-or-nothing per item for the score (consistent with IELTS marking, where one wrong letter makes the answer wrong), **plus** character-level diff for feedback and per-character accuracy for analytics. Partial credit is feedback only, not score. **[REC]** **[PO]**
- Diff display: wrong/missing/extra characters shown with text markers (underline/brackets and "wrong" labels), not colour alone; screen reader reads "position 3: you typed E, expected I".
- SPL-21 Acceptance: for a table of (expected, input) pairs, including case, spaces, hyphens, double/triple, "oh" vs "0", postcode spacing, the validator result matches the documented table; the same validator rules are applied to every item and shown in the lab's help text.

### 6.4 Weak-letter / weak-digit tracking and adaptive practice
- SPL-30 [MVP-lite] Record every typed answer's mismatches as (expected char, typed char) pairs per learner (aggregated counts, no raw typed text beyond the session item).
- SPL-31 [Later, VT-5] "Your confusions" panel: top confusable pairs (e.g. B/V 6 times, 13/30 4 times) with accuracy trend; "Practice my weak spots" generates items biased toward those pairs (e.g. 50% weak items, 50% mixed) **[REC]**.
- Acceptance (VT-5): after a controlled set of answers with repeated B->V errors, the next adaptive session contains at least the configured share of B/V items; the panel text summary is accessible.

### 6.5 Real-test simulation mode (SPL-40)
- [MVP in VT-4 as a simple form, REC] A mock Part 1 form (Name, Address, Phone, Postcode, optionally date/email) with one continuous generated recording (a short conversation, original script generated from templates and pools), same answer-input behaviour as the Listening player (inline text inputs with the same normalisation as the Listening scoring, same 1-play rule, autosave if the player's autosave is reused), review/feedback after submit.
- **[ASM]** The final decision to reuse the Sprint 8 player components vs a lightweight page is for the architect; product requirement is only the same input behaviour and the same visible rules (1 play, no pause) so learners get a realistic feel.
- SPL-41 [Later] Integration with the Listening player/results: when a learner misses form-completion items (spelling/number answers) in a real attempt, the results page offers a relevant drill ("Practice spelling names"); this is a link plus pre-selected category, not an automated assignment. Needs the question type tag from Sprint 7 question bank (verify existing tagging **[unverified]**).

### 6.5a Practice-area spelling games
- The Practice hub's spelling card opens `/dashboard/practice/spelling`: a list of 7 games (the 6 lab categories + weak spots), an overview per game (level, accent, item count, own stats and history) and a full-screen play page (`/practice/spelling/:id`) in the flashcard shell, with correct/wrong/done sounds and a results page.
- It reuses the lab backend and logic. Extra recorded data: per-item hint use (`assisted`) and response time, summarised as hints used, total and average time, best streak; `GET /vocabulary/spelling/stats` feeds the list. The list has six game cards (own picture, explanation and last result); there is no weak-spots game. Wrong items are filed under the learner's mistakes (`spell_mistakes`), shown in a "Spelling mistakes" section of the Past mistakes page with a Practise button, and counted in the red badge. The old lab pages in the Vocabulary tab are unchanged and are to be removed later.

### 6.6 Content generation and audio (product level)
- SPL-50 [MVP] All items are generated from rules and original pools (names, streets, towns, formats). No copyrighted recordings or real people's names with identifiable details; the pool must not produce real existing phone numbers (use ranges reserved for fiction, e.g. Ofcom drama numbers in the UK; AU/US fictional ranges) **[REC; to verify exact ranges]**.
- SPL-51 Pool quality: admin can review the pool and disable names/streets (offensive or accidentally real); a sample "preview 20 generated items" before publishing a pool version **[MVP, REC]**.
- SPL-52 Audio options (decision for the architect; product trade-off): (a) browser speech synthesis: no storage, instant, infinite variety, but voice quality, accents, speed handling and letter pronunciation vary by browser/OS/device and cannot be QA'd or guaranteed (risky for letter names like "zed", "double"); (b) pre-generated audio files (from a licensed/commercial TTS or recorded by a human): consistent and QA-able, accents chosen, but finite pool, storage and generation cost, licensing check for TTS output reuse; (c) hybrid: pre-generate atoms (letters, digits, common names) and assemble, risks unnatural rhythm. **[REC]** pre-generated audio for letters/digits and phrases for MVP quality; speech synthesis only as a documented fallback. **[PO]**
- SPL-53 Minimum browser/device: audio must work in current Chrome, Edge, Safari (macOS and iOS) and Firefox **[ASM]**; iOS requires a user tap before first playback (the UI must have an explicit "Play" button, no autoplay).
- Accessibility for deaf/hard-of-hearing: listening drills are inherently audio; provide a "show transcript after answering" always, and a setting to practise spelling via text-only mode (counts toward vocabulary goals but not toward the Listening lab skill statistics) **[REC]**.

## 7. Monetization and access

The following user decisions were recorded on 2026-12-11. This feature document remains DRAFT pending its formal approval process.

- Monthly IELTS exam quotas remain as defined in ADR-018.
- FREE receives five shared hearts per Vietnam-local day, with no rollover. Spend one heart for an SRS review rated “Again” or an incorrect vocabulary practice/game answer; do not spend hearts when starting a session, answering correctly, or taking an IELTS exam.
- PLUS and PREMIUM have unlimited hearts for vocabulary review, practice, and games.
- The new shared heart quota replaces the prior proposed FREE game and spelling-lab session-start caps; it does not add another daily session-start limit.
- Enforce heart spending server-side and atomically with the review or answer it applies to. Show the remaining balance and reset time, and provide clear feedback when a chargeable action cannot proceed.

Zero-balance behavior (user decision 2026-12-13): when a FREE learner has no hearts remaining, vocabulary practice is blocked for the rest of the Vietnam-local day. Starting a game or spelling session, answering in an active game or spelling session (correct answers included), and every review event are refused with `hearts_exhausted` without persisting anything; read endpoints and already stored answers (idempotent replays) still work. A Match Pairs board submitted with any incorrect pair counts as one incorrect answer event, consistent with the current server-side round model. Hearts refill only at Vietnam-local midnight; a "practice to restore hearts" mechanic is a future feature.

### 7.1 Heart restoration: "practice to restore" (DRAFT proposal, 2026-12-15)

Status: DRAFT. Proposed by the assistant on 2026-12-15 and **not approved**; every number below is an ASSUMPTION for the Product Owner to confirm. It replaces the placeholder "practice to restore hearts" mentioned in section 7 and in ADR-020. Nothing here is implemented.

**Problem.** A FREE learner at zero hearts is blocked until Vietnam-local midnight and can only wait. The aim is a way back that is itself learning, hard to farm, and keeps unlimited hearts as the paid benefit.

**Scope.** FREE only. PLUS and PREMIUM never run out and see no restore control. Exam quotas (ADR-018) are untouched. Midnight refill to the daily limit stays as it is.

**Rules (assumptions in brackets)**

| ID | Requirement |
|---|---|
| HRT-01 | A FREE learner with fewer hearts than the daily limit can start a *restore session*, including at zero hearts. Starting and answering a restore session never spends a heart and is not blocked by `hearts_exhausted`. |
| HRT-02 | A restore session has [8] items chosen by the server from the learner's own past mistakes: SRS reviews rated "Again", spelling items answered wrong, and game answers answered wrong. Most recently missed first, one item per word or spelling item. |
| HRT-03 | The server grades every answer. The client never reports a score. The key of an item is revealed only after that item is answered, as in games. |
| HRT-04 | A session scoring at least [80%] awards [+1] heart. A lower score awards nothing. The balance never exceeds the daily limit (5 for FREE). |
| HRT-05 | At most [3] hearts per Vietnam-local day can be restored this way. The count is kept apart from `used_count` of `daily_heart_usages`. |
| HRT-06 | A session awards at most once. Re-sending answers or re-submitting a finished session returns the stored result and awards nothing more. Only one open restore session per learner; starting again returns it. A session expires after [30 minutes] unfinished and awards nothing. |
| HRT-07 | Time regeneration (per Product Owner feedback 2026-12-15, a visible countdown requires it): a FREE learner below the daily limit regains [+1] heart every [60 minutes] counted from the moment the balance first dropped below the limit (or from the last regained heart), up to the daily limit. It runs alongside restore sessions and is the only way back for a learner with fewer than [4] eligible mistakes or with no restores left today. |
| HRT-10 | Starting a restore session goes straight to the play page through a loading screen; there is no overview page in between (UI spec section 12). |
| HRT-11 | Every regained heart, by a restore session or by time, is announced with a notice (UI spec section 12.4). |
| HRT-12 | The hearts window shows a live countdown to the next regained heart and the time of the full midnight refill (UI spec section 12.2). The server provides `next_heart_at`; the client never computes regeneration on its own. |
| HRT-08 | Restore sessions give no XP, no quest progress and no leaderboard points, and do not count towards badges, so they cannot be farmed for rewards. |
| HRT-09 | Mistakes remain in their own pools: answering one correctly in a restore session does not clear it from the spelling mistake list or change SRS state (open question 2). |

**Implementation notes (2026-12-15, user-approved, still DRAFT; differences from the rules above).**
- A restore session is a normal game session (`POST /vocabulary/games` with `restore: true`, `purpose HEART_RESTORE`), not a separate endpoint family; the API sketch above is superseded by `API_CONTRACT.md` ("Heart restoration"). Items are the existing game rounds (multiple choice, typing or cloze, picked at random per session; Match Pairs is never used).
- HRT-02: items are picked at random from the mistake pool (not most-recent-first). Spelling mistakes are NOT used (they need audio): known limit. The pool is words whose latest review is AGAIN plus words answered wrong in game rounds.
- With fewer than 8 usable mistake words (minimum 4) the session has fewer rounds and `need_correct = ceil(rounds x 80%)`; `hearts.restore.need_correct` (7) describes a full session.
- HRT-09 holds: restore sessions do not touch word counters or SRS state, and their wrong words are not added to the review list (user decision 2026-12-15). The review list is: learned words due by the SRS schedule, plus words missed in normal practice (flashcards, games), which become due today.

**Learner flow** (screens and states are designed in `docs/design-system/VOCABULARY_UI_SPEC.md` section 12)
1. At zero hearts (or any time below the limit) the hearts window and the blocked-state message show **Practice to restore hearts** with the hearts it can still give today, and a countdown to the next regained heart.
2. The button opens the restore session directly: a loading screen while the server prepares it, then 8 questions in the existing question styles (choice, typing for spelling items), one per screen, with the usual correct/incorrect feedback and no heart UI changes during the session.
3. The result screen states the score, the hearts won (or "Score 80% or more to win a heart") and the new balance, then offers **Try again** (a new session) while restores remain today, or **Back to practice**.
4. With nothing eligible (new learner, or daily restores used) the control explains the time-based trickle and shows when the next heart arrives.

**API sketch (to be added to `API_CONTRACT.md` when approved)**
- `GET /api/v1/me/plan`: `hearts` gains `next_heart_at` (ISO time of the next time-regenerated heart, null when full or unlimited) and `restore: { available, restored_today, restore_cap }` (null for unlimited plans).
- `POST /api/v1/vocabulary/heart-restore/sessions`: starts or returns the open session; 201 with items without keys; 422 `not_needed` when the balance is full; 422 `no_mistakes` handled as the trickle case; 403 for non-FREE plans.
- `POST /api/v1/vocabulary/heart-restore/sessions/{id}/answer`: body `{ position, response }`; returns correctness and the key of that item; idempotent on `position`.
- `POST /api/v1/vocabulary/heart-restore/sessions/{id}/finish`: grades, awards at most once, returns `{ score_pct, hearts_awarded, hearts }`.
- Throttling follows the other session answer endpoints. Heart awards run in one transaction under the user row lock, as `chargeHeart` does.

**Data sketch (to be designed by the database engineer if approved).** A restore-session table with its items and answers, plus a per-day restored count (a new column or table, not `used_count`). The trickle needs the time the balance last changed.

**Edge cases.** Midnight passing during a session: the award applies to the day of the finish request. A learner who upgrades to PLUS mid-session: the session ends with no award. A learner downgraded to FREE keeps no stored trickle. Offline or lost connection: unfinished sessions simply expire.

**Acceptance (testable)**
- A FREE learner at 0 hearts can start and answer a restore session; a game or review request in the same moment still returns `hearts_exhausted`.
- Scoring 80% or more on a restore session adds exactly one heart; repeating the finish call adds none.
- No more than 3 hearts are restored in one local day by sessions; the balance never exceeds 5.
- A learner with too few mistakes receives the time-based heart and no session is offered.
- PLUS and PREMIUM learners cannot start a restore session.
- Restore sessions add no XP, quest progress, badge progress or leaderboard points.

**Open questions and decisions needed (Product Owner)**
1. Confirm or change the numbers: 8 items, 80%, +1 heart per success, 3 per day, 60-minute trickle, 4 minimum mistakes, 30-minute expiry.
2. Should a correct answer in a restore session clear the mistake from its own list (it would make restoring also fix the weak spots), or leave it alone (assumed)?
3. Keep the midnight refill to the full limit (assumed) or move to a pure regeneration model?
4. (Answered by feedback 2026-12-15: the countdown implies time regeneration, now HRT-07.) Confirm the 60-minute step, and whether the timer starts when the balance first drops or only at zero hearts.
5. Should games' answers count as mistakes for the pool? Spelling mistakes have their own list (`spell_mistakes`) and "Again" reviews are stored in `vocab_reviews`; whether game round answers can be queried as mistakes still needs a technical check.
6. ADR-020 must be updated by the Product Owner's approval process; this section does not change its status.

## 8. Analytics, privacy, accessibility, i18n, offline

### 8.1 Analytics hooks (feeds `learning-analytics.md`)
- VOC-60 [MVP] Per learner: words by mastery level, words learned this week, reviews done, retention rate (share of reviews rated Good/Easy among due reviews), streak, time spent, accuracy per game and per lab category.
- VOC-61 [Later] Per letter/digit accuracy and confusion pairs (SPL-31); weak topics; simple progress charts (Recharts per ADR-013, text summary).
- VOC-62 Admin [MVP-lite]: counts of published words, entries by status and topic, words most failed (content quality signal), lab sessions per category.
- Definition note: "retention rate" and "mastered" definitions must be fixed in the spec before charts are built (REC: mastered = box 5 with ≥ 2 consecutive correct) **[PO]**.

### 8.2 Privacy
- Saved words, review history, spelling errors and mistake patterns are personal data. They are visible only to the learner (and ADMIN for support) and deleted/exported with the account under the project's data policy **[ASM]**.
- No learner data (identity, saved words, answers, progress) is sent to external AI or TTS services; only generic word/script content authored by admin. Applies to Gemini drafting and any TTS used to produce lab audio.
- Logs must not contain typed answers or saved word lists (logging rules).

### 8.3 Accessibility (WCAG-minded)
Keyboard-complete flows; visible focus; screen reader labels and live-region feedback; no colour-only feedback (icon + text); respects reduced motion; adjustable text size via browser zoom; audio alternatives as in 4.2 and 6.6; sufficient contrast in light/dark themes.

### 8.4 Localisation
- UI strings in en and vi (`LOCALIZATION.md`); system vocabulary content is bilingual by data (English definition + Vietnamese meaning). Lab prompts are English audio regardless of UI language. Numbers/dates in the lab are English-format on purpose (not localised).
- Localisation of the UI is not implemented in the project yet (CLAUDE.md baseline); the front end currently ships i18n message files (`frontend/src/i18n/messages/en.ts`, `vi.ts`) **[verified by file listing only]**; this track must add both languages for every string.

### 8.5 Offline tolerance
- MVP: **not required**. Behaviour on connection loss: the session shows a clear error, already-answered cards are saved as they happen (VOC-40 acceptance), unsent answers retry. **[REC]** Caching the session queue and syncing later is [Later] (PWA/mobile), because it adds conflict handling for the scheduler. **[PO]**

## 9. Roles and permissions

| Role | Capabilities |
|---|---|
| Visitor | Marketing pages only (existing "Coming soon" slides must be updated when features ship) |
| Learner (signed in) | Browse bank, save words, study, play, lab, own progress; own data only |
| Admin | Author/import/review/publish word bank, lab pool versions, view aggregate stats; cannot see other learners' answers beyond support needs **[ASM]** |

## 10. Delivery plan: Vocabulary Track (VT-1..VT-5)

Team: Laravel + React developers and one PO; each phase 1-2 weeks; each phase ends with PO review; dates are not committed. Estimates are **[ASM]** and exclude QA sign-off time.

### Ordering and the pause
- Sprints 10 (Writing practice with AI evaluation using Gemini) and 11 (Speaking recording) are **PAUSED** by PO decision 2026-12-08. Partial Speaking schema/recorder code was parked outside the repository at `C:\Users\a5150405\AppData\Local\Temp\claude\parked-speaking` and is not part of this track. Sprints 12-14 depend on 10-11 and are also delayed; the PO should re-plan them after VT-3.
- Interaction later: shared pieces (XP/streak, audio playback, analytics) should not be duplicated when Writing/Speaking resume; Speaking recording and Writing AI do not block or use anything built here. Gemini usage for vocabulary (optional drafting) would reuse the same configuration approach only if the PO re-approves it.
- Common dependencies: Phase 1 baseline (auth, admin back office, customer dashboard, entitlements); Sprint 7 media assets and question bank only if reused (audio storage, question-type tags); Sprints 8-9 players for SPL-40/41. Reorder note: the recommended order is kept, with one option: if the PO considers the Lab the most valuable, VT-4 can move before VT-3 because it needs only an XP stub, at the cost of a thinner game/gamification launch **[PO]**.

### VT-1: Content model, admin import, word bank browse and save (1.5-2 weeks)
- Objective: a published word bank learners can browse and save from.
- Scope: VOC-20..VOC-23, VOC-26, VOC-27 (system decks, personal deck basics), VOC-29, VOC-30..VOC-33; Vietnamese/English fields; topic and level taxonomy; admin CSV import/export with preview, review status and publish; learner pages "Word bank" (browse/search/filter/detail) and "My words" (list, status, add/edit custom word).
- Admin workflow: import CSV -> fix errors -> review -> publish/archive. Student workflow: browse -> save -> organise into decks.
- Dependencies: Phase 1 baseline only; content ready: **seed set of about 100-200 original words** needed for acceptance (PO/content owner action) **[PO]**.
- Acceptance: import of a valid CSV creates DRAFT entries, an invalid row is reported with line number and nothing from invalid rows is published; only PUBLISHED visible to learners; saving a duplicate is rejected with link to existing; custom words are private; en/vi strings complete; keyboard and screen reader basics pass.
- Risks: content licensing/quality (largest risk); taxonomy churn. Deferred: save from exams, images, AI drafting, sharing.

### VT-2: SRS flashcards, daily review, progress (1.5-2 weeks)
- Objective: the daily learning loop works.
- Scope: VOC-01, 02, 07, 08, 10, 11, 13..15, 40..47 (except games), learner daily goal (VOC-12), progress panel (VOC-60 basics), Dashboard vocabulary block switched from sample to real data; "Save word" from Reading passage/Listening transcript on the results view (VOC-24) if the review view allows text selection **[unverified; fits VT-2 or VT-5]**.
- Acceptance: scheduler fixture tests pass (VOC-13 AC); daily session ordering AC; leech AC; a rating is persisted per card; session recoverable after refresh; due count correct at the Vietnam day boundary.
- Dependencies: VT-1. Risks: scheduler edge cases (timezone, backlog), UX of rating. Deferred: FSRS, exam-date pacing, notifications, offline.

### VT-3: First games, XP, streak (1-2 weeks)
- Objective: motivation layer on top of real learning data.
- Scope: GAM-01, 02, 04 (typed from definition; audio variant when VT-1 audio exists), 05; GAM-10..14, GAM-20..23; results screens; reuse/merge existing study streak (GAM-21 decision); update home hero slides from "Coming soon" to live only for shipped games; `gamification.md` updated minimally (see section 12).
- Acceptance: GAM section ACs; XP idempotency; streak day boundary and freeze rule tests; game results update word counters but not mastery directly (per 4 principle) **[REC]**.
- Dependencies: VT-2, [PO] on streak definition and leaderboard promise. Risks: XP abuse, scope creep (badges/quests/leaderboard deferred); accessibility of tile-matching.

### VT-4: Spelling and Numbers Lab MVP (2 weeks)
- Objective: delivered lab for letters, names, phone numbers, addresses with generated content and audio.
- Scope: SPL-01..04, SPL-10..15, SPL-20, SPL-21, SPL-30, SPL-40 (simple form simulation), SPL-50..53; admin pool management (names/streets/towns, disable, preview); lab results and daily-goal integration.
- Acceptance: SPL ACs; audio works in the browser matrix (SPL-53); validator table tests; all generated items reproduce from a seed for support (same item can be re-created) **[REC]**; no real phone numbers generated.
- Dependencies: VT-3 XP (stub acceptable), **audio approach decision [PO]** and the architect's design; audio licensing. Risks: TTS quality for letters/accents; audio storage/volume; the realism of the simulated form; generation correctness (digit grouping per country).
- Deferred: dates/times, email, money (SPL-05..07), more accents, adaptive practice, results integration.

### VT-5: Adaptive weak-spot practice, more games, integrations, analytics (2 weeks)
- Scope: SPL-05, 06 (as capacity allows), SPL-31, SPL-41, VOC-25, GAM-06..09 (select), GAM-24 badges/quests (small), VOC-61/62 analytics, review of leaderboard need (GAM-25 only if the PO approves).
- Acceptance: adaptive AC (6.4); results-page link from missed form-completion items; analytics definitions fixed (8.1).
- Risks: fit with Listening results model; data volume of confusion pairs.

### Explicitly deferred (beyond VT-5)
Shared/public decks, AI drafting, FSRS, offline/PWA, mobile app, native speech recognition/pronunciation scoring (Speaking domain), images, push/email reminders, video courses links, multiplayer.

## 11. Dependencies and risks (summary)

| Risk | Impact | Mitigation (proposal) |
|---|---|---|
| Content licensing (AWL, dictionary data) | Legal exposure | Original or openly licensed only; legal check before any list import |
| Vietnamese meaning quality | Learner trust | Second review by a bilingual reviewer before publish |
| Audio quality/consistency (TTS) | Lab credibility | Pre-generated, QA-sampled audio; fixed voice set |
| Content volume (seed words, pools) | Empty-feeling product | Define a minimum seed size (100-200 words, 6 topics) |
| Scope creep from gamification | Delay | Fixed MVP set (section 5) |
| Phase 2 documents say "out of scope" for vocabulary | Doc conflict | Reported; amend after PO review of this spec |
| Paused Sprints 10-11 delay the exam roadmap (Writing, Speaking, Full mock) | Schedule | PO re-plan after VT-3 |
| Players (Sprints 8-9) not designed for drills | Integration cost | Lightweight lab page first; reuse input behaviour only |

## 12. Documents impacted

- This document is the single product spec for the track. `gamification.md` is unchanged except for one reference line to section 5 of this document (see its "Related" line); mechanics stay PROPOSED.
- `FEATURE_CATALOG.md` may need rows for the Spelling and Numbers Lab and a status update when work starts (not changed here; main session to decide).

## 13. Acceptance summary for the track (testable)

1. A learner can browse the word bank, save a word and see it once (no duplicates).
2. A learner completes a daily review where due cards come before new words and scheduling matches the documented intervals.
3. A learner plays each MVP game by keyboard only and earns XP exactly once per round.
4. A missed day consumes a freeze when available; no XP or level is ever removed.
5. A learner completes a lab session for each MVP category; the validator marks answers per documented rules and shows a per-character diff.
6. In simulation mode the audio can be played once only (as configured) and the answers are saved and scored all-or-nothing.
7. No learner data is sent to external AI/TTS services (verified by review of integration points).
8. All new strings exist in en and vi.

## 14. Open questions and PO decisions

| # | Decision | Recommendation | Consequence |
|---|---|---|---|
| 1 | Content source and licensing (AWL, dictionaries) | Original authored plus openly licensed only; verify AWL/Wiktionary terms before use | Slower start, no legal risk; copying lists risks takedown |
| 2 | SRS algorithm | Leitner boxes first, SM-2 acceptable, FSRS later | Simple, testable; less efficient than FSRS |
| 3 | Audio approach and accents | Pre-generated audio, British default plus AU/US; browser speech only as fallback | Cost and storage; consistent quality; fixed pool |
| 4 | Free vs paid vocabulary limits | FREE has five shared hearts per Vietnam-local day; PLUS/PREMIUM have unlimited hearts. Exam quotas remain unchanged. | The heart policy was decided by the user; zero-balance handling and the Match Pairs board event assumption still need confirmation. |
| 5 | User-created content and sharing | Private only in MVP; sharing later | No moderation burden now |
| 6 | AI-assisted drafting (Gemini) | Optional, [Later], human review, only word content | Saves authoring time; privacy safe if limited |
| 7 | Leaderboards | Opt-in, weekly, later, after XP caps; reconsider the promise on the home page | Avoids fairness/privacy issues |
| 8 | Streak definition and freezes | One streak shared with existing progress; earned freezes, not purchasable | Must align with the existing study streak |
| 9 | Minimum browsers/devices for audio | Current Chrome/Edge/Firefox/Safari incl. iOS Safari; tap-to-play | Excludes old browsers |
| 10 | Vietnamese meaning review | Bilingual reviewer approval before publish | Adds a workflow step/role |
| 11 | Scoring in Lab: all-or-nothing vs partial | All-or-nothing score plus diff feedback | Matches real test; stricter on beginners (leniency setting optional) |
| 12 | VT order (Lab before games?) | Keep VT-1..VT-5 as proposed | Alternative gives Lab sooner |
| 13 | Do vocabulary/games count towards the existing daily "study" time? | Yes, unify with progress | Changes progress numbers |
| 14 | Name/policy for mastery and retention metrics | Define before charts | Avoid misleading analytics |
| 15 | Seed content size and owner | 100-200 words, 6 topics, authored by PO/content team | Blocks VT-1 acceptance |

Unverified items: IELTS Part 1 item frequency; fictional phone-number ranges; whether Sprint 7 question types are tagged to detect form-completion items; whether the Reading/Listening review screens support word selection; i18n coverage of the frontend.

### Practice with games (Practice hub, 2026-12-14)
- Pages under Practice: list of the four games (multiple choice, fill the gap, type the word, word match), one overview per game, a full-screen play page and a result page, laid out like the spelling practice. The old games pages in the Vocabulary tab are unchanged and are to be removed later.
- The word set is chosen on the overview: the learner's own words, the words that need review, or one deck (system or own). The old "topic" source is not offered here. XP, level and the daily quota are not shown for now (to be redesigned across all practice types); hearts still apply.
- Skip gives up a round (counts as wrong, answer shown). When a game ends, the learner's own words answered wrong become words to review, like after flashcard practice. The result page shows accuracy, time, average time per round, best run and the missed words.

## Related documents
- `docs/features/gamification.md`, `docs/features/monetization.md`, `docs/features/learning-analytics.md`, `docs/features/assessment.md`
- `docs/product/PHASE_2_ROADMAP.md`, `docs/product/PHASE_2_REQUIREMENTS.md`, `docs/product/LOCALIZATION.md`
- `docs/decisions/ADR-013`, `ADR-018`; `docs/architecture/VOCABULARY_ARCHITECTURE.md` (technical design)
