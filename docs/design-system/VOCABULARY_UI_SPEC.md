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

## 14. Types, packs and stations (DRAFT, 2026-12-19)

Status: DRAFT, not approved. Task 7 of `docs/architecture/VOCABULARY_GROUPS_AND_PACKS.md` section 14 (the architecture is also DRAFT; if it changes, this section changes). It extends sections 1 to 13 and does not change their tokens, motion rules or the Must-NOT-change list. UX/UI only: nothing is implemented. Basis: reading of `VocabReviewPage.tsx` (`GroupsCard`), `VocabGroupArt.tsx`, `roadmap/RoadmapPage.tsx`, `LevelTrack.tsx`, `RoadmapMap.tsx`, `upcoming.ts`, `admin/vocabulary/AdminVocabTopicsPage.tsx` and `AdminVocabTopicPage.tsx`, and `vocabReview.css`. I could not view rendered output; sizes are recommendations to tune in the browser. Vocabulary: TYPE (IELTS, TOEIC, Conversation) > PACK ("50 basic words") > TOPIC = STATION > WORDS. UI language (en/vi) is separate from the learning language: type, pack and topic names come from `name_en`/`name_vi` fields shown by UI locale; the English word being learned keeps `lang="en"`.

No new design token is needed. Everything uses existing tokens (`--space-*`, `--r-*`, `--fs-*`, `--surface`, `--border`, `--text`, `--text-muted`, `--accent`, `--accent-soft`, `--success`, `--warning`, `--error`, `--info`, `--focus-ring`, `--tap`) and the existing `vr-` tile styles.

### 14.1 User flows

Learner: Practice > Vocabulary hub > (type tile) journey `/dashboard/practice/vocabulary/:type/:pack` > (station) existing station page; `/dashboard/practice/vocabulary/:type` only redirects to the pack practised last, else the first pack (pack picker removed 2026-12-21). Back links go one level up (journey to hub, hub to Practice). The station page back link goes to the journey of the station's pack (the deck response now carries `pack` and `group`).

Admin: Admin > Vocabulary > Types > Packs of a type > Pack detail (stations) > Station words editor. The existing Topics page stays and becomes the place for reusable topics (rename, delete when unused, plus the IELTS JSON editor as today).

### 14.2 Learner hub: type tiles

Replaces the two hard-coded tiles of `GroupsCard` with tiles rendered from `GET /vocabulary/groups`, in the API order. The card keeps its title, `data-hue="sky"` and grid `.vr-groups` (`repeat(auto-fit, minmax(min(240px,100%),1fr))`): 1 column at 320 and 390 and 768 is 2 columns, desktop 3 columns (3 types fit one row; a 4th wraps).

Tile (unchanged anatomy: art on top, name, one note line):
- Art: picture by the type's `art` key (`ielts`, `toeic`, `talk`, `generic`), 300x150 SVG, decorative (`aria-hidden`).
- Name: `name`/`name_vi` by UI locale. Note: "N topics, P% learned" when ACTIVE (N = `topics_count`, distinct topics, changed from packs on 2026-12-21) (reuse the pattern of `vocabReview.groups.ielts.progress`, new key below); the type `lead`/`lead_vi` while data is loading or when the tile is COMING_SOON.
- ACTIVE: the whole tile is one `Link` to `/dashboard/practice/vocabulary/:type`. Hover, focus and reduced-motion rules as today (`a.vr-group`).
- COMING_SOON (no published pack with a visible station): not a link and not focusable, a `div` as the Conversational tile is today; the chip "Coming soon" (`vr-group__soon`) sits in the foot; the art stays in full colour (no grey filter, so it does not look broken); the chip text is the state, not colour. The chip is in the reading order, so no extra hidden text is needed.
- Order of concerns: a type with `visible = false` is not returned. A "Continue" cue is not added to the hub tile (the picker owns it); the note only shows the percent.

States of the card: loading = 2 skeleton tiles (`Skeleton` height 190, same grid); error = `QueryError` inside the card with retry, the rest of the hub keeps working; empty (API returns no type) = `EmptyState` "Ready-made vocabulary is not available yet." Never hide the card silently.

Generic picture rule: a type whose `art` key is unknown to the frontend, or `generic`, uses `GenericGroupArt`. A type or pack tile never renders without a picture and never shows the type's name inside the picture (names are text, so Vietnamese and long names cannot overflow art).

#### 14.2.1 Art specification (flat, same style as `IeltsGroupArt`/`TalkGroupArt`)

Common rules: `viewBox="0 0 300 150"`, `aria-hidden="true" focusable="false"`, only flat fills (no gradients, no filters, no strokes thinner than 3), a solid background rect, a ground band on the bottom 20 to 30px, 2 to 5 recognisable objects, rounded caps on strokes. The hexes below come from the ramps already used in the two existing pictures; check them in a browser. The art is static (no dark variant), as the two existing ones; it sits on a `--surface` tile in both themes.

`ToeicGroupArt` (workplace English: office, briefcase, travel; violet background to differ from IELTS blue and Conversation green):

