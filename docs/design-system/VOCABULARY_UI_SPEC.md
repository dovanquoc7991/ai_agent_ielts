# Vocabulary UI Redesign Spec (visual and motion)

Status: DRAFT (not approved; approval needs the Product Owner)
Owner: ui-ux-designer. Implementer: frontend-engineer. Date: 2026-12-08.
Scope: visual and motion redesign of the Vocabulary area only. No behaviour, API, data or i18n-key change.
Basis: reading of `frontend/src/features/vocabulary/*` (ReviewSession, GamesPage, GameRounds, XpStreakCard, VocabularyShared, vocabulary.css), `styles/tokens.css`, `components/ui/button.css`, `Emoji.tsx` and `emojiAssets.ts`, `features/home/play-learn.css`, `DESIGN_TOKENS.md`, ADR-009/013/017. I could not view rendered output; every value below is a recommendation to be tuned in the browser.

Everything marked "Recommendation" is a proposal, not a decision. The words "must" apply only to constraints already fixed by ADR-009 (no new dependency), ADR-013 (Fluent Emoji Flat, vendored via `Emoji.tsx`), ADR-017 (no third-party marks or assets) and `.claude/rules/frontend/accessibility.md`.

## 1. Diagnosis, principles and mood

Current state (as built): the area uses flat `Card`s, 1px borders, `vocab-nav__link` pills, a native `<progress>`, plain text rating buttons (`btn--secondary`), text-only XP/streak card, and one 160ms flip-in. Hierarchy is weak (everything is the same white box), there is almost no colour, no depth and almost no feedback on success. The home "Play and learn" panel already uses tinted tone-a (violet) / tone-b (teal) gradient cards: the Vocabulary area should look like the same family, but more playful.

Mood (recommendation): "bright study-arcade": rounded, generous, tactile, celebratory but calm.

1. Bright but not loud: tinted surfaces (colour-mix of a hue into `--surface`, as `play-card` does) instead of saturated fills. Saturated colour is reserved for the one primary action per screen and for feedback.
2. Tactile: large radii (`--r-lg`/`--r-xl`), a soft "ledge" under pressable things (inset bottom shadow) that compresses on press.
3. Rewarding, not noisy: micro-feedback on every answer (about 200 to 400ms); one bigger celebration only at the end of a session or a perfect game round. Nothing loops except the streak flame idle (optional, off under reduced motion).
4. Calm during recall: while a card or round is active, chrome is quiet (no animated decorations behind the card), in the spirit of `EXAM_PLAYER_UI_SPEC.md` (distraction-free).
5. Never colour-only, never motion-only: every state keeps its text and icon; animation only reinforces.
6. Original and licence-safe: no mascot (see open question Q1). Illustration = Fluent Emoji (already vendored, ADR-013) plus inline SVG/CSS shapes (blobs, rings, sparkles, confetti pieces). No third-party brand shapes (ADR-017).
7. Reuse first: `Card`, `Button`, `Badge`, `Alert`, `Skeleton`, `EmptyState`, `ErrorState`, `Meter`, `Emoji`, `RadioGroup` stay. Changes are mostly CSS in `vocabulary.css` plus 4 small feature-level components (section 7).

## 2. Tokens: reuse and additions

Reuse as is: all colour, spacing, `--r-*`, `--shadow-*`, `--shadow-glow`, `--grad-aurora`, `--dur-*` (including `--dur-emph` 400 and `--dur-counter` 900), `--ease-out`, `--ease-inout`.

### 2.1 Proposed additions (recommendation; add to `tokens.css` and `DESIGN_TOKENS.md` only after PO approval of this spec)

Hue families. Each family is one foreground token (text/icon/border, must reach 4.5:1 on its own tint in that theme) from which tints are derived with `color-mix`, exactly like `--step-a-*`. This avoids a token explosion: 5 foreground tokens per theme, no separate bg tokens.