| Layer (back to front) | Shape | Fill |
|---|---|---|
| Background | `rect 0 0 300 150` | `#CECBF6` |
| Cloud | two ellipses `cx 62 cy 26 rx 20 ry 7` and `cx 78 cy 22 rx 14 ry 6` | `#FFFFFF` at full opacity |
| Plane (international) | fuselage `ellipse cx 232 cy 30 rx 22 ry 6`; wing `path M226 30 L214 44 L222 44 L238 30Z`; tail `path M250 28 L258 18 L252 18 L244 28Z` | `#FFFFFF`; windows 3 dots r 1.6 `#534AB7` |
| Office towers (right) | `rect 190 52 34 72`; `rect 226 76 30 48`; `rect 164 90 24 34` | `#534AB7`, `#26215C`, `#AFA9EC` |
| Tower windows | 5x6 grid of `6x6` squares, gap 5, on the first tower only; two on the second | `#CECBF6` (a few `#FAC775` for lit windows) |
| Ground | `path M0 150V126H300V150Z` | `#AFA9EC` |
| Clipboard (score sheet) | `rect x108 y62 w62 h70 rx6` rotated -6 deg about its centre; clip `rect 128 56 22 10 rx3`; text lines `M118 84h42 M118 96h42 M118 108h26` stroke 5 round | board `#FFFFFF`, clip `#26215C`, lines `#AFA9EC`; a check mark `path M122 118l8 8 16-18` stroke 5 `#1D9E75` |
| Briefcase | body `rect x38 y84 w84 h48 rx8`; belt `rect 38 102 84 7`; handle `path M68 84v-8q0-7 7-7h20q7 0 7 7v8` fill none stroke 5; clasp `rect 74 98 12 14 rx2` | body `#D85A30`, belt `#993C1D`, handle `#854F0B`, clasp `#FAC775` |

Size and use: rendered at the tile width (about 240 to 420px) with `height: auto`; in the phone row layout of the pack picker it is cropped square (see 14.3). Recognisable at 120px: briefcase and towers carry the shape; the plane is the first object to drop if simplified.

`GenericArt` (`GenericGroupArt`, for any type or pack without its own picture): background `rect #D3D1C7`; ground band `M0 150V128H300V150Z` `#B4B2A9`; an open book centred: left page `path M80 118 Q120 100 148 112 V60 Q120 50 80 66Z` and right page mirrored at 152 to 220, both `#FFFFFF`; spine line `M150 60V114` stroke 3 `#888780`; text lines on the pages stroke 4 `#B4B2A9`; a bookmark ribbon `path M196 58v26l7-6 7 6V58Z` `#D85A30`; two four-point sparkles `#FAC775` at (92,40) and (214,36), 10px. Neutral on purpose, so a new type looks intentional but unfinished until a designer draws one.

### 14.3 Pack picker page (REMOVED 2026-12-21), `/dashboard/practice/vocabulary/:type`

Removed at the user's request: the route now redirects straight to the journey (pack practised last, else the first pack); only its empty, 404 and error states remain. The rest of this section is kept as history.

Layout (inside the usual `vr-page practice-page`): back link ("Vocabulary"), then a `Card` (`data-hue="teal"`) with a header: `h1` = type name; lead = type lead; then the grid of pack tiles. `h1` is the first focus target on load (`tabIndex -1`, existing convention). If the learner has a "current" pack in this type, the header carries the button "Continue: {pack}" (same `Button size="sm"` as the journey page) linking to the journey; it is hidden when no pack is started.

Pack tile: a single `Link` (one tab stop) to the journey, built from the same `.vr-group` surface (border, `--r-lg` radius, hover lift only with `hover: hover`, ring on focus). Content:

| Part | Rule |
|---|---|
| Art | `pack.art` key, else the type art, else generic. 300x150 on top (card layout) or square crop on the left (row layout). |
| Name | `name`/`name_vi`, `--fs-h4` weight 700, wraps to at most 2 lines then ellipsis with `title` holding the full text. |
| Range label | `range_label` (for example "Bands 3.0-4.5", "Score 10-250") under the name in `--text-muted`; omitted when null. Printed as received; the label is content, not translated by the UI. |
| Difficulty | 5 small dots (filled = `difficulty`, `--accent`; empty = `--border`) plus the text label ("Beginner", "Elementary", "Intermediate", "Upper intermediate", "Advanced"), never dots alone. The dots are `aria-hidden`; the text carries the value. |
| Counts | "{words} words, {stations} stations", singular and plural forms in both languages. |
| Progress ring | 44px SVG ring (track `--border`, arc `--accent`, 4px, round cap) with the percent as text in the centre; an arc plus the number, so not colour-only. At 0% the ring is an empty track with "0%". Checked: the station rings are drawn inside map art and cannot be reused; a small presentational ring is the one new piece (14.12). |
| Status chip | `Badge`: "Not started" (neutral), "In progress" (accent), "Completed" (success, with check icon). The pack practised last carries a second chip "Continue" (accent filled, arrow icon) and replaces the status chip when in progress, to keep one chip. "New" chip (info) only if the API supplies it (see Q3). Maximum two chips per tile. |

Order: by difficulty, then position (API order); the UI never re-sorts.

Layout by width (grid `repeat(auto-fit, minmax(min(260px,100%),1fr))`, gap `--space-4`):

| Width | Layout |
|---|---|
| 320 | One column, row tile: art cropped square 96px on the left (`preserveAspectRatio="xMidYMid slice"`), text column on the right; ring top-right of the text column; chips wrap below the counts. The tile is never taller than needed, name 2 lines. |
| 390 | Same as 320 (art 112px). 8 packs scroll as a list of rows (about 130px each), no pagination. |
| 600 to 1023 (768) | 2 columns of card tiles (art on top, 2:1). |
| 1024 and up | 3 columns (card tiles). |

Pack count rules (all use the same grid; nothing stretches oddly): 1 pack = one tile, `max-width: 420px`, left aligned (never full width, no auto-skip to the journey: PO default is that the picker is always shown); 2 packs = 2 columns from 600; 3 = one row on desktop; 4 to 8 = rows of 2 or 3. More than 12 packs: still one grid, no virtualisation (not expected; see Q6).

States: loading = 3 `Skeleton variant="card"` tiles in the same grid, header skeleton line; error = `QueryError` with retry and the back link still shown; unknown or hidden type (404) = `ErrorState variant="404"` with a link back to the hub; type with no published pack (reached by a stale link) = `EmptyState` "No packs are ready yet." with a link to the hub, and the hub tile for that type shows Coming soon; disabled does not apply (a pack is either a link or not listed). A tile of an ARCHIVED or DRAFT pack is not returned.

Accessibility: tiles in a `ul` with `aria-label` (type name); each link's accessible name is "name, range, status, percent" built from `aria-labelledby`/`aria-describedby` to the visible text; ring decorative.

### 14.4 Journey page per pack, `/dashboard/practice/vocabulary/:type/:pack`

`RoadmapPage` is parameterised by pack; the `level` search parameter and the per-level maps go away (one map per pack).

Header: `h1` = the fixed title "IELTS vocabulary journey" / "Hành trình từ vựng IELTS" (restored 2026-12-21; no eyebrow, no pack-name title); summary line (aria-live polite, as today): "P% of the journey, D of T stations completed" (existing key); no band range or word-count line (removed 2026-12-21). Continue or Start button as today for the first station under 100%. The "Back" link ("Vocabulary" / "Từ vựng") goes to the vocabulary hub.

Pack strip (generalised `LevelTrack`; the slider interaction, drag and keys are kept):
- 1 pack: no strip and no travel button.
- 2 to 4 packs: inline slider with one stop per pack, spacing `(width - 2*EDGE)/(n-1)`. Building art per stop cycles through the existing `stationBuilding` indices (frontend picks the set; IELTS keeps `[5,0,6]`). Under 600px the inline limit is 3 packs (labels need about 90px per stop); 4 packs on a phone use the prev/next form.
- More than the inline limit: the strip is not drawn; instead a `nav` (`aria-label` "Packs") with two controls: "Previous pack: {name}" (link to the previous pack) and "Next pack: {name}" (the centre "All packs" link was removed with the picker). Both side controls are disabled (not hidden) at the ends, with `aria-disabled` and a visible dim state; labels show the pack name, 2 lines at most, so VI text wraps instead of truncating. No animation of travel in this form.
- Stop label: pack name (first line, SVG `tspan`, 2 lines max, ellipsis on the second, full name in `<title>`) and `range_label` below (as the IELTS bands today). `aria-valuetext` = "{name}, {range}". The slider's `aria-label` changes to "Choose a pack".
- Travel button (`LevelTravelButton`) keeps the inline mode and goes to the next pack, wrapping to the first as today; it states the next pack name and its station count.
- Arriving by travel keeps today's focus and scroll behaviour. The URL changes to the new pack with `replace`.

Map: unchanged component, now fed `stations`. Station label: the existing status line and name, plus a second muted line "N words" (the station word-count chip; in the map it is SVG text, 12px, under the name, same side as the name; always shown, since stations with 0 words are hidden). The station percent stays under the picture. Station accessible label: add the count ("Station 3, Food and drink, 12 words, 40 percent, in progress"; new key). Station art: theme from the topic slug as today; unknown theme uses the existing index-based building style fallback (`buildingStyles`), so new topics need no art. The `level` argument to `stationArt` becomes the pack's index among the type's packs modulo 3 (scenery variety only).

Placeholders ("soon" stations, `UPCOMING_NAMES`): shown only when the type slug is `ielts`, as today for all three packs. TOEIC and Conversation maps show real stations only. A pack with no visible station shows the existing empty state (`vocabRoadmap.empty`); it cannot normally be reached because the pack is not published then.

Redirects of old URLs (replace, no history entry):
- `/dashboard/practice/vocabulary/ielts` goes to `/ielts/{current pack slug}`; the current pack = the one practised last, else the first pack by difficulty.
- `/dashboard/practice/vocabulary/ielts?level=basic|fundamental|advanced` goes to `/ielts/{same slug}` (the slugs are kept equal to the old level names).
- `/dashboard/practice/vocabulary/:type` with an unknown type 404s; `/:type/:pack` with an unknown or unpublished pack shows `ErrorState variant="404"` with a "Vocabulary" link to the hub.
- While the redirect target loads, show the journey skeleton, not a blank page.

States: loading = `Skeleton` 420 as today; error = `QueryError`; completed pack (100%) = the Continue button is simply absent, as today, and the strip travel button offers the next pack (no new behaviour is added).

### 14.5 Admin information architecture

Routes (proposal): `/admin/vocabulary` stays the Topics page (rename its page title to "Topics"); `/admin/vocabulary/types`; `/admin/vocabulary/types/:type/packs`; `/admin/vocabulary/packs/:packId`; `/admin/vocabulary/packs/:packId/stations/:stationId`. A link row under `AdminPageHeader` on each of the first three pages ("Types", "Packs" is reached from a type, "Topics", and the existing spell-pool page) uses the admin sub-navigation pattern if the spell-pool page already has one; otherwise `Tabs`-styled links. All pages use `AdminPageHeader` with breadcrumbs, `DataTable` where rows are plain, `useAdminMutation` and `FormAlert`, as the topic pages do.

### 14.6 Admin: Types page

`DataTable` with columns: picture (48px thumbnail of the art key, decorative), name EN, name VI, slug, packs, words, visibility (text "Visible" / "Hidden" with icon), order. Row actions: Open packs, Edit, Hide or Show, Move up, Move down. No delete (hiding is the removal; the Hide confirmation says "Learners will no longer see this type. Progress is kept."). Header action: "New type". Create and edit in a `Modal` form: name EN and VI (required), slug (create only; read-only afterwards, helper "Used in the address; cannot change later"), lead EN and VI (optional, 160 max with counter), picture (`RadioGroup variant="cards"` with the four art keys as thumbnails, labelled "IELTS", "TOEIC", "Conversation", "Generic"), visible switch (checkbox). Field errors inline (`reason` `duplicate_pack` style messages for slug). Empty state is not expected (3 seeded rows) but uses `EmptyState` with "New type". Loading skeleton rows; error with retry. Order uses Move up and Move down (no drag; 3 to 10 rows).