| Token | Light | Dark | Used by |
|---|---|---|---|
| `--hue-violet` | reuse `--accent-text` (#5B2FD9) | reuse `--accent-text` (#C4B5FF) | Multiple choice, Word bank, level |
| `--hue-teal` | reuse `--step-b-fg` (#0F766E) | reuse `--step-b-fg` (#5EEAD4) | Type the word, Review |
| `--hue-amber` | `#8A5A00` (reuse `--warning`) | reuse `--warning` | Match pairs, streak, XP |
| `--hue-rose` | `#B4235F` (new) | `#FF8FBF` (new) | Cloze, "Hard" |
| `--hue-sky` | reuse `--info` | reuse `--info` | Topics, info |

Only `--hue-rose` is genuinely new (2 values). Derived at use site: `--tint: color-mix(in srgb, var(--hue) 9%, var(--surface))` light, 14% dark; `--tint-edge: color-mix(in srgb, var(--hue) 28%, var(--border))`.

Other additions (recommendation):
- `--ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1)` (slight overshoot, for pop-in and answer pop only).
- `--dur-celebrate: 1400ms` (confetti life; entry and exit of the celebration layer).
- `--ledge: 0 3px 0 color-mix(in srgb, var(--ledge-c, var(--text)) 22%, transparent)`: the "pressable" bottom edge. In dark use 40% and drop the outer `--shadow-md` ring duplication.
- `--card-depth: 0 1px 0 var(--border), 0 14px 28px -16px color-mix(in srgb, var(--hue, var(--primary)) 45%, transparent)`: tinted lift for study cards.
- Gradients: reuse `--grad-aurora` for the Review/Games hero strip and level badge. No new gradient. White text only on stops up to #7C4DFF (existing rule).
- Rating colours (semantic, text + icon always present): Again = `--error`, Hard = `--warning`, Good = `--success`, Easy = `--info`. All four already exist and already have contrast checks.

The contrast test (`tokens.contrast.test.ts`) must be extended with `--hue-rose` on its tint and each hue on its 9%/14% tint (FE task, slice 0).

## 3. Illustration and icon policy

- Fluent Emoji already vendored (usable now via `<Emoji name=...>`): `books`, `brain`, `bullseye`, `gem-stone`, `light-bulb`, `open-book`, `sparkles`, `stopwatch`, `trophy`, `writing-hand`, `check-mark-button`, `headphone`, `graduation-cap`, `bar-chart`.
- Needed but not vendored (recommendation; follow the ADR-013 vendoring process, same licence, update README table and notices): `fire` (streak), `snowflake` (freeze), `party-popper` (celebration), `seedling` (empty state / new word), `star` (optional). Until vendored, keep lucide `Flame`/`Snowflake` filled with CSS as a fallback.
- Utility controls keep lucide (speaker, check, X, chevrons).
- Decorative shapes (blobs behind hero/empty state, confetti, ring, sparkles) are inline SVG or CSS, `aria-hidden`, `pointer-events: none`.

## 4. Per-screen redesign

Shared page frame (all screens): `.vocab-page` gets a "hero strip" at top: `h1` + lead on the left, a 56 to 72px Emoji in a tinted rounded square on the right (hidden below 480px). Strip background = `color-mix(hue 9%, bg-subtle)` with a faint SVG blob; `h1` stays the first focus target (`tabIndex -1`, unchanged). The local nav (`VocabularyNav`) becomes a segmented, horizontally scrollable pill row (scroll-snap, no wrap) with an Emoji or lucide icon per item and the due badge kept; the active item uses a filled `--accent-soft` pill with a 3px bottom ledge in `--accent` plus `aria-current` (already provided by NavLink) and bold weight. The underline used today as the only non-colour cue is replaced by weight plus the ledge plus the icon fill change. Below 640px the row scrolls horizontally with edge fade masks (CSS mask) so five items never wrap into two rows. Text length: Vietnamese labels are about 20 to 30% longer; pills use `white-space: nowrap`, `min-width: max-content`, never fixed width.

### 4.1 Vocabulary landing / Word bank (WordBankPage)
Not re-read in full; layout below is a recommendation to be checked against the actual JSX by the engineer.
- Hero strip: title, lead, a primary "Review N due" call to action (existing link, restyled `btn--accent btn--lg`) only when due > 0, otherwise a quiet "all caught up" line with `check-mark-button`.
- Topic chips become topic cards in a responsive grid (`repeat(auto-fill, minmax(min(100%, 150px), 1fr))`): emoji tile (topic to emoji map is a presentational lookup with a `books` fallback), name (en/vi from existing fields), word count if the API already returns it (do not add a request). Hue cycles through the 5 families by index (decorative; the name carries meaning). Selected topic: `aria-pressed`/current as today, plus 2px `--hue` border, check icon, tint. Hover lift 2px (`@media (hover: hover)`).
- Search and filters stay as is (form controls, no restyle other than `--r-lg` radii and 44px height).
- Word card (`WordCard`, also reused in My words, deck): left 4px edge in the word's CEFR hue (A1/A2 teal, B1/B2 violet, C1/C2 rose; hue also printed as the CEFR badge text so not colour-only), headword in `--fs-h3` weight 700, POS as `Badge accent`, band as `Badge neutral`, IPA in `--font-mono` with a speaker ghost icon button if `useSpeech` is supported there (only if already present; do not add features). Save button: when saved shows check and `secondary`; on save a 250ms pop of the check (scale 0.6 to 1.15 to 1) with `--ease-spring`. Card hover: lift 2px + `--shadow-md`; focus-within: ring.
- States: loading = 6 `Skeleton variant="card"` in the same grid with the existing shimmer; empty search = `EmptyState` with `books` emoji, "no match" text, "clear filters" button; error = `ErrorState`/`QueryError` unchanged.

### 4.2 Word detail (WordDetailPage)
- Header card: big headword (`--fs-h1`), POS, IPA, speaker button (44px), level badges, `Save` button; tinted by CEFR hue with `--grad-aurora` only if the word is saved (subtle "owned" cue, plus the Saved text).
- Senses: each `vocab-detail__sense` becomes a card with numbered circle (1, 2...) in `--accent-soft`; example sentences in a quote block with 3px left bar in `--hue-sky` and `lang` attributes preserved; synonyms/collocations as `Badge`-like chips with emoji-free text.
- Sticky bottom action bar on mobile (Save / Add to deck) using safe-area padding. Existing actions only.
- States: skeleton blocks for header + 2 senses; not-found uses `EmptyState` with `open-book`.

### 4.3 My words (MyWordsPage) and Decks (DeckPage)
- List rows reuse `WordCard` in a compact variant via CSS only (`.vocab-list--rows`): one line headword + meaning, status chip row (box/level as "Box 3" text with a 5-dot mini ladder: 5 small circles, filled count = box, with `aria-hidden` and the text carrying the value).
- Filter tabs (all, new, learning, mastered, leech, suspended): same pill-segment style as the nav, counts in the pill.
- Leech and suspended: warning edge + text badge (already text).
- Decks: deck cards with a coloured top band (hue by index), emoji, title, word count, "Learn" CTA; hover lift. Create deck = dashed "plus" card that opens the existing modal (`DeckFormModal`, unchanged).
- Empty (no saved words): cheerful empty state (section 4.9).

### 4.4 Review and Learn session (ReviewSession) - highest priority
Layout (mobile first, max-width 720px, centred):
1. Top bar: close/back link (existing "My words" link moves to the footer, unchanged), a custom progress bar and the counter `n / m` (still `aria-live="polite"`), the Flip/Type segmented control (keeps `aria-pressed`, `disabled` when flipped).
2. Progress: keep the native `<progress>` element in DOM (tests and semantics), visually restyled with `appearance: none`, 12px height, `--r-full`, fill = `--grad-aurora`, fill width animated via the pseudo-element `::-webkit-progress-value`/`::-moz-progress-bar` with `transition: width var(--dur-slow) var(--ease-out)`. Recommendation: width transition is the one allowed non-transform animation here (tiny element, no layout reflow of siblings). A small sparkle dot rides the fill end when it grows (CSS, transform only).
3. Card stage: the card is 3D. Wrapper `perspective: 1200px`; behind the card render two decorative "stack" layers (pseudo-elements, `scale(.96)`/`scale(.92)`, offset 8/16px, lower opacity, `aria-hidden`) to suggest the deck; layers only appear if more than 1 / 2 cards remain (CSS class from `pos`).
4. Card face: min-height 260px (mobile 56dvh max), `--r-xl`, `--card-depth`, hue tint by card state (new = sky, due = violet, retry/practice = amber, leech = warning edge). Top row: badges (New, Leech, Practice again: existing text badges). Term centred, `--fs-h1` clamp, with POS badge and IPA below; speaker button 44px. Back side shows meaning (en/vi lines as now), example in quote block, note.
5. Flip: front and back are the same `.vocab-review__face` element today (content swaps, no second face). Recommendation: keep one DOM face for a11y and tests; implement the flip as two phases on the same element: `rotateY(0 to 90deg)` in 140ms (ease-in) then content swaps (React state already swaps immediately) and `rotateY(-90 to 0deg)` in 200ms (ease-out). Simplest buildable approach: the existing `.vocab-review__face--back` class triggers a `@keyframes vocab-flip` (0%: rotateY(-90deg), 100%: none) over `--dur-slow`; paired with `backface-visibility: hidden` and a soft glow `box-shadow` pulse (hue at 35% to 0). No change to which element holds focus.
6. "Show answer": full-width `btn--accent btn--lg` with ledge and a keycap hint "Space" (text, desktop only via `@media (hover: hover)`, still `aria-keyshortcuts`).
7. Rating buttons (after flip): 2x2 grid on mobile (each min-height 64px), 4 in a row from 640px, anchored in a sticky bottom dock on mobile with `padding-bottom: max(var(--space-4), env(safe-area-inset-bottom))`. Each button: icon + label + interval text, colour from semantic tokens as a tinted fill with 2px border and ledge: Again (`RotateCcw`, error), Hard (`Frown`/`Minus`, warning), Good (`Check`, success), Easy (`Zap`/`ThumbsUp`, info). Key cap "1..4" badge on desktop. The suggested one (typed result) keeps the text "Suggested" and gets the glow ring plus a star icon. Press: `translateY(2px)` and ledge collapses over `--dur-micro`. After a rating: card exit animation (below), next card enters.
8. Card transitions: on rating, outgoing card slides and fades toward a direction hint (Again: left, Good/Easy: right, Hard: down) 220ms ease-in, `transform` + `opacity`; the next card scales up from the stack (0.96 to 1) and fades in over 260ms ease-out. Implementation: a `key` on the face wrapper with a CSS enter animation only (the exit is skipped if it complicates the state machine; enter-only is acceptable, Recommendation).
9. Typing recall: input `--control-h-lg`, monospace not required; on Check, result chip appears: correct = green pop + check icon + text, close = amber "almost", wrong = shake 300ms + X icon + the correct word shown. Existing text strings are kept.
10. Summary: replaces plain list. Layout: trophy/party emoji (or `sparkles`), `h2` (focus kept), three stat tiles (Reviewed, Accuracy, Next due) with count-up (`--dur-counter`, 900ms, only when motion allowed; final value is in the DOM from the first render, the count-up only animates a visual overlay span and the real number sits in a visually-hidden span, or simply swaps text with `requestAnimationFrame` and ends at the exact value), rating breakdown as 4 coloured segments of a stacked bar with the numbers and names printed below (text, not colour-only), XP earned chip ("+N XP", text from existing key) with a mini XP bar, goal-met `role="status"` banner. Confetti burst (section 5) fires once if `reviewed > 0` and accuracy >= 0.8 or goal met; otherwise no confetti (calm). Actions unchanged: More, My words, Progress.
11. States: loading = skeleton card with stack layers; empty queue ("nothing due") = cheerful empty (4.9) with `trophy`; error = existing error component; offline/sync notice = existing `SyncNotice` styled as a small pill (still `role="status"`, retry link kept); leech panel = tinted warning card, buttons unchanged.

### 4.5 Games hub (GamesPage)
- Order: hero strip, `XpStreakCard`, game picker, setup form, history.
- Game picker: today a `RadioGroup variant="cards"`. Keep the radio semantics (same `name`, values, labels, hint text) and restyle the cards via CSS: 2x2 grid (1 column under 360px), each with a hue, big emoji, name, one-line description from the existing `hint`/text key if available per option (do not add i18n keys: if only the selected game's text exists, show it in the `hint` area as now). Mapping (recommendation): Multiple choice = violet + `bullseye`; Type the word = teal + `writing-hand`; Match pairs = amber + `gem-stone`; Cloze = rose + `light-bulb`. Selected card: 2px hue border, tint, check badge top-right, `--shadow-glow` in hue, lift 2px. Hover lift 2px. Focus ring on the card (radio focus-visible forwarded via `:has(input:focus-visible)`).
- Setup: the form fields (source pills, selects) keep native controls, restyled radii; "Start" = `btn--accent btn--lg` full width on mobile, with the quota badge restyled as "N games left today" chip (keeps `role="status"`), and the daily-limit `Alert` unchanged in logic. Disabled Start when out of games: stays `disabled` with opacity .5 plus the Alert text explaining why.
- History: rows with a game emoji tile, name, date, score as "7/10" plus 5-star-like text-free meter? No: keep text score and XP chip; status `Badge`. Loading: `Skeleton`; empty: cheerful empty state ("play your first game"); error: `QueryError`.

### 4.6 Game rounds (GamePlayPage + GameRounds) and results
Common play frame: top bar with game emoji + name, round "n / m" text (kept), progress bar as 4.4, optional hearts/timer only if they exist in the current game rules (they do not appear in the code read: do not add). Question card: tinted by the game hue, prompt `--fs-h2`, direction line small caps style.
- Multiple choice and cloze (`ChoiceRenderer`): options become large answer tiles, `min-height: 56px`, 2px border, ledge, key cap 1 to 4 (existing) as rounded square in hue. Stagger pop-in: tiles enter with `translateY(8px) scale(.98)` to none, 60ms stagger (`animation-delay: calc(var(--i) * 60ms)`, index via inline style custom property `--i`), 220ms ease-out. After grading: correct tile = success tint + check icon + "Correct answer" text + 400ms pop (scale 1 to 1.04 to 1) and a soft glow ring; wrong pick = warning tint dashed + X icon + 300ms horizontal shake (+-6px, 3 cycles = under 3 Hz is satisfied as 10 Hz? see motion note: shake is a single 300ms event, not repeating, and is replaced by a non-motion cue under reduced motion). The existing `data-state` attributes drive all styling (no JS change).
- Feedback box (`game-feedback__box`): slides up 8px and fades in; keeps icon + heading text + explanation; `aria-live` region unchanged. Correct also shows "+N" XP floating chip drifting up 24px and fading (transform/opacity, 700ms) only if the round result already carries xp; otherwise omit.
- Type the word (`TypeRenderer`): big input (`--control-h-lg`, centred text, `--fs-h3`), letter-slot hint for EASY drawn as underscores row (text) matching existing hint text; submit button primary; on result: input border success/warning with icon and text; wrong = shake once; correct word shown below in a highlighted chip.
- Match pairs (`MatchRenderer`): two columns (stacked below 640px as now), tiles as pill cards. Selected tile: hue border + raised. Pair formed (existing pair number badge `game-tile__pair` kept): when both sides of a pair become paired, a 250ms "snap" (both tiles `scale(1.04)` then settle) and the two tiles share the same hue-by-pair-number tint (number printed, so not colour-only). Once graded, correct pairs get check icons + success tint; wrong pairs warning + X; mismatches show the right partner text (existing behaviour). Optional connector line: not recommended (layout-dependent, fragile on resize).
- Results (after last round; component not read in full, apply to whichever view shows score): big score ring (SVG circle, `stroke-dasharray` animated over `--dur-counter`, value text "7/10" and percent in the centre), stars row of 3 (filled by thresholds, with text "2 of 3 stars"? NOT recommended: it invents a rule; use ring + text only), XP chip with count-up, confetti if perfect (all correct) or score >= 80% (to be confirmed, Q3), per-round list (word, your answer, correct) with check/X icons, buttons "Play again" and "Back to games" (existing). States: loading skeleton, error, abandoned/expired as existing alerts.

### 4.7 XP, level and streak card (XpStreakCard)
Two tiles inside one tinted card (stacked under 640px).
- Level tile: circular level badge (56px, `--grad-aurora`, white text "Lv N" using the same i18n string, `sparkles` emoji overlay), below it an XP bar (`Meter`-like, 12px, gradient fill) with text "X XP to next level" (existing key) and today's XP chip. Bar fill animates from the previous value to the new one over `--dur-counter` when `xp_total` changes after a session (store previous value in a ref; on first load render at final value with no animation). Numbers count up in the visual layer only. Level-up (level increased vs previous ref): badge pops (scale 1 to 1.25 to 1, `--ease-spring`, 500ms), a ring pulse expands once (transform + opacity), a short confetti burst (small, 24 pieces) and an `aria-live` text "Level N reached" using the existing level string (no new key if avoidable; if a new i18n key is needed it is a legitimate addition, listed in section 8).
- Streak tile: `fire` emoji (or lucide Flame with amber fill) at 40px with a gentle idle flicker (scale 1 to 1.06, 2.4s infinite, transform only; stops under reduced motion and when `streak = 0`, in which case the flame is greyed with an outline and the neutral invitation text stays, never a loss message). Number large; "Longest" small; freeze row: up to the available count of `snowflake` icons (cap display at 5, then "+N"), each with text count kept ("Freezes: 2"). A 7-dot week strip is NOT recommended unless the API provides days (it does not appear to).
- States: loading = skeleton of two tiles (the card currently returns `null` while loading: recommendation to show a skeleton; that is a behaviour change visible to tests, so flag it in section 7); error: stay hidden as today (non-critical).

### 4.8 Progress page (ProgressPage)
Not read in full; apply recommendations to whatever blocks exist. Stat tiles (`vocab-stats`) get emoji + big number + label, hue per tile, count-up on first view. The breakdown table (`vocab-table`) stays a real table; the bar column uses the restyled `vocab-bar` (gradient fill, 10px, width transition `--dur-slow`, text percentage retained). Charts, if any, stay Recharts (ADR-013) with tokens and the existing text summaries. Empty (no activity yet): cheerful empty state with CTA "Start reviewing". Loading: `Skeleton`; error: `QueryError`.

### 4.9 Cheerful empty state (shared)
Reuse `EmptyState`. Recommendation: add an optional decorative illustration slot via CSS only: 96px tinted circle with the relevant Fluent Emoji (`books` no words, `trophy` all done, `seedling` or `sparkles` no games, `bar-chart` no progress), two SVG sparkle dots with a 3s gentle twinkle (opacity only, off under reduced motion), a friendly one-line heading, one primary CTA. Copy tone: invitation, no guilt. Copy uses existing i18n keys where present; new copy needs en and vi keys.

## 5. Celebration: confetti without a library (recommendation)

- One reusable presentational component `Confetti` (feature-level, in `vocabulary/`), renders 28 to 36 absolutely positioned `<span>`s (SVG-free, 8x12px rounded rectangles and circles) inside a `position: fixed; inset: 0; pointer-events: none; z-index: var(--z-toast)` layer with `aria-hidden="true"`. Pieces use `--hue-*` and `--accent` colours.
- Each piece sets CSS custom properties `--dx`, `--dy`, `--rot`, `--delay` (random, computed once in `useMemo`) and runs one keyframe `confetti-burst` (translate3d with gravity via two-stage keyframe, rotate, opacity to 0) for `--dur-celebrate` with `--ease-out`, `animation-fill-mode: forwards`. Layer unmounts on `animationend` of the last piece. Fires once per session end (guard with a ref); never loops; max 36 DOM nodes; transform and opacity only.
- Reduced motion: layer is not rendered. Instead the summary shows a static "party-popper" emoji and the same text. No information is lost.
- Not a flashing hazard: pieces move, no full-screen colour change, no luminance flicker.

## 6. Motion spec

All motion reuses `--dur-*` and `--ease-*`. Gate every keyframe with `@media (prefers-reduced-motion: no-preference)` (the project already uses this pattern in `vocabulary.css`; the global reduce block in `motion.css` is the safety net). Properties limited to `transform` and `opacity` unless stated.

| Animation | Trigger | Duration / easing | Reduced-motion fallback |
|---|---|---|---|
| Page hero entry | route mount | 260ms `--ease-out`, translateY 8px + fade | No animation, content visible |
| Card hover lift | `:hover` (hover: hover only) | 150ms `--ease-out`, translateY(-2px) + shadow | Shadow change only, no transform |
| Button press (ledge) | `:active` | 100ms, translateY(2px), ledge to 0 | Ledge collapses instantly, no transform |
| Flashcard flip | Show answer / Space | 140ms in + 200ms out `--ease-in`/`--ease-out`, rotateY | Instant swap; 1px border colour change + the back label text |
| Card exit/enter | after rating | 220ms exit, 260ms enter, translateX or scale + opacity | Cross-fade 100ms opacity only, or none |
| Progress fill | counter change | 260ms `--ease-out`, width (exception, tiny element) | Instant |
| Tile pop-in stagger | round start | 220ms `--ease-spring`, 60ms stagger, max 6 tiles | Tiles visible at once |
| Correct pop + glow | grading | 400ms `--ease-spring`, scale 1.04, glow ring fade | Static success tint + check icon + text |
| Wrong shake | grading | 300ms `--ease-inout`, one-shot, +-6px, 2 oscillations (a displacement, not a luminance flash; never repeats) | Static dashed warning border + X icon + text |
| Feedback box in | grading | 200ms, translateY 8px + fade | Appears instantly |
| Match snap | pair formed | 250ms `--ease-spring`, scale 1.04 | Pair number badge only |
| XP bar / ring fill | result view, value change | `--dur-counter` 900ms `--ease-inout`; ring uses stroke-dashoffset (SVG attr, no layout) | Final value immediately |
| Number count-up | summary mount | `--dur-counter`, JS rAF stepping, ends on exact value | Final value immediately |
| Level-up pop + ring pulse | level increased | 500ms `--ease-spring` + 600ms ring (scale 1 to 2, fade) | Static badge + live text "Level N reached" |
| Streak flame idle | streak > 0 | 2.4s ease-in-out infinite, scale 1 to 1.06 | None |
| Confetti | session end, perfect round, level up | `--dur-celebrate` 1400ms once | Not rendered; static emoji |
| Empty-state twinkle | mount | 3s opacity 0.4 to 1, infinite, 2 dots | None |
| Sound ticks (optional) | each correct/wrong/flip | 60 to 120ms Web Audio oscillator, gain under 0.05 | n/a; sound is independent of motion |

Rules:
- No parallax, no scroll-linked effects, no animation faster than 3 per second repeating, no full-screen flashes.
- Performance: animate only `transform` and `opacity` (one exception above); use `will-change` only during the animation via a class; no layout reads in animation handlers; at most one celebration layer at a time; stagger limited to 6 items; animations start from class or `data-state` changes, not from JS timers per frame (except count-up, one rAF loop, cancelled on unmount).
- Sound (recommendation, later slice, OFF by default): follows the existing vocabulary `sound` setting (`settings.sound`, today used for speech autoplay). If the PO agrees it also gates synthesised ticks (Web Audio `OscillatorNode`, created lazily after a user gesture, no audio files, no dependency). Not needed for any state; see Q2.

## 7. Accessibility

- Contrast: text 4.5:1, UI components and focus rings 3:1, in both themes. Every hue must be verified on its own tint (extend `tokens.contrast.test.ts`). White text only on `--grad-aurora` stops up to #7C4DFF. Decorative tints never carry the only information.
- Focus: keep the global `:focus-visible` ring (2px `--focus-ring`, offset 2px); ledge and glow shadows must not hide it (ring uses `outline`, not `box-shadow`). Cards that are radio/option containers show the ring on the container via `:has(:focus-visible)`.
- Keep intact: `aria-live` announcer paragraph in ReviewSession, `role="status"` on quota/sync/goal, `aria-pressed` toggles, `aria-keyshortcuts`, `aria-label`/`aria-labelledby` on groups, `lang` attributes on EN/VI text, focus management (card focus after rating, `h2` focus on summary, `data-round-focus`), keyboard flows (Space, 1 to 4, arrows in options, Enter in forms).
- State never only by colour or motion: correct = check icon + "Correct answer" text; wrong = X icon + text + dashed border; rating buttons = icon + label + interval; level/streak numbers always printed; confetti and count-up are decorative duplicates of text.
- Touch targets at least 44px (rating, options, nav pills); `pointer: coarse` extends hit areas (existing pattern).
- Screen reader: decorative emoji and SVG are `aria-hidden` (`Emoji` already does this without `label`); the count-up shows no intermediate values to AT (final value in DOM, intermediate in `aria-hidden` layer); confetti is `aria-hidden`.
- Reduced motion: fallback column of section 6; additionally `@media (prefers-reduced-transparency)` keeps solid surfaces (no new glass is introduced here).
- Windows High Contrast / forced-colors: borders must remain (do not rely on shadows only); use `border` with `CanvasText`-friendly defaults.

## 8. Responsiveness and themes

- Mobile first (< 640): single column; Review/Games: card fills width with 16px gutters, rating dock and "Start/Check" buttons sticky bottom with `env(safe-area-inset-bottom)`, controls within the lower 40% of the screen (thumb zone); no hover-dependent affordance; nav row scrolls horizontally.
- Tablet (640 to 1023): option tiles 2 columns, rating buttons 4 in a row, match board 2 columns, game picker 2x2.
- Desktop (>= 1024): content max 720px for Review and Play (focus), up to the dashboard container for Word bank/My words (grid of 2 to 3 columns), key caps visible, hover lift enabled.
- Text length: EN to VI expands 20 to 30%; no fixed widths on labels, `overflow-wrap: anywhere` on words/meanings (existing), buttons may wrap to two lines on 320px for rating (allowed: `white-space: normal` in the rating group), min-height instead of height.
- Dark theme: tints use 14% instead of 9% via `[data-theme='dark']`; shadows swap to ring + darker drop (existing `--shadow-*` do this); ledge uses darker colour; confetti colours use dark-theme hues; glow rings use hue at 45%. Verify no pure-white blocks on dark.
- Learning-content language stays separate from UI language: `lang="en"` on English terms, `lang="vi"` on Vietnamese meanings; no layout assumes UI language equals content language.

## 9. Implementation plan (for frontend-engineer), ordered by perceived impact

Rules for every slice: CSS-first, no new dependencies (ADR-009), no new routes, run `npx tsc -b`, `npm run lint`, `npm run test`, `npm run build`; check 320px, 768px, 1280px in light and dark and with reduced motion on.

- Slice 0, shared foundation: add tokens (2.1) to `tokens.css`, update `DESIGN_TOKENS.md`, extend contrast test; add `vocab-motion` keyframes section to `vocabulary.css` (or a `vocabulary-motion.css` imported next to it); restyle `.vocab-card`, `.vocab-nav`, `.btn` ledge only inside `.vocab-page` scope (do not change global `button.css`); add `Confetti` (presentational) and `CountUp` (rAF, respects reduced motion) feature components; vendor `fire`, `snowflake`, `party-popper`, `seedling` Fluent Emoji per ADR-013 process. Acceptance: no visual change outside Vocabulary; contrast test green; both themes.
- Slice 1, Review session (4.4): 3D flip, stack layers, progress restyle, rating dock with icons and ledge, summary tiles, confetti on completion. Acceptance: all `review.test.tsx` and `sessionMachine` tests pass untouched; flow with keyboard only (Space, 1 to 4) works; reduced motion shows no transform animations; mobile dock does not cover the card at 320x568.
- Slice 2, Games (4.5, 4.6): picker cards, tile pop-in, correct/wrong feedback, match snap, results ring and confetti. Acceptance: `games.test.tsx` and `gameMachine` tests pass; feedback never colour-only; shake and pop absent under reduced motion.
- Slice 3, Word bank / Word detail / My words / Decks (4.1 to 4.3, 4.9): topic cards, word card, empty states, skeletons. Acceptance: `vocabulary.test.tsx` passes; list grids have no horizontal overflow at 320px with VI strings.
- Slice 4, XP/Streak and Progress (4.7, 4.8): level badge, XP bar animation, level-up, streak flame and freezes, progress tiles. Acceptance: `progress.test.tsx` passes; level-up fires only on an increase after the first render.
- Slice 5 (optional, only if PO says yes in Q2): sound ticks behind the sound setting.

Must NOT change:
- API calls, request/response shapes, query keys, mutation logic, outbox behaviour, `sessionMachine.ts`, `gameMachine.ts`, `vocabLogic.ts` and their tests.
- Keyboard shortcuts, focus management and routes.
- Existing roles, labels, `aria-*` attributes, element order that tests rely on, `data-state`/`data-paired`/`aria-pressed` attributes, CSS class names used by tests (check with grep before renaming; prefer adding classes).
- Existing i18n keys and meaning; new text needs both `en` and `vi` keys (candidate new keys: level-up announcement, optional empty-state headings). Labels may change only if a test is updated for a legitimate reason and noted in the PR.
- Native `<progress>`, native radio/inputs, `Button`/`Card`/`Badge` component APIs.
- Visible behaviour change flagged: showing a skeleton instead of `null` in `XpStreakCard` while loading (needs test review).

## 10. Open questions for the Product Owner

1. Mascot: recommended no mascot (Fluent Emoji + shapes only, licence-safe, fast). A bespoke mascot needs an illustrator and an asset decision (ADR-017 forbids borrowing from third-party brands). Confirm?
2. Sound: keep it off by default and skip for now, or include optional synthesised ticks behind the existing sound setting (Slice 5)?
3. Celebration intensity: confetti only for strong sessions (accuracy >= 80% or goal met, perfect game rounds, level-up) as recommended, or on every completion? Is a perfect-round celebration with any threshold below 100% acceptable?
4. Streak flame idle animation: acceptable, or static only (calmer under exam stress)?
5. Intensity dial: "bright study-arcade" as described, or calmer (smaller radii, no stack layers, no ledge)? A quick prototype of the Review screen can settle this.
6. Emoji additions to vendor (`fire`, `snowflake`, `party-popper`, `seedling`): approve under ADR-013?
7. New hue `--hue-rose` and 3 motion/shadow tokens: approve additions to the global token set, or scope them under `.vocab-page`?
8. Are timers, hearts or lives part of any game rule? None appear in code; this spec adds none.
9. Does any existing API field provide topic word counts, daily activity (for a streak week strip) or per-round XP? If not, those UI details are omitted.

## 11. Implementation status and mobile checklist (added 2026-12-09, still DRAFT)

Product Owner direction after the first draft: phones are the primary target (360 to 430px wide, also 320px and small landscape); tablet and desktop scale up from there. The redesign was implemented from this spec with these deliberate adaptations (see the frontend report for the full list): scoped tokens under `.vocab-page` (only `--hue-rose` is new; contrast is pinned in `tokens.contrast.test.ts`), lucide icons plus the already vendored Fluent Emoji (no new emoji assets, no mascot, no sound), CSS-only confetti capped at 36 pieces, and the XP bar showing total XP over the next level's threshold because the API does not return the level's start threshold.

Mobile checklist (verified = measured or seen in a real Edge mobile viewport, 390x844, DPR 2, touch, against mocked API responses; pinned = covered by `layoutContract.test.ts`; open = not verified):

| Item | Status |
|---|---|
| No horizontal page scroll (`overflow-x: clip` on the page, nav and tabs scroll inside their own row) | Verified at 390px on review, games, play, match, word bank, progress; pinned |
| Primary action in a sticky bottom dock with `env(safe-area-inset-bottom)` | Pinned; seen on review, games, play, match; not verified on a physical iPhone home indicator |
| Touch targets 48px or more (`--tap`), 8px gaps; options and tiles 56px, ratings 64px | Pinned |
| Flashcard height uses `dvh`; long answers scroll inside the face (`touch-action: pan-y`); tap the front to flip; optional swipe (right = Good, left = Again), buttons remain the accessible path | Tap flip unit-tested; swipe rule unit-tested; actual swipe gesture and flip animation not verified on a device |
| Match board in two columns at 360px with wrapping text, 5-line clamp and `title` | Seen at 390px; 320px and 6 long Vietnamese meanings not verified |
| Typing rounds not hidden by the on-screen keyboard | Input sits at the top of the card (above the dock), `scroll-margin` set; `visualViewport` handling and iOS keyboard not verified (open) |
| Inputs 16px or larger (no iOS zoom) | Existing field styles use 16px; type-the-word input is 20px |
| Typography fluid with `clamp()`, body not below 14px for notes, 16px for content | Implemented |
| Animations: transform and opacity only (progress width, ring dashoffset and glow opacity are the documented exceptions), `prefers-reduced-motion` fallback for every one, confetti at most 36 pieces and not rendered under reduced motion | Pinned (every `animation:` sits inside `no-preference`); frame rate on low-end phones not measured |
| Light and dark on OLED | Seen in both themes; dark surfaces are the existing navy tokens, not pure black |
| Dashboard shell: no double header, no nested scroll areas | Seen: the page scrolls in the document; the dock sticks to the viewport |
| Vietnamese strings do not break layouts | Open: screenshots were taken in English only |

## 12. Heart restore UI (DRAFT, 2026-12-15)

Status: DRAFT, **not approved**. Designs the rules of `docs/features/vocabulary-learning.md` section 7.1 (also DRAFT). Product Owner feedback of 2026-12-15 is built in: the button goes straight to the quiz through a loading screen, a restored heart is announced, and the hearts window carries a countdown. Phones first (360 to 430 px, portrait), tablet and desktop scale up. Nothing is implemented.

### 12.1 Where it shows up

| Place | Today | Change |
|---|---|---|
| Hearts window (popover on desktop and tablet, bottom sheet on phones) | Static "Practice to restore hearts" line, no action | Becomes the restore button and gains the countdown block |
| Blocked state: a game, spelling or review action refused with `hearts_exhausted` | Message only | Same message plus the restore button and countdown (reuse the hearts block, do not draw a second copy) |
| Header heart counter | Number only | Unchanged; while a heart is due within 60 seconds it shows a subtle pulse (reduced-motion: none) |

### 12.2 Hearts window states (FREE only; PLUS/PREMIUM keep the infinity state unchanged)

Order, top to bottom: title, row of hearts, status line, **countdown block**, **restore button**, upgrade link.

1. **Hearts row.** Five hearts, full or empty (existing images). The empty heart that will be regained first carries a thin progress ring that fills over the regeneration step; it is decoration (`aria-hidden`).
2. **Status line.** "3 of 5 hearts remaining", or "No hearts remaining today" at zero (existing keys).
3. **Countdown block** (new), shown while below the limit:
   - Primary line: heart icon, "Next heart in **42:18**" (`mm:ss` under one hour, "1h 05m" from one hour). Tabular numbers so the width does not jitter.
   - Secondary line, muted: "All hearts refill at 00:00 (in 6h 12m)" using the Vietnam-local midnight the plan already returns as `resets_at`.
   - When the limit is reached the block is replaced by "Hearts are full".
   - Behaviour: ticks once per second from `next_heart_at` (server time offset taken from the response `Date` header, not the device clock). At zero it refetches the plan once and shows the updated state; if the server has not yet granted the heart it retries after 5 seconds, at most 3 times, then shows "Updating..." and stops. The countdown pauses while the tab is hidden and recalculates on return.
   - Accessibility: the block is a `role="timer"` with `aria-live="off"`; its accessible name is rewritten once a minute ("Next heart in about 42 minutes"). The ticking digits are `aria-hidden`.
4. **Restore button** (new, primary, full width on the sheet): label **Practice to restore hearts**, sub-label "Win a heart with 8 quick questions · 2 left today". States:
   - Available: enabled.
   - No eligible mistakes (fewer than the minimum): not shown as a dead button; a muted line explains "Keep learning: a heart comes back every 60 minutes" (`nav.heartsRestoreNone`, section 12.6).
   - Daily restores used: disabled with "You have used today's 3 restores. The next heart arrives in 42:18."
   - Loading the plan or error: hidden; the existing retry control stays.
   - Hearts full: hidden.
5. **Upgrade link** ("Unlimited hearts") stays last, unchanged.

### 12.3 From the button to the quiz (no overview page)

1. The button navigates at once to the full-screen play route `/dashboard/practice/restore` (same shell and chrome as the spelling and flashcard play pages: logo, small actions, X). The sheet or popover closes.
2. **Loading screen** while `POST /vocabulary/heart-restore/sessions` runs: the shell with a centred heart that gently beats, the line "Getting your questions ready...", and a skeleton of the first question card. It is the page's own loading state, not a blocking overlay. Target: shown only as long as the request takes; no artificial minimum, but a minimum of 300 ms before fading so it does not flash.
3. **Errors on that page**, never a dead end: network or server error shows the error alert with **Try again** and **Back to practice**; 422 `not_needed` (balance already full) shows "Your hearts are full" with **Back to practice**; 403 for an unlimited plan redirects to Practice.
4. The route works on a direct visit or reload: it asks the server for the open session (the start call returns an existing open session, HRT-06), so refreshing does not lose or duplicate it.

### 12.4 The quiz screen

- Top bar: X (asks "Leave this practice? You will not win a heart" only after the first answer), a progress bar "3 / 8", and a small tag "Heart practice".
- The progress bar has a marker at the pass line (7 of 8 correct for 80%); under it a quiet line "Get 7 right to win a heart". No heart is spent or shown breaking during the session.
- Questions reuse the existing choice and typing question cards and their feedback (correct/incorrect, key revealed after the answer). One question per screen, Continue at the bottom (centred on phones, as the other practice result bars).
- Cannot be skipped to avoid penalty: **Skip** counts as incorrect, as elsewhere.

### 12.5 Result and the notification

- **Won** (score at or above the pass line): the result card shows the score, a heart that fills with a short pop, "+1 heart", and the new balance. Buttons: **Back to practice** (primary) and **Practise again** when restores remain today. A confetti burst is not used (the spec limits it to strong results); a single soft sparkle at most, none under reduced motion.
- **Not won:** "5 of 8. You need 7 to win a heart", **Try again** if restores remain, else a line with the countdown. Wrong answers are listed so the learner sees the keys.
- **Notice (HRT-11).** A toast in the same family as the XP and medal pop-ups, bottom of the screen on phones and bottom-right on larger screens:
  - Restore: heart image, "Heart restored" and "You now have 3 of 5 hearts".
  - Time: heart image, "A heart is back" and "You now have 3 of 5 hearts".
  - Shown for 4 seconds, dismissible, `role="status"` (polite). On the restore result screen the toast appears too, even though the card shows the same, so the learner sees it when they leave quickly; two hearts won at once is not possible.
  - It is not blocked by the reward pop-up preference (this is a status change, not a reward) and not shown while an exam is running, consistent with the existing rule that nothing pops up over a running test; a heart regained then is shown at the next page change.
  - The bell notification list gets no entry for hearts (they are frequent and low value).

### 12.6 Copy (to be added to `en.ts` and `vi.ts` when implemented)

| Key (proposed) | English | Vietnamese |
|---|---|---|
| `nav.heartsNextIn` | Next heart in {time} | Tim tiếp theo sau {time} |
| `nav.heartsRefillAt` | All hearts refill at {clock} (in {left}) | Tất cả tim hồi đầy lúc {clock} (sau {left}) |
| `nav.heartsFull` | Hearts are full | Tim đã đầy |
| `nav.heartsRestoreCta` | Practice to restore hearts | Luyện tập để hồi tim |
| `nav.heartsRestoreSub` | Win a heart with {count} quick questions · {left} left today | Hồi 1 tim với {count} câu hỏi nhanh · còn {left} lượt hôm nay |
| `nav.heartsRestoreUsed` | You have used today's restores. | Bạn đã dùng hết lượt hồi tim hôm nay. |
| `nav.heartsRestoreNone` | Keep learning: a heart comes back every {minutes} minutes. | Cứ học tiếp: mỗi {minutes} phút sẽ hồi 1 tim. |
| `heartRestore.loading` | Getting your questions ready... | Đang chuẩn bị câu hỏi... |
| `heartRestore.need` | Get {count} right to win a heart | Đúng {count} câu để nhận 1 tim |
| `heartRestore.won` | Heart restored | Đã hồi 1 tim |
| `heartRestore.lost` | {score} of {total}. You need {need} to win a heart. | {score}/{total}. Cần đúng {need} câu để nhận 1 tim. |
| `heartRestore.noticeRestored` | Heart restored | Đã hồi 1 tim |
| `heartRestore.noticeBack` | A heart is back | Tim đã hồi lại |
| `heartRestore.noticeBalance` | You now have {remaining} of {limit} hearts | Bạn có {remaining}/{limit} tim |

### 12.7 Responsive, themes, motion

- Phones: the hearts window is the existing bottom sheet; the restore button is the sheet's primary action, thumb height 48 px; the play page is full width with the Continue bar at the bottom. Landscape phones keep the countdown and button on one row inside the sheet.
- Tablet and desktop: the popover grows to fit the countdown block; the play page keeps the centred column used by the other play pages.
- Light and dark use existing tokens; the countdown digits use `--text` and the pass-line marker uses `--accent`.
- Reduced motion: no pulse, no ring animation (the ring is drawn static), no heart pop.

### 12.8 Reuse and new pieces

- Reuse: hearts images, Modal bottom sheet, `Button`, `Alert`, `Skeleton`, the play shell and question cards of spelling and games, the Toast provider.
- New (proposed): a `HeartCountdown` block, a `/practice/restore` play page with its loading and result states, and a `heartNotice` helper over the Toast provider. No new dependency.

### 12.9 Open design questions

1. Does the hearts window also need the countdown when the learner has all hearts but one (yes by default), or only at zero?
2. Time format after one hour: "1h 05m" (proposed) or "65:00"?
3. Should the toast respect the reward pop-up switch (not by default)?
4. Confirm that the restore play page has no way to leave without confirmation after the first answer.

## 13. Cookie notice (DRAFT, 2026-12-15)

A full-width bottom bar (role="region", label "Cookie notice") tells visitors that the site uses cookies and browser storage that are necessary to run it, with a "Cookie policy" link, a "Cookie settings" link to `/dashboard/settings#cookies` for signed-in users only, and two buttons of equal weight: "Reject" and "Accept all" (to the right of the centred text from 640px, one per row on phones). It overlaps the page: nothing is moved or resized to make room, the site stays fully usable, and a small blurred edge above the solid white (raised surface) bar sets it apart (user decision 2026-12-16; transparent and light grey variants were tried and reverted). The answer is stored under `cookie-notice.v2` as `{version, choice, at}`: only `accepted` is stored (localStorage); a rejection is held in memory and not saved, so the bar asks again after a reload or on the next visit (user decision 2026-12-16); raising the version shows the bar again. Rejecting changes nothing on the site today, because only necessary storage and settings the visitor asks for are used; a future non-essential script must load only when `choice` is `accepted`. The bar is hidden on `/exam`, `/practice` play routes and admin student preview, and the Zalo button moves up by `--cookie-notice-h` while it is shown. The choice is changed in the "Cookies" section of `/dashboard/settings` (user decision 2026-12-16: no dialog and no footer button, so signed-out visitors can only change it by clearing the site's browser data). Both footers link to `/cookie-policy` (wording dated 2026-12-16; no independent legal review recorded). No individual cookie or tool is named in the UI on purpose (user decision); the policy states sign-in durations (2 hours idle from the session default, 30 days remembered from config/auth.php), so update it if those are configured differently.