### 14.7 Admin: Packs page (one type)

Breadcrumb: Vocabulary > Types > {type}. Header action "New pack". Toolbar: status filter (select: All, Draft, Published, Archived; default All except Archived). `DataTable` columns: name (link to detail, primary), range label, difficulty (dots with text, as the learner tile), stations, words (with "of target {target}" in muted text; a warning icon and the word "Below target" when under it), status `Badge` (Draft neutral, Published success, Archived warning-neutral), learners started (number; "-" for a Draft). Row actions: Open, Edit details, Publish or Unpublish, Archive or Restore, Move up, Move down (moves within the same difficulty; the helper text under the table explains "Packs are ordered by difficulty, then by this order"). Create and edit in a `Modal`: name EN and VI, slug (create only, auto-filled from the English name), difficulty (select 1 to 5 with the learner labels), range label (optional, 40), target words (optional number), description EN and VI (optional, 255), picture (cards radio, first option "Same as the type"). Creating gives a Draft and goes straight to the pack detail. Empty = `EmptyState` "No packs in this type yet" with "New pack"; loading and error as the Types page. Archive confirmation shows learners started and the sentence "The pack disappears for learners. Their progress is kept and returns if you restore it."

### 14.8 Admin: Pack detail

Layout, top to bottom (all inside a `stack`):
1. `AdminPageHeader`: pack name, status `Badge`, breadcrumb Vocabulary > Types > {type} > {pack}. Actions (desktop): "Distribute evenly" (secondary), "Add topic" (primary), "Publish" (primary when Draft; "Unpublish" secondary when Published) and an overflow menu (Edit details, Archive). On phones the actions wrap in the header; "Publish" stays first so it is never hidden in the overflow.
2. Summary row (Cards or a definition list, 2 columns on phones): stations, words, target, difficulty, range, learners started.
3. Learner-impact `Alert` (warning, `role="status"`) shown only when the pack is Published and learners started is above 0: "{count} learners have started this pack. Adding, removing or moving words changes their steps and can lower their percentage. Reordering stations does not." It is persistent, not dismissible.
4. Publish checklist (a `Card`, shown while Draft and collapsed to a one-line status when Published): each rule is a row with an icon AND text: blocking (error icon): "At least one station needs 10 words" (the session size); warning: "{n} stations have fewer than 5 words"; warning: "The pack has {w} of the {t} target words"; info: "{n} stations have no words and stay hidden from learners". The Publish button is disabled while a blocking row exists and the reason is printed next to it (not only in a tooltip); the 422 `pack_too_small` from the server is shown with the same text. Warnings do not block; publishing with warnings opens a `ConfirmDialog` listing them.
5. Stations list (below), an ordered list, not a `DataTable`, because rows are reorderable.

Station row (`li`, `Card`-like row, min height 56px):
- Grip handle button (44px target) with `aria-label` "Reorder {station}", position number, station name (the pack-level title if set, with a muted "renamed" tag and the topic name in muted text), word-count chip ("12 words"; chip "Fewer than 5 words" with warning icon when under 5; "No words, hidden from learners" when 0), learners started on it when the pack is Published and the number is above 0.
- Actions: "Edit words" (primary link, goes to the station editor), and a row menu with Rename in this pack, Move up, Move down, Remove from pack. Under 640px the chip row wraps under the name and the actions collapse into the menu plus the "Edit words" button full width.
- Disclosure: a chevron button toggles a read-only preview of the first 5 words and "and N more"; `aria-expanded`, panel is a `ul`. (Full word editing is on the station page, to keep this page light for 30 station packs.)

Keyboard and pointer reorder: the handle is the only drag source. Keyboard: Space or Enter picks up, Arrow Up and Arrow Down move one place, Space or Enter drops and saves (`PUT .../stations/order`), Escape cancels and restores. While held the row shows a 2px `--accent` outline and an elevated surface; a `role="status"` live region (visually hidden, `aria-live="assertive"` is not used) announces "Picked up {station}, position 3 of 8. Use the arrow keys to move, Space to drop, Escape to cancel", then "{station} moved to position 4 of 8", then "{station} dropped at position 4 of 8" or "Reorder cancelled". The row menu items Move up and Move down are the touch and screen-reader-friendly alternative and are always present, so drag is a progressive enhancement; on touch devices the handle starts a drag only after a long press so page scrolling is not blocked. Drop saves optimistically; on error the list reverts and a `FormAlert` shows "Could not save the new order." with the rest of the page usable. Reordering stations never needs the learner warning confirmation (it does not touch steps).

Add topic (`Modal`, opened from the header): a two-option segmented control "Existing topic" / "New topic" (the existing `Tabs` or `RadioGroup`; no new component).
- Existing: a search field and a listbox of reusable topics not yet in this pack (name EN, name VI muted, "used in {n} packs"); one selection; the button "Add topic" is disabled until a selection exists. A topic that was removed earlier from this pack appears with "Restore" wording and the sentence "Its earlier words and learner progress come back."
- New: name EN, name VI, slug (auto from English name, editable until saved), helper "A new topic can be used in other packs later." Errors: duplicate slug inline.
- On success: the station is appended at the end, a toast "{name} added as station {n}" appears, the new row receives focus and the live region announces it. A new empty station shows the 0 words chip; the next suggested action is a link "Add words" inside the row.

Rename inside this pack (`Modal`): fields "Name in this pack (English)" and "(Vietnamese)", pre-filled empty with the topic name as placeholder; helper "Only changes the name in this pack. To rename the topic everywhere, use Topics." A "Use the topic name" button clears both. Save disabled when unchanged.

Remove from pack (`ConfirmDialog`, destructive): title "Remove {station} from this pack?"; text "The station and its {n} words leave this pack. Words stay in the word bank and in other packs. Learner progress on this station is kept and comes back if you add the topic again." plus, when learners started is above 0, the line "{count} learners have started this station."

Distribute evenly (`Modal`, opened from the header; disabled with helper text "Add a topic first" when the pack has no station, and with "Add words first" when it has no words):
1. Intro line: "{w} words over {s} stations is about {min} to {max} per station" (computed). If the average is above 30 or below 5, a hint: "A station works best with about 10 to 30 words. Consider adding or removing topics first."
2. Station checklist (all checked, map order) with current counts; unchecking excludes a station from the re-split (a station kept as is).
3. Preview: table "Station | Now | After | Change", loaded from `dry_run` on open and again (debounced 300ms) when the selection changes; skeleton rows while loading; footer sentence "{n} words will move between stations" with a disclosure listing moved words ("{word}: {from} to {to}", first 50, then "and N more"). If nothing would move: info text "Stations are already even. Nothing to change." and Apply disabled. Caption states "Words keep their order; the first stations receive the remainder."
4. Learner warning: when Published and learners started above 0, an `Alert` warning and a required checkbox "I understand this changes steps for {count} learners" gate the Apply button (sends `confirm: true`; server 409 `rebalance_confirm_required` shows the same warning if the state changed meanwhile).
5. Buttons: Cancel, "Apply" (loading state while saving). Success: dialog closes, toast "{n} words redistributed", the list refreshes and focus returns to the "Distribute evenly" button. Failure: `FormAlert` in the dialog, nothing is changed (the server applies it in one transaction). There is no undo; the dry-run preview is the safeguard.

### 14.9 Admin: Station words editor, `/admin/vocabulary/packs/:packId/stations/:stationId`

Header: station name, breadcrumb through the pack, a word-count chip and the same warning chips as the row (fewer than 5, none), the learner-impact `Alert` of 14.8 (same text, same condition). Actions: "Add from word bank" (primary), "Create word" (secondary), "AI draft" (secondary, sparkles icon). A `DataTable` of the station words in map order: Position (number), Word (primary), Part of speech, Meaning (by UI locale, content in `lang`), "Also in" (chips with the pack names where the word also lives, `+N` after 2; priority 3 so it hides on phones and moves to the row detail), row actions.

Row actions, in this order: Edit word (opens `WordModal`; the dialog says "Changes apply everywhere this word is used"), Move up, Move down, Move to another station, Remove from this station, then separated and last Delete from word bank (destructive style). The two removal actions are never next to each other without the separator and are worded differently on purpose:

| Action | Menu label | Dialog |
|---|---|---|
| Remove from station | "Remove from this station" | Title "Remove {word} from this station?" Body "The word stays in the word bank and in other packs. Learners keep their saved copy and review history. This shifts the steps of this station." Button "Remove from station" (secondary-destructive). |
| Delete from bank | "Delete from word bank" | Title "Delete {word} from the word bank?" Body "This deletes the word everywhere it is used: {list of packs}. Learners keep a personal copy and their progress. This cannot be undone." Button "Delete from word bank" (destructive). The pack list is read before opening; if it is long, the first 5 and "and N more". |

Move to another station (`Modal`): select of the other stations of the same pack, each with its word count ("Travel (11)"); text "Moves the word within this pack. The steps of both stations shift." Button "Move word". When the pack has only one station the menu item is disabled with the visible label "No other station". Words already in another station of the pack cannot be added again (409 `word_in_pack`): the add flows name that station and point to Move.

Add from word bank (`Modal`, large; full screen sheet on phones): search field (focused on open, debounced 300ms, `q`), filters "Type" (select, default all) and checkbox "Only words not in this pack" (default on). Results (50 per page, "Show more" button, selection kept across pages) as a list with a checkbox per row: word, part of speech, meaning, and "In: {packs}" chips. Words already in another station of this pack are disabled and say "Already in station {name}". A footer shows "{n} selected" (aria-live polite) and the button "Add {n} words" (disabled at 0). Result: toast "{created} added, {skipped} already here" and, if some were skipped or attached from existing, an `Alert` summary inside the page. States: loading = 6 skeleton rows; empty (no match) = "No words match" with a button "Create word" that opens the create dialog prefilled with the search text; error = `QueryError` in the dialog; initial (empty search) lists the first page of the filtered bank. Focus returns to "Add from word bank" on close.

Create word: the existing `WordModal`, extended to work with a station (no IELTS level field for non-IELTS packs, see 14.12). If the word already exists in the bank it is attached and the toast says "Already in the word bank: added the existing word."

AI draft: the existing `AiWordsModal`, opened for the station; the intro line says "{n} words already in this station are excluded" and "Only the topic name and your instructions are sent to the AI provider"; drafts are editable and are saved through the bulk call, with the result summary as above. Draft rows are never saved without the admin pressing Save.

States of the page: loading skeleton card; error `ErrorState` with retry and link to the pack (404 uses the "not found" variant); empty station = `EmptyState art="words"` with the three actions as buttons; saving states use `loading` on the buttons.

### 14.10 Learner impact summary (admin warnings)

| Admin action | Published and learners started | Control |
|---|---|---|
| Reorder stations, rename, add a topic, add words (appended) | Allowed | Persistent Alert only, no confirmation. Adding words may reopen a completed station: said in the Alert. |
| Remove a word from a station, move a word | Allowed | The dialog states that steps shift; shows the count of learners who started. |
| Distribute evenly | Allowed | Required checkbox ("I understand") and `confirm`. |
| Remove a station | Allowed | Destructive dialog; progress kept. |
| Delete a word from the bank | Allowed | Destructive dialog listing packs. |
| Unpublish or archive a pack | Allowed | Dialog states that learners lose access; progress kept. |
| Publish | Only with the rules of 14.8 | Blocking rule disables the button with printed reason. |

"Learners started" is a number from the API (`learners_started`); if the API does not provide it the Alert falls back to the generic sentence without a count (Q5).

### 14.11 Copy (EN and VI draft; to be added to `en.ts` and `vi.ts`; Vietnamese is a draft for review by a native speaker)

Learner side:

| Key (proposed) | English | Vietnamese |
|---|---|---|
| `vocabReview.groups.progress` | {topics} topics, {percent}% learned | {topics} chủ đề, đã học {percent}% |
| `vocabReview.groups.empty` | Ready-made vocabulary is not available yet. | Chưa có bộ từ vựng làm sẵn. |
| `vocabPacks.back` | Vocabulary | Từ vựng |
| `vocabPacks.continue` | Continue: {name} | Tiếp tục: {name} |
| `vocabPacks.counts` | {words} words, {stations} stations | {words} từ, {stations} trạm |
| `vocabPacks.difficulty.1` to `.5` | Beginner, Elementary, Intermediate, Upper intermediate, Advanced | Mới bắt đầu, Sơ cấp, Trung cấp, Trung cấp cao, Nâng cao |
| `vocabPacks.status.NOT_STARTED` / `IN_PROGRESS` / `COMPLETED` | Not started / In progress / Completed | Chưa học / Đang học / Hoàn thành |
| `vocabPacks.chip.continue` | Continue | Tiếp tục |
| `vocabPacks.chip.new` | New | Mới |
| `vocabPacks.empty.title` / `.text` | No packs are ready yet | Chưa có gói nào sẵn sàng |
| `vocabPacks.notFound` | This vocabulary group was not found. | Không tìm thấy nhóm từ vựng này. |
| `vocabRoadmap.packEyebrow` | {type} | {type} |
| `vocabRoadmap.pickPack` | Choose a pack | Chọn gói từ |
| `vocabRoadmap.packValue` | {name}, {range} | {name}, {range} |
| `vocabRoadmap.prevPack` / `.nextPack` | Previous pack: {name} | Gói trước: {name} |
| (next) | Next pack: {name} | Gói tiếp theo: {name} |
| `vocabRoadmap.stationWords` | {count} words | {count} từ |
| `vocabRoadmap.stationLabelWords` | Station {n}, {name}, {words} words, {percent} percent, {status} | Trạm {n}, {name}, {words} từ, {percent} phần trăm, {status} |
| `vocabRoadmap.packNotFound` | This pack was not found. | Không tìm thấy gói từ này. |

Admin side (namespace `admin.vocabulary`):

| Key (proposed) | English | Vietnamese |
|---|---|---|
| `types.title` | Types | Loại |
| `types.new` | New type | Thêm loại |
| `types.hideConfirm` | Learners will no longer see this type. Progress is kept. | Học viên sẽ không còn thấy loại này. Tiến độ được giữ lại. |
| `types.slugHelp` | Used in the address; cannot change later. | Dùng trong địa chỉ; không thể đổi sau này. |
| `packs.title` | Packs | Gói từ |
| `packs.new` | New pack | Thêm gói |
| `packs.orderHelp` | Packs are ordered by difficulty, then by this order. | Gói được sắp theo độ khó, sau đó theo thứ tự này. |
| `packs.belowTarget` | Below target | Chưa đủ mục tiêu |
| `packs.archiveText` | The pack disappears for learners. Their progress is kept and returns if you restore it. | Gói sẽ biến mất với học viên. Tiến độ được giữ và quay lại nếu bạn khôi phục. |
| `pack.impact` | {count} learners have started this pack. Adding, removing or moving words changes their steps and can lower their percentage. Reordering stations does not. | {count} học viên đã bắt đầu gói này. Thêm, xóa hoặc chuyển từ sẽ làm đổi các bước học và có thể làm giảm phần trăm. Đổi thứ tự trạm thì không ảnh hưởng. |
| `pack.impactNoCount` | Learners may have started this pack. Changing words can change their steps. | Có thể đã có học viên bắt đầu gói này. Đổi từ có thể làm đổi các bước học. |
| `pack.rule.blocking` | At least one station needs {count} words. | Cần ít nhất một trạm có {count} từ. |
| `pack.rule.small` | {count} stations have fewer than {min} words. | {count} trạm có ít hơn {min} từ. |
| `pack.rule.target` | The pack has {words} of the {target} target words. | Gói có {words}/{target} từ mục tiêu. |
| `pack.rule.empty` | {count} stations have no words and stay hidden from learners. | {count} trạm chưa có từ và sẽ bị ẩn với học viên. |
| `pack.publish` / `unpublish` | Publish / Unpublish | Xuất bản / Gỡ xuất bản |
| `station.reorder` | Reorder {name} | Đổi thứ tự {name} |
| `station.pickedUp` | Picked up {name}, position {n} of {total}. Use the arrow keys to move, Space to drop, Escape to cancel. | Đã chọn {name}, vị trí {n}/{total}. Dùng phím mũi tên để di chuyển, Space để thả, Escape để hủy. |
| `station.moved` | {name} moved to position {n} of {total}. | {name} đã chuyển đến vị trí {n}/{total}. |
| `station.dropped` | {name} dropped at position {n} of {total}. | Đã thả {name} tại vị trí {n}/{total}. |
| `station.cancelled` | Reorder cancelled. | Đã hủy đổi thứ tự. |
| `station.orderFailed` | Could not save the new order. | Không thể lưu thứ tự mới. |
| `station.addTopic` | Add topic | Thêm chủ đề |
| `station.existingTopic` / `newTopic` | Existing topic / New topic | Chủ đề có sẵn / Chủ đề mới |
| `station.restoreHint` | Its earlier words and learner progress come back. | Các từ và tiến độ trước đó sẽ quay lại. |
| `station.added` | {name} added as station {n} | Đã thêm {name} làm trạm {n} |
| `station.renameTitle` | Rename in this pack | Đổi tên trong gói này |
| `station.renameHelp` | Only changes the name in this pack. To rename the topic everywhere, use Topics. | Chỉ đổi tên trong gói này. Muốn đổi tên chủ đề ở mọi nơi, hãy dùng trang Chủ đề. |
| `station.removeTitle` | Remove {name} from this pack? | Gỡ {name} khỏi gói này? |
| `station.removeText` | The station and its {n} words leave this pack. Words stay in the word bank and in other packs. Learner progress on this station is kept and comes back if you add the topic again. | Trạm và {n} từ của trạm sẽ rời gói này. Các từ vẫn còn trong ngân hàng từ và trong gói khác. Tiến độ của học viên ở trạm được giữ và quay lại nếu bạn thêm lại chủ đề. |
| `station.few` | Fewer than {min} words | Ít hơn {min} từ |
| `station.none` | No words, hidden from learners | Chưa có từ, đang bị ẩn với học viên |
| `distribute.title` | Distribute evenly | Chia đều từ |
| `distribute.intro` | {words} words over {stations} stations is about {min} to {max} per station. | {words} từ chia cho {stations} trạm là khoảng {min} đến {max} từ mỗi trạm. |
| `distribute.hint` | A station works best with about 10 to 30 words. Consider adding or removing topics first. | Mỗi trạm phù hợp nhất với khoảng 10 đến 30 từ. Hãy cân nhắc thêm hoặc bớt chủ đề trước. |
| `distribute.moves` | {count} words will move between stations. | {count} từ sẽ chuyển giữa các trạm. |
| `distribute.even` | Stations are already even. Nothing to change. | Các trạm đã đều nhau. Không có gì để đổi. |
| `distribute.confirm` | I understand this changes steps for {count} learners. | Tôi hiểu việc này làm đổi các bước học của {count} học viên. |
| `distribute.apply` | Apply | Áp dụng |
| `distribute.done` | {count} words redistributed. | Đã chia lại {count} từ. |
| `words.addFromBank` | Add from word bank | Thêm từ ngân hàng từ |
| `words.create` | Create word | Tạo từ mới |
| `words.aiDraft` | AI draft | AI soạn nháp |
| `words.onlyNotInPack` | Only words not in this pack | Chỉ từ chưa có trong gói này |
| `words.inStation` | Already in station {name} | Đã có ở trạm {name} |
| `words.addN` | Add {count} words | Thêm {count} từ |
| `words.added` | {created} added, {skipped} already here | Đã thêm {created}, {skipped} từ đã có |
| `words.existingAttached` | Already in the word bank: added the existing word. | Từ đã có trong ngân hàng từ: đã thêm từ sẵn có. |
| `words.removeMenu` | Remove from this station | Gỡ khỏi trạm này |
| `words.deleteMenu` | Delete from word bank | Xóa khỏi ngân hàng từ |
| `words.removeTitle` | Remove {word} from this station? | Gỡ {word} khỏi trạm này? |
| `words.removeText` | The word stays in the word bank and in other packs. Learners keep their saved copy and review history. This shifts the steps of this station. | Từ vẫn còn trong ngân hàng từ và trong các gói khác. Học viên giữ bản đã lưu và lịch sử ôn tập. Việc này làm đổi các bước học của trạm. |
| `words.deleteTitle` | Delete {word} from the word bank? | Xóa {word} khỏi ngân hàng từ? |
| `words.deleteText` | This deletes the word everywhere it is used: {packs}. Learners keep a personal copy and their progress. This cannot be undone. | Việc này xóa từ ở mọi nơi đang dùng: {packs}. Học viên giữ bản sao cá nhân và tiến độ. Không thể hoàn tác. |
| `words.moveText` | Moves the word within this pack. The steps of both stations shift. | Chuyển từ trong gói này. Các bước học của cả hai trạm sẽ đổi. |
| `words.noOtherStation` | No other station | Không có trạm khác |
| `words.editEverywhere` | Changes apply everywhere this word is used. | Thay đổi áp dụng ở mọi nơi dùng từ này. |

Vietnamese runs about 20 to 30% longer than English: no fixed-width buttons or chips, chips may wrap, table headers may wrap to two lines, and the pack and station names come from `name_vi` fields which can be longer still (hence the 2-line clamp with `title`). A missing `name_vi` falls back to the English name (never an empty label).

### 14.12 States, accessibility, responsive, themes, motion

States checklist (every new surface has all of them): loading (skeleton in the final layout), empty (`EmptyState` with the next action), error (`QueryError` or `ErrorState` with retry and a way back), success (toast `role="status"` plus focus on the changed row), disabled (visible reason text, `aria-disabled` or `disabled`), saving (button `loading`). Server `reason` values map to inline messages: `duplicate_pack` (name or slug field), `pack_too_small` (checklist row), `topic_in_use` (Topics page delete dialog: "This topic is used in {n} packs. Remove it from them first."), `word_in_pack` (names the station), `pack_has_no_stations` (Distribute and bulk-intake buttons are disabled before the call), `rebalance_confirm_required` (confirm checkbox).

Accessibility:
- Focus order: pack picker and hub tiles are one tab stop each; journey: back link, h1, Continue button, strip slider (or prev/All/next controls), stations in map order, travel button. Admin pack detail: header actions, summary, Alert, checklist, then each station row: handle, "Edit words", row menu; the disclosure chevron comes right after the name. Modals trap focus, start on the first field (search field for the bank), and return focus to the opener; after deleting or removing a row, focus goes to the next row or, if none, to the list heading.
- Keyboard reorder as in 14.8, announced through one polite `role="status"` live region per list (not one per row). Handles are real `button` elements; drag is never the only way.
- Status and difficulty are text plus icon or dots, never colour alone; ring has the number; chips carry text. Contrast follows sections 2 and 7 (4.5:1 text, 3:1 UI, in both themes).
- Dynamic updates (preview loaded, selection count, word added) use polite live regions; errors use `role="alert"` only through the existing `FormAlert`/`Alert`.
- Learning-language separation: UI labels follow the UI locale; word headwords and example sentences carry `lang="en"`, Vietnamese meanings `lang="vi"`; type, pack and topic names are shown in the UI locale from their `name_en`/`name_vi`.

Responsive summary: learner hub grid 1, 2, 3 columns (320, 768, desktop); pack picker row tiles under 600 and card tiles from 600 (1, 2, 3 columns); journey map as today (compact under `COMPACT_WIDTH`), strip inline up to 4 (3 under 600) else prev/next. Admin: tables use `DataTable` priorities to hide columns on phones; pack detail rows wrap; the bank picker and distribute dialogs become full-screen sheets under 640px with the primary button in a sticky footer using `env(safe-area-inset-bottom)`; at least 44px targets (`--tap`), no horizontal page scroll at 320px.

Dark theme: only tokens are used. Ring track `--border`, arc `--accent`; chips use `Badge` variants; the group and pack pictures are static light pictures on a `--surface` tile, the same as the two existing ones (check there is no harsh glare in dark mode in the browser; if there is, dim `filter: brightness(.92)` only in `[data-theme='dark']`, a CSS-only tweak). Map art keeps its existing `night` variants. The drag-held row uses `--surface-raised` and an outline, never a shadow alone.

Reduced motion: tile hover lift off (existing rule); strip travel is instant (existing `useReducedMotion`); ring arc has no transition; dropped row does not animate into place; no new animation is introduced at all (no confetti, no entrance effects).

### 14.13 Component inventory

| Component | Decision |
|---|---|
| `GroupsCard`, `VocabGroupArt.tsx` | Reuse and change: data-driven tiles; add `ToeicGroupArt` and `GenericGroupArt` plus an `artFor(key)` lookup |
| `RoadmapPage`, `RoadmapMap`, `LevelTrack`, `LevelTravelButton` | Reuse and generalise (pack param, n stops, prev/next form, word-count line, placeholders only for `ielts`); no rewrite |
| Pack picker page, `PackTile` | New (feature-level): the tile is reused by the picker only, built on the `.vr-group` surface; justified by being a distinct screen |
| `ProgressRing` (small presentational SVG) | New only if no ring exists outside map art (not found while reading); reusable for station and deck progress later |
| `PackNav` (prev, next) | New, small, feature-level |
| `Card`, `Button`, `Badge`, `Skeleton`, `EmptyState`, `ErrorState`, `QueryError`, `Alert`, `FormAlert`, `Tabs`, `RadioGroup variant="cards"`, `Modal`, `ConfirmDialog`, `DataTable` and `RowAction`, `AdminPageHeader`, `useAdminMutation` | Reuse |
| `WordModal`, `AiWordsModal`, `TopicFormModal` | Reuse and extend (station mode, optional level, exclude count text); `TopicFormModal` fields reused for the "New topic" form |
| `SortableList` (grip handle, keyboard and long-press drag, live region, Move up and down fallback via menu) | New, admin-level; used by stations, and by words and packs if their order actions are upgraded later; implemented without a new dependency (ADR-009); if the pointer drag is costly, ship keyboard and menu only |
| `BankPickerModal`, `DistributeDialog`, `PackChecklist`, `StationRow` | New, feature-specific (admin vocabulary), composed of the reused pieces above; no generic abstraction |
| Design tokens | None added |

### 14.14 Open UX questions

1. Admin navigation: is there an existing admin sub-navigation pattern (the spell-pool page links) to extend, or should Types, Packs and Topics be tabs on one Vocabulary page?
2. Difficulty labels: five names (Beginner to Advanced) are a draft; should they follow CEFR (A1 to C1) or stay generic for all types? Should the dots show for Conversation, whose packs are mostly about size?
3. The "New" chip needs a field (for example `published_at` within 14 days and not started); should the API supply it, or is the chip dropped?
4. Journey strip with 4 packs on a phone: drawn stops need about 90px; confirm in a prototype whether 3 inline on phones is right or whether the strip should always become prev/next under 480px.
5. Is `learners_started` available per pack and per station from the API? If not, the impact Alert uses the generic wording and the confirmation checkbox says "learners may have started".
6. Maximum expected packs per type (the doc suggests about 6): if more than 12, add a filter on the picker by difficulty.
7. Station editor as a separate page (proposed) or an inline expanded editor on the pack page? A separate page is lighter for 30-station packs but adds a level of navigation.
8. Should the picker auto-skip to the journey for a type with exactly one pack? Default here: no (PO default 5); revisit if TOEIC ships with a single pack.
9. Moving a word to another pack's station is not offered here (moves stay inside a pack); confirm that is enough for editing.
10. Undo for Distribute evenly: not designed (server has no undo); confirm the dry-run preview is sufficient.
11. Pointer drag-and-drop for stations: required, or are the handle keyboard flow and the Move up and Move down menu items enough for the first release?
12. Conversation phrases: the word editor and bank picker show phrases with the part of speech "phrase"; confirm how they should look in the 12 character-wide match tiles and the station list (not designed here).
