# Exam Player UI Specification

Status: APPROVED (Product Owner approval, 2026-12-02). Remaining open questions resolve to their recommended defaults; external prerequisites (verification of timings and seed band tables, hosting capabilities, AI vendor and budget) stay open and are tracked in PHASE_2_REQUIREMENTS.md section 11.
Owner: ui-ux-designer
Scope: Phase 2 (Sprints 7-14) exam player shell and the Listening, Reading, Writing and Speaking workspaces, used by Practice, Part Test and Full Mock Test.
Related (written in parallel, referenced by path only): `docs/architecture/EXAM_ENGINE_ARCHITECTURE.md` (data model, attempts, autosave, timers), `docs/architecture/SPEAKING_RECORDING_ARCHITECTURE.md` (recording protocol), `docs/product/PHASE_2_*.md` (requirements).
Foundations reused, not redefined here: `DESIGN_TOKENS.md`, `COMPONENT_GUIDELINES.md`, `DESIGN_PRINCIPLES.md`, `README.md` (this folder); ADR-008 (plain CSS tokens), ADR-009 (no new dependencies without approval), ADR-010 (in-house i18n).

Inspection note: this spec was written after reading the design-system docs above, `frontend/src/components/ui/index.ts`, the i18n key layout in `frontend/src/i18n/messages/en.ts` and ADR-009/010. The files `docs/product/THEMING.md`, `docs/product/LOCALIZATION.md` and ADR-008 were not opened; their rules are taken from the design-system docs that cite them. The feature-folder location proposed in section 10 follows the folders named in `README.md` (`features/home`, `features/auth`, `features/account`), not a direct inspection of one.

---

## 1. Inspera reference analysis

### 1.1 Status of the reference

The Product Owner named an Inspera Assessment Player demo URL as the primary Exam UI/UX reference. The Main Session fetched it and it returned HTTP 403 (it needs an active assessment session). **The reference has not been inspected by anyone on this project. Nothing in this document describes what the Inspera player actually looks like or does.**

**PO update (2026-12-02):** the Product Owner chose to proceed on the assumptions A1-A10 below, without screenshots. This is PO-DECIDED. The reference is still uninspected and every assumption stays labelled "unverified"; the checklist in 1.4 is now optional and no longer blocks design work. Exam timing and rule defaults follow the official IELTS standard as configuration (see `docs/architecture/EXAM_ENGINE_ARCHITECTURE.md` section 4A and `docs/product/PHASE_2_REQUIREMENTS.md` section 3.1), not as values hard-coded in the UI.

No Inspera trademark, logo, asset, icon, copy or source code is used or may be used. The player is our own design built on our own tokens and components. "Inspired by exam UX patterns" in this document means only the general conventions listed in 1.2.

### 1.2 General computer-based-exam conventions we assume (unverified against the reference)

These are common to computer-based test players in general and are used as design assumptions. Each must be confirmed or rejected against the PO's screenshots (1.4).

| # | Assumed convention | Used in |
|---|---|---|
| A1 | Full-screen, chrome-free exam view: no site navigation, sidebar, promotion strip or footer. | Section 2 |
| A2 | Slim top bar with test/section identity on the left, a countdown, and status/controls on the right. | Section 3 |
| A3 | A persistent bottom bar with question numbers (navigator) and Previous / Next. | Sections 4, 5 |
| A4 | Reading is a two-pane split (passage left, questions right) with independent scrolling. | Section 6 |
| A5 | Answered, unanswered, current and flagged ("review") questions are visually distinct in the navigator. | Section 4 |
| A6 | A review/summary screen before final submit that lists unanswered and flagged questions. | Section 7 |
| A7 | Answers are saved continuously; leaving a question never loses the answer. | Section 11 |
| A8 | Timer can be hidden by the candidate, and warns near the end. | Section 3 |
| A9 | Listening audio is controlled by the exam (no free scrubbing in a formal test). | Section 6 |
| A10 | Neutral, low-saturation visual style with restrained colour so state colours stand out. | Section 2 |

### 1.3 Unknown (do not assume)

Everything not in 1.2 is unknown, including: exact layout, header contents and order, whether the navigator is top or bottom, how flagging is shown, whether a "Review" screen is a page or a panel, whether answers are saved on each change or on navigation, how the audio player looks, whether drag and drop is used for matching, highlight/notes/strike-through tools, text-size or contrast controls, how time warnings appear, how section transitions and instructions pages work, how submission and expiry screens read, what the connection-loss experience is, tablet and mobile behaviour, and whether the demo is representative of the IELTS-specific configuration.

### 1.4 Checklist of screenshots / recordings needed from the PO

Please capture (desktop first; tablet and phone if the demo allows) in light and, if available, any alternative theme:

1. Candidate start: instructions page, any equipment/sound check, "Start" confirmation.
2. Listening: a question screen while audio plays; the audio control area (volume, progress, any replay or pause); the transition between audio sections; an end-of-section screen.
3. Reading: a two-pane screen with a long passage; scroll behaviour of both panes; the divider (draggable or fixed).
4. One screenshot per question type present in the demo (multiple choice, T/F/NG, matching headings, gap fill, table, diagram or map labelling).
5. Navigator: closed state, open state if collapsible, and the four states (current, answered, unanswered, flagged). Where it sits and how it groups by part.
6. Flag/review control and where it lives; any highlight, notes or strike-through tools (select text, show menu).
7. Header close-up: what is shown, any hide-timer control, any help/settings/text-size control.
8. Timer warnings: screenshots at roughly 10, 5 and 1 minute remaining if available, and the time-expired state.
9. Review/summary screen and the final submit confirmation dialog.
10. After submit: the confirmation screen.
11. Writing: editor, word count position, Task 1/Task 2 switching.
12. Speaking (if the demo has it): any recorder or prompt screen. If not, say so.
13. Error states if reproducible: network lost (disable Wi-Fi), reconnecting, save failure, session timeout.
14. Same screens in a narrow window or tablet to see responsive behaviour.
15. Screen recordings (10-30 s) of: moving between questions, flagging, opening the navigator, answering a drag/drop question (if any), and audio start.
16. Any keyboard behaviour the PO knows (shortcuts, Tab order).

Until these arrive, sections 2-6 are proposals built on 1.2 only.

---

## 2. Overall layout and design direction

Goal: feel like a calm, professional computer-based exam, not a quiz or LMS page. Clarity over decoration (DESIGN_PRINCIPLES). No new design language, tokens or colours.

- **Own route layout.** `ExamPlayerLayout` replaces the public shell and the signed-in 3-column shell for exam routes. It has no sidebar, right rail, info bar, public footer, Zalo button or banner. It is a full-viewport (`100dvh`) grid: header, workspace (fills and scrolls internally), footer. The page itself never scrolls; panes scroll.
- **Surfaces.** Page `--bg`; header, footer and panes on `--surface`; separators `--border`; no gradients (`--grad-aurora` is not used inside the player); no glass; no emoji or hero art; no decorative animation. Only `--shadow-sm` at most.
- **Typography.** Inter via existing tokens. Passage and question body at `--fs-body` (16px minimum) with `--lh-body`; passage column constrained to roughly 68ch inside its pane. Numbers use tabular figures (timer, counts, navigator).
- **Colour use.** Brand and semantic tokens only. State is always icon + text/shape + colour, never colour alone.
- **Motion.** None during an active exam except the spinner of a pending action and the recording indicator (see 11.3). Everything else is instant. Dialogs use existing `Modal` behaviour (reduced-motion handled globally).
- **Theme and language controls** (ThemeToggle, LanguageSwitcher) are available in the header overflow of the player so a candidate can change them; the UI language changes chrome only (section 13). Whether to allow switching mid-exam is an open question.
- **Content width.** Workspace uses the full viewport (not `--container`), with inner pane padding `--space-4` / `--space-6`.

---

## 3. Header spec (`ExamHeader`)

Height: use the existing `--header-h` token (no new token). Open question 4 asks whether a more compact exam header is wanted. Background `--surface`, bottom 1px `--border`, `position: static` inside the player grid (not sticky; the grid keeps it in place).

Desktop (>= 1024px), left to right:

| Zone | Content | Notes |
|---|---|---|
| Left | Exam title (e.g. "IELTS Academic Mock Test 3") above, skill + section/part (e.g. "Reading - Passage 2") below | Title `--fs-sm` 600, truncated to one line with full text in `title` and in the Exam info dialog; section line `--text-muted` `--fs-xs`. No site logo link (leaving is only via exit dialog). |
| Centre | `ExamTimer` | See below |
| Right | `SaveStatusIndicator`, `ConnectionIndicator`, then controls: Help/Instructions, Theme, Language, Exit | Icons are lucide 20px with visible text only for the two status indicators |

`ExamTimer`
- Shows remaining time `mm:ss` (`h:mm:ss` from 1 hour), `--fs-h4`, weight 700, tabular figures, clock icon, `--text`. "Prominent but quiet": no background until a warning threshold.
- Threshold styling (configurable, defaults are proposals): at 10 min remaining, no change; at 5 min, `--warning` text + warning icon; at 1 min, `--error` text + alert icon and the text "Less than 1 minute" is visible beside it. Colour is never the only signal.
- Hide/show timer button (assumption A8): when hidden shows an icon-only clock with the label "Show timer"; the timer re-appears automatically at the 5-minute and 1-minute thresholds. Controlled by flag `timer.allowHide`.
- Time source: remaining time is computed from the server deadline (section 11.4), never from a client-only count.
- If no timer applies (Practice, flexible), show elapsed time (count-up) only if `timer.showElapsed` is on; otherwise omit the zone.
- Multiple timers: the header shows the one for the active scope (section, or Speaking part). Secondary timers (Speaking prep / response) live in the workspace (section 6.4).

`SaveStatusIndicator`: icon + short text, `--fs-xs`; states from 11.2: "Saved", "Saving...", "Not saved - retrying". Text hidden below 1024px except in error state (icon only + `aria-label`).

`ConnectionIndicator`: shown only when not "online" in steady state? Decision: always rendered as a small icon with `aria-label` (Wifi / WifiOff / reconnecting spinner) so the layout never jumps; text appears in "connection lost" and "reconnecting" states. Open question 11.

Tablet (640-1023): title is one line (exam title hidden, section line only; full title in info dialog); timer stays centred; status text hidden; controls collapse into an overflow `Menu` (theme, language, help, exit).
Mobile (< 640): two-zone header: left section name, right timer + overflow `Menu`. Status icons sit next to the timer.

Vietnamese: section names and "Less than 1 minute" ("Còn dưới 1 phút") are longer; header zones use `min-width: 0` and truncate the left zone first; the timer never truncates.

Accessibility: `<header role="banner">` replaced by landmark `banner` of the layout; the timer region is not a live region (section 12.3).

---

## 4. Question navigator spec (`QuestionNavigator`, `QuestionNavigatorItem`)

Purpose: show where the candidate is and the answered/unanswered/flagged status, with quick navigation. Used for Listening and Reading (numbered questions). Writing and Speaking use a smaller task/part navigator (variants in 4.5), not a separate component.

### 4.1 Item states

| State | Visual (shape + colour + text) | Accessible name example |
|---|---|---|
| Unanswered | `--surface`, 1px `--border-strong`, number `--text` | "Question 7, not answered" |
| Answered | fill `--primary`, number `--on-primary`, small check mark inside corner | "Question 7, answered" |
| Current | 2px `--accent` ring (outside), plus `aria-current="true"`; combines with answered/unanswered/flagged | "Question 7, current, not answered" |
| Flagged | small flag icon in the top-right corner, border `--warning`; combines with answered/unanswered | "Question 7, flagged for review, answered" |
| Disabled / locked (e.g. earlier section, no back-navigation) | opacity .5, `aria-disabled="true"`, not clickable | "Question 3, locked" |

A question with multiple inputs (e.g. "Choose TWO") counts as answered only when all required inputs are filled; partial = unanswered with a small dot (partial answer) - open question 9 asks whether partial should be its own state. Focus ring uses the shared `--focus-ring`.

Item size: 36px on pointer devices (`--control-h-sm`), 44px on `(pointer: coarse)` (`--control-h-md`). Radius `--r-sm`. Items are `<button type="button">`.

### 4.2 Structure and grouping

- Items are grouped by Part/Passage/Section with a small group label ("Part 1", "Passage 2"). Group of items is a `<ul>` inside `<nav aria-label="Questions">`.
- Legend (Answered, Unanswered, Flagged, Current) is available via the `?` button in the navigator (a small popover or the help dialog); icons make the legend text-only-capable.
- A summary line "12 of 40 answered" (`--fs-xs`, `--text-muted`) appears in the navigator header; not live.
- Multi-question groups ("Questions 14-18") may be shown as a range item in the footer bar on mobile (see 4.4) but individual items remain reachable in the expanded navigator.

### 4.3 Placement and collapse

| Viewport | Placement | Behaviour |
|---|---|---|
| Desktop >= 1024 | Persistent strip in the footer area (A3 assumption): current part's items expanded, other parts collapsed to "Part 2: 5 of 13" buttons that expand on click | 40 items remain reachable in at most two rows; horizontal overflow is wrapped, never scrolls sideways |
| Tablet 640-1023 | Same strip, wrapped to two rows; part groups collapsed except the current | |
| Mobile < 640 | Footer shows only "Question 7 of 40" + a "Questions" button; the button opens the full navigator in an existing `Modal` bottom sheet (`size` sm, solid `--surface`) | Choosing an item closes the sheet and moves focus to that question |

Collapse is user-driven (`aria-expanded` button, `aria-controls`). In Practice mode where the navigator may be hidden entirely, flag `navigation.showNavigator`.

### 4.4 Behaviour

- Click/Enter/Space on an item scrolls the question into view in the question pane, moves focus to the question heading (`tabIndex={-1}`) and, for Listening, does not affect audio.
- Navigation across a locked boundary (section or part that cannot be revisited) is disabled by the configuration, not by the component (section 8).
- The navigator reads only status data (`questionId`, `number`, `answered`, `flagged`, `locked`); it never receives answer content or answer keys.

### 4.5 Task and part variants (Writing, Speaking)

Same item component with text labels ("Task 1", "Task 2"; "Part 1", "Part 2", "Part 3"), a status icon (not started, in progress, saved, locked) and the same current/locked rules. In Speaking, items are not freely clickable in Full Mock (flag `navigation.mode = sequential`).

---

## 5. Footer navigation (`ExamFooter`)

Layout (desktop): left = navigator (section 4); right = action buttons. On mobile the footer is two rows: row 1 `Question 7 of 40` + "Questions" button; row 2 Previous / Next buttons side by side, each 50% width.

| Control | Component | Visible when | Disabled when |
|---|---|---|---|
| Previous | `Button` secondary, left chevron | `navigation.allowPrevious` | first item or locked boundary |
| Next | `Button` primary, right chevron | always, except on the last item | locked boundary or `navigation.nextRequiresAnswer` unmet |
| Flag for review | `Button` ghost with `aria-pressed`, flag icon + text | `review.allowFlag` | never |
| Review | `Button` secondary | `submit.useReviewScreen` and on the last item of a section (or always, configurable) | |
| Submit / Finish section | `Button` primary (replaces Next on the last item) | `submit.allowSubmit` | while saving a submission |

Rules:
- Buttons reflect the actual exam configuration; unavailable controls are removed rather than disabled when the configuration can never allow them (e.g. no Previous in forward-only mode), and disabled with `aria-disabled` plus an explanation only when temporarily unavailable.
- Footer is not sticky over content: it is its own grid row, so it never covers answers on mobile; bottom padding includes `env(safe-area-inset-bottom)`.
- Labels: "Previous" / "Next" / "Flag for review" / "Review" / "Submit"; Vietnamese strings allowed to wrap onto two lines at mobile; buttons use `min-width` and never truncate text.
- Focus after Next/Previous: moves to the new question heading, not to the button, and the button keeps its position so repeated Enter works.

---

## 6. Wireframes

ASCII, not pixel exact. `[ ]` = control, `(*)` = answered, `( )` = unanswered, `F` = flagged, `>` = current.

### 6.1 Listening, desktop

```
+----------------------------------------------------------------------------------+
| IELTS Academic Mock 3 | Listening - Part 2     [ 24:18 ]    Saved  Online  ?  ... |
+----------------------------------------------------------------------------------+
| AUDIO  [pause*] -----o--------------------  02:10 / 07:40   Vol [---o--]          |
| Now playing: Part 2 (Questions 11-20)             (* only if the mode allows)     |
+----------------------------------------------------------------------------------+
| Questions 11-15                                                                  |
| Choose the correct letter, A, B or C.                                            |
|                                                                                  |
| 11  What is the main purpose of the talk?                                        |
|     ( ) A  ...    ( ) B  ...    ( ) C  ...                                       |
| 12  ...                                                                          |
|                                                                                  |
| Questions 16-20  Label the map.  (image left, answer selects right)              |
|   [ map image ]        16 [ Select v ]  17 [ Select v ]  ...                      |
+----------------------------------------------------------------------------------+
| Part1 5/10 | Part2 [11 12 13 14 15 16 17 18 19 20] | Part3 0/10 | Part4 0/10     |
|                              [Flag]  [< Previous]  [Next >]  [Review]            |
+----------------------------------------------------------------------------------+
```

Listening has one scrolling question column (no passage). Audio bar is a non-scrolling row below the header.

### 6.2 Reading, desktop

```
+----------------------------------------------------------------------------------+
| IELTS Academic Mock 3 | Reading - Passage 1          [ 42:05 ]   Saved  Online ...|
+----------------------------------+-----------------------------------------------+
| READING PASSAGE 1                | Questions 1-6                                 |
| Title of the passage             | Do the statements agree with the passage?     |
|                                  | 1  statement ...  [ True | False | Not given ]|
| A  Paragraph text ...            | 2  ...                                        |
| B  Paragraph text ...  (scroll)  | Questions 7-13  (scroll independently)        |
| C  ...                           | 7  Complete the notes ... [______]            |
+----------------------------------+-----------------------------------------------+
| Passage1 [> 2 3 4 5 6 7 ... 13] | Passage2 0/13 | Passage3 0/14                  |
|                              [Flag]  [< Previous]  [Next >]  [Review]            |
+----------------------------------------------------------------------------------+
```

### 6.3 Reading, tablet portrait / mobile

```
+------------------------------+
| Reading - P1     [42:05] [...]|     header: section, timer, overflow menu
+------------------------------+
| [ Passage ]  [ Questions ]   |     Tabs (existing); remembers scroll per tab
+------------------------------+
| Questions 1-6                |
| Do the statements agree ...  |
| 1  statement ...             |
|    ( ) True ( ) False ( ) NG |
| 2  ...            (scrolls)  |
+------------------------------+
| Question 1 of 13  [Questions]|     opens navigator bottom sheet
| [< Previous]      [Next >]   |
+------------------------------+
```

Tablet landscape (>= 900px wide in practice, still below 1024px): keep the split with a 45/55 ratio if both panes are at least 360px wide; otherwise use the tab layout above. The rule is based on available width, not device name (section 9).

### 6.4 Writing, desktop

```
+----------------------------------------------------------------------------------+
| IELTS Academic Mock 3 | Writing - Task 2             [ 38:00 ]   Saved  Online ...|
+----------------------------------+-----------------------------------------------+
| WRITING TASK 2                   |  [ editor: Textarea, large, vertical resize ] |
| You should spend about 40 min.   |                                               |
| Write at least 250 words.        |                                               |
| (prompt text, chart/image)       |                                               |
|                                  |  Words: 134      Last saved 10:41             |
+----------------------------------+-----------------------------------------------+
|  Task 1 (*)  Task 2 [>]                      [< Previous]  [Next >]  [Submit]    |
+----------------------------------------------------------------------------------+
```

Word count is visual only (not a live region). "Write at least N words" is guidance, never a blocker. Mobile: prompt/editor become tabs (as 6.3).

### 6.5 Speaking, desktop

```
+----------------------------------------------------------------------------------+
| IELTS Academic Mock 3 | Speaking - Part 2             Prep 00:42   Saved  Online  |
+----------------------------------+-----------------------------------------------+
| PART 2                           |  RECORDER                                     |
| +------------------------------+ |   Mic: Ready                                  |
| | CUE CARD                     | |   [ level meter ||||||---- ]                  |
| | Describe a place you ...     | |                                               |
| | You should say:              | |   Status:  PREPARING  00:42                   |
| |  - where it is               | |   [ Start speaking now ]                      |
| |  - ...                       | |                                               |
| +------------------------------+ |   (state buttons per 11.3)                    |
+----------------------------------+-----------------------------------------------+
| Part 1 (*)   Part 2 [>]   Part 3 ( )                         [Next part >]       |
+----------------------------------------------------------------------------------+
```

Prompt side (left) shows the question or cue card; recorder side (right) shows the state, timers and controls. Part 1 and 3 show one question at a time ("Question 2 of 6") above the recorder.

### 6.6 Speaking, tablet / mobile

```
+------------------------------+
| Speaking - Part 2 [00:42][..]|
+------------------------------+
| CUE CARD                     |
| Describe a place you ...     |
|  - where it is  - ...        |
+------------------------------+
| (*) RECORDING        01:12   |   status text + icon, large
| [ level ||||||---- ]         |
| [      Stop recording      ] |   full-width, 52px (--control-h-lg)
+------------------------------+
| Part 2 of 3     [Next part >]|
+------------------------------+
```

On phones the recorder stays below the prompt (no tabs: prompt and recorder are one short column). The primary recorder button is full width at `--control-h-lg`.

---

## 7. Submission workflow

### 7.1 Flow

1. Candidate presses **Review** (or Submit/Finish on the last item). Screen `SubmissionSummary` replaces the workspace (same layout, not a new route).
2. Summary shows counts and a per-question grid; candidate may jump back to any question (subject to the configuration) or continue.
3. **Submit** opens `SubmissionConfirmationDialog` (existing `Modal`, `role="alertdialog"`).
4. Confirm: `submission pending` state; controls disabled; duplicate submission prevented (single in-flight request with an idempotency key, per the architecture doc).
5. On success: `submitted` screen. In Full Mock, the next section's instructions or the final screen follows.
6. Error: stay on the summary, keep answers, show retry (7.4).

### 7.2 `SubmissionSummary`

- Heading "Review your answers" (focus target on open). Subtitle names the section.
- Counts row: Total, Answered, Unanswered, Flagged (`--fs-h3` numbers, `--fs-sm` labels). Text only, no charts.
- Warning (`Alert` tone `warning`) when unanswered > 0: "You have {n} unanswered questions. You cannot change answers after submitting." Else info `Alert`: "All questions are answered."
- Grid of items identical to navigator items (reuse `QuestionNavigatorItem`) grouped by Part; plus filter buttons "All / Unanswered / Flagged" (a `RadioGroup` or `Tabs`-style toggle; reuse existing).
- Actions: "Return to questions" (secondary), "Submit" (primary). For mid-exam section submission in Full Mock the label is "Finish section".
- Answers shown here as status only, not answer content (no key exposure; content already on client belongs to the candidate).
- Whether the summary is mandatory before submit is a flag `submit.useReviewScreen`.

### 7.3 `SubmissionConfirmationDialog`

- Title: "Submit your answers?"; body: counts ("38 answered, 2 unanswered, 1 flagged") and consequence ("After submitting you cannot change your answers.") - consequence text is conditional on `submit.lockOnSubmit` (Practice may allow retry).
- Buttons: Cancel (secondary, initial focus - alertdialog rule) and Submit (primary). On mobile, existing bottom-sheet layout.
- While pending: confirm shows `loading`, Cancel/Esc/backdrop disabled (existing `Modal` submitting state).

### 7.4 Submission states

| State | UI |
|---|---|
| Pending | Dialog confirm button loading; workspace inert beneath; status text "Submitting..." (polite live region) |
| Success (submitted) | Full-page state inside the layout: check icon, "Your answers were submitted", server timestamp (formatted by locale), next action: "View results" / "Continue to next section" / "Back to dashboard" per mode. No Back to the exam |
| Failure (network/server) | `Alert` error inside the dialog or summary: "We could not submit your answers. Your answers are kept. Try again." + "Try again" button. Never discards state; never auto-closes |
| Already submitted (duplicate / other tab) | `ErrorState`-style info: "This attempt was already submitted." with link to results; answers read-only |
| Expired | See 7.5 |

### 7.5 Expired state

- Timer reaches zero (or the server reports expiry on any request): a non-dismissible `Modal` ("Time is up") opens: "Your time has ended. Your answers are being submitted." (if `timer.autoSubmitOnExpiry`) or "Review is no longer possible; submit now" (if config requires manual submit). Inputs become read-only immediately at zero.
- Server decides: the client does not trust its own zero; when the server rejects a late save the UI shows "Some changes after the end time were not saved" with the count only if the architecture doc defines a grace window (open question 7).
- Full Mock section expiry: modal then automatic move to the next section's instructions page after the user presses "Continue" (or automatically after a delay? open question 8). Listening ends when the audio ends or time expires per configuration, not by timer alone (assumption; open question 6).
- Expired sessions where the candidate was offline at expiry: on reconnect, show the same "Time is up" state with the submitted/not-submitted truth from the server.

### 7.6 Exit (`ExamExitDialog`)

Exit control opens a `ConfirmDialog` (destructive style not used; neutral). Copy depends on mode: Practice - "Leave this practice? Your progress is saved and you can resume."; Part Test / Full Mock - "Leave the exam? The timer keeps running and you can rejoin until time ends." (assumes server timer continues; open question 6). No "Exit and discard" option exists in formal modes.

---

## 8. Mode behavior matrix (configuration flags, not hard-coded)

Components read a typed `ExamPlayerConfig` delivered with the attempt (part of the snapshot; see architecture doc). Components never test `mode === 'practice'`; they test flags. Mode only supplies defaults. All defaults below are **proposals**; none is a confirmed requirement. `-` = flag irrelevant.

| Flag | Practice | Part Test | Full Mock |
|---|---|---|---|
| `timer.kind` (`none`/`elapsed`/`countdown`) | none or elapsed, optional | countdown | countdown per section |
| `timer.allowHide` | n/a | true | true |
| `timer.autoSubmitOnExpiry` | n/a | true | true |
| `timer.pausable` | true | false | false |
| `navigation.mode` (`free`/`sequential`/`sectionLocked`) | free | free within the part | free within section, sectionLocked across |
| `navigation.allowPrevious` | true | true | true within section |
| `navigation.showNavigator` | true | true | true |
| `review.allowFlag` | true | true | true |
| `submit.useReviewScreen` | optional | true | true |
| `submit.lockOnSubmit` | false (retry allowed) | true | true |
| `feedback.timing` (`immediate`/`afterSubmit`/`none`) | immediate or afterSubmit | afterSubmit | afterSubmit (overall results) |
| `feedback.showExplanations` | true after answer/submit | after submit | after submit |
| `feedback.revealAnswerKey` | only after the attempt per policy | after submit | after submit |
| `audio.replayAllowed` | true | false | false |
| `audio.pauseAllowed` | true | false | false |
| `audio.seekAllowed` | true | false | false |
| `audio.autoAdvanceSections` | false | true | true |
| `tools.highlight` / `tools.notes` | true | optional | optional (unconfirmed) |
| `writing.showWordCount` | true | true | true |
| `writing.allowPaste` / `writing.spellcheck` | true / true | open question | open question |
| `speaking.prepTimer` / `responseTimer` | optional | per config | per config |
| `speaking.allowPause` | true if supported | false | false |
| `speaking.playbackBeforeSubmit` | true | true if config | false (unconfirmed) |
| `speaking.allowReRecord` | true | limited | false |
| `speaking.order` | free | sequential | sequential, exam-controlled |

Implementation rule: unknown flags default to the strictest safe value (no feedback, no answer key, no replay). Answer keys and explanations are never part of the config sent during an active attempt; feedback after answer in Practice is a separate server response (architecture doc).

---

## 9. Responsive behavior

Breakpoints align with existing tokens: mobile < 640, tablet 640-1023, desktop >= 1024 (documented min-width constants 640 / 1024; see `DESIGN_TOKENS.md` section 4). Use the existing `useMediaQuery` hook; no new breakpoints.

| Element | Desktop >= 1024 | Tablet 640-1023 | Mobile < 640 |
|---|---|---|---|
| Layout | Header / workspace / footer grid | Same | Same |
| Reading / Writing panes | Side by side 50/50 (default), independent scroll | Side by side only if each pane >= 360px; otherwise tabs | Tabs (Passage / Questions) via existing `Tabs`, scroll position remembered per tab |
| Listening | One question column + audio row | Same | Audio row stays at top, compact (play state + time; volume in a `Menu`) |
| Speaking | Two panes: prompt / recorder | Two panes if wide enough, else stacked | Stacked single column |
| Navigator | Full strip in footer | Wrapped strip | Button + bottom sheet |
| Header | Full | Overflow `Menu` | Section + timer + overflow |
| Touch targets | 36px items | 44px coarse | 44px; recorder primary 52px |
| Dialogs | Centred `Modal` | Centred | Bottom sheet (existing) |

Rules:
- No horizontal overflow at 320px; long tables (table completion) wrap cells or use a focusable `role="region"` scroll container with a label (existing DataTable `scroll` pattern), because exams must not scroll the whole page sideways.
- Images/diagrams scale to the pane width; large diagrams get a "View full size" `Modal` (functional need: labelling).
- Orientation change keeps answers, scroll positions and audio/recording state; layouts re-evaluate on resize.
- Soft keyboard on mobile: the question pane scrolls so the focused input is visible; the footer is not fixed over content, so no overlap fix is needed.
- Desktop is never compromised for tablet/mobile (project rule).
- Split divider: fixed 50/50 by default. A draggable, keyboard-operable divider (`role="separator"`, arrow keys) is optional (open question 10).

---

## 10. Component hierarchy

Names from the brief, adapted to project conventions (PascalCase files, plain CSS per component, feature folder). Proposed location `frontend/src/features/exam-player/` (shell + workspaces); pure state logic (player state machine, timer math, recorder state machine, answer-save queue) lives in plain TypeScript modules without DOM/React imports so it can be reused by a future React Native app (mobile-readiness rule), with browser adapters (MediaRecorder, localStorage, audio element) kept separate.

```
ExamPlayerLayout                         route-level shell: grid, landmarks, error boundary
  ExamInstructions                       pre-start / between-section page (uses Card, Button, Accordion for details)
  ExamHeader
    ExamTitle                            (inline in ExamHeader, not a separate component unless reused)
    ExamTimer
    SaveStatusIndicator
    ConnectionIndicator
    ExamControls                         Help, Theme (ThemeToggle), Language (LanguageSwitcher), Exit; Menu on small screens
  ExamWorkspace                          chooses skill workspace by section type; owns split/tab responsive logic
    ListeningWorkspace
      AudioPlayer                        exam audio (new, see below)
      QuestionPanel
    ReadingWorkspace
      PassagePanel                       independent scroll, optional highlight tool
      QuestionPanel
    WritingWorkspace
      WritingPrompt
      WritingEditor                      wraps existing Textarea + word count
    SpeakingWorkspace
      SpeakingPrompt                     question or cue card
      RecorderPanel                      state display + controls + level meter
        RecorderControls
    QuestionPanel                        renders groups: instruction text + QuestionGroup
      QuestionGroup
        AnswerPanel                      picks the answer component by question type (section 14)
          MultipleChoiceAnswer / MultiSelectAnswer / TrueFalseNotGivenAnswer
          SelectMatchAnswer / GapInputAnswer / ShortAnswerInput (names indicative)
  SubmissionSummary                      replaces ExamWorkspace when reviewing
  ExamFooter
    QuestionNavigator
      QuestionNavigatorItem
    ExamFooterActions                    Previous, Next, Flag, Review, Submit
  SubmissionConfirmationDialog           Modal alertdialog
  ExamExitDialog                         ConfirmDialog
  ExamStatusDialogs                      expired, connection lost (Modal, non-dismissible variants)
```

### 10.1 Reusable existing components (no change)

`Button`, `Modal` / `ConfirmDialog` (non-dismissible and bottom-sheet behaviour exist), `Alert`, `Badge`, `Skeleton` / `SkeletonRegion`, `ErrorState`, `EmptyState`, `Tabs` / `TabPanel` (pane switch on small screens), `Menu` / `MenuItem` (header overflow, volume), `Textarea`, `TextField`, `Select`, `Checkbox`, `RadioGroup` (multiple choice, T/F/NG), `FormField`, `Meter` (mic level), `Accordion` (instruction details), `ThemeToggle`, `LanguageSwitcher`, `useReducedMotion`, `useMediaQuery`, `Toast` (only for non-critical info; exam-critical messages are inline), tokens and global focus/visually-hidden rules.

### 10.2 New components needed (justified)

| Component | Why existing ones are not enough |
|---|---|
| `ExamPlayerLayout` | No full-viewport, chrome-free layout exists. |
| `ExamHeader`, `ExamTimer` | Timer with server sync, thresholds and milestone announcements is exam-specific. |
| `SaveStatusIndicator`, `ConnectionIndicator` | Status model (11.2) is new; may be one component with two instances if code stays small. |
| `ExamWorkspace` (split/tab responsive pane) | No split-pane exists; implemented with CSS grid and `Tabs`, no dependency. |
| `QuestionNavigator`, `QuestionNavigatorItem` | New state model; item also reused by `SubmissionSummary`. |
| `ExamFooter` (+ actions) | Exam-specific control set driven by config. |
| `SubmissionSummary` | New. |
| `AudioPlayer` (exam) | Native `<audio>` with exam rules (no seek, no replay); controls styled with existing Button and a `Meter`-like progress; no library. |
| `RecorderPanel` / `RecorderControls` | New; state machine in 11.3. |
| `QuestionPanel`, `QuestionGroup`, `AnswerPanel` + answer components in section 14 | Question rendering; built from existing form fields wherever possible. |
| `GapInputAnswer` (inline gap input) | Inline text field inside sentences/tables is not provided by `TextField`. |
| `PassagePanel` | Scrollable region with paragraph labels (A, B, C) and optional highlight. |

Not new: `ExamExitDialog` and `SubmissionConfirmationDialog` are thin compositions of `ConfirmDialog`/`Modal` (kept as named wrappers only for readability and i18n; no new variants). `ExamInstructions` is a page composed from `Card`, `Accordion`, `Button`.

### 10.3 Design-system changes

- No new colour, spacing, radius or motion tokens are proposed. The header uses `--header-h`; the audio progress, mic level and highlight use existing tokens (highlight background `--warning-soft`, text `--text`).
- Contrast of every new combination (answered `--on-primary` on `--primary`, flagged `--warning` border on `--surface`, highlight on `--warning-soft`) should be added to `frontend/src/styles/tokens.contrast.test.ts` when implemented; this spec does not claim they were measured.
- `COMPONENT_GUIDELINES.md` should gain one pointer to this document when approved. This spec adds no new Button/Modal variants.
- If the PO wants a compact exam header height or a draggable divider, that would be a new token/behaviour and needs explicit approval (open questions 4, 10).

---

## 11. Interaction and state specification

### 11.1 Player states

| State | Entered when | UI | Allowed actions |
|---|---|---|---|
| initializing | Route opens; attempt and config loading | Skeleton of header/workspace; `SkeletonRegion` label "Loading exam" | none |
| init-failed | Load error / no entitlement / forbidden | `ErrorState` (inline/403 variants) with "Try again" or "Back to dashboard" | retry, exit |
| ready (instructions) | Loaded, not started | `ExamInstructions`; for Listening, sound-check step (assumption) | Start, exit |
| in progress | Started | Normal workspace | all per config |
| saving | An answer change is being sent | `SaveStatusIndicator`: "Saving..." (appears only if saving takes > 500ms) | all (non-blocking) |
| saved | Last change persisted | "Saved" (quiet; fades to neutral) | all |
| connection lost | Request fails or `offline` | Header shows WifiOff + text "Connection lost"; inline `Alert` warning at the top of the workspace: "You are offline. Keep answering; we will save when you reconnect." only if answers are queued locally (depends on the architecture decision on local buffering) | continue answering, no submit |
| reconnecting | Retrying with backoff | Spinner + "Reconnecting..." | same |
| (reconnected) | Success | Indicator returns to "Saved" after the queue flushes; one polite announcement "Connection restored. Answers saved." | |
| submission pending | Confirm pressed | 7.4 | none |
| submitted | Server confirmed | 7.4 | results / next |
| expired | Server deadline passed | 7.5 | per config |
| locked / read-only | After submit or expiry or in review mode | inputs `readOnly`, banner "Read-only" | navigate to review |

Server is the source of truth for state after reconnect. Honest copy: never show "Saved" while a change is unconfirmed; never claim answers are stored locally unless that is implemented (open question 12).

### 11.2 Autosave and recovery UX

- **Trigger.** Choice inputs save immediately on change (debounced 300ms and batched). Text inputs (gap, short answer) save after typing pauses (~1s) and on blur. Writing saves after typing pauses (~2-3s) and at least every N seconds while typing; on navigating away and on `visibilitychange`/`pagehide` (best effort). Exact intervals belong in the architecture doc; values here are proposals.
- **Order and concurrency.** One in-flight batch at a time; later changes coalesce. A version/sequence number prevents an older response from overwriting newer input (architecture doc); the UI never reverts text the candidate has typed since the request.
- **Indicator** `SaveStatusIndicator` (aria-live off by default, see 12.3):
  - Saved: check icon, "Saved" `--text-muted`.
  - Saving: spinner (static "..." under reduced motion), "Saving...".
  - Failed (will retry): alert icon, `--warning`, "Not saved - retrying"; after repeated failure (e.g. 3 attempts or 30 s) `--error` and an inline `Alert`: "We could not save your answers. Check your connection. Do not close this page."
  - "Last saved 10:41" appears as secondary text in Writing only.
- **Refresh / reconnect recovery.** After a page refresh or a new session, the player re-fetches the attempt: answers, flags, current position and the server deadline. A brief notice (`Alert` info, dismissible, polite): "We restored your answers." If a local unsent buffer exists and differs from the server (only if implemented), ask the candidate: "Restore unsaved changes?" with Restore / Discard. Position restores to the last question; Listening audio resumes only where `audio.resumeAfterRefresh` allows (unknown; open question 6).
- **Conflict (second tab / device).** If another session takes over: non-dismissible `Modal` "This exam is open in another window" with "Use this window" / "Leave" (architecture decision pending; open question 12).
- **Leaving the page.** `beforeunload` confirmation while there are unsaved changes or an active recording/upload (browser-generic text, cannot be customised).
- **Speaking recording.** The autosave indicator also reflects upload status of segments; see 11.3.

### 11.3 Speaking recorder states

Display rule: the current state is always a text label plus icon plus colour, shown in a persistent status row (`RecorderPanel`), e.g. "Recording 01:12". Controls are real buttons. Recording indicator uses a red-toned dot (`--error`) with a steady glow; the only permitted animation is a slow 1s blink of the dot, replaced by a static dot under reduced motion (the text carries the meaning).

| State | Meaning | Status text (en) | Controls shown | Notes |
|---|---|---|---|---|
| unsupported | No MediaRecorder / no secure context (not HTTPS) / no mic | "Recording is not available in this browser or connection" | Help link, exit | `Alert` error; cannot proceed in Full Mock; Practice offers alternative only if the PO decides (open question 14) |
| idle | Part loaded, nothing requested | "Ready to start" | "Check microphone" (primary) | Mic permission not requested until the user acts |
| permission-prompt | Browser prompt open | "Waiting for microphone permission" | none (spinner) | Text explains: "Allow the microphone in the browser prompt." Focus stays on the status row |
| permission-denied | User/OS denied | "Microphone blocked" | "Try again", "How to enable" (Accordion or Modal with steps for common browsers) | `Alert` error; steps are static text |
| ready | Mic works, level meter live | "Microphone ready" | "Start recording" (primary), level `Meter` | Meter has text value; `aria-hidden` visual + one-time "Microphone detected" |
| preparing | Part 2 preparation countdown | "Preparation 00:42" | "Start speaking now" (skip), no recording yet | Config `speaking.prepTimer`; ends into recording automatically if `autoStart` |
| recording | Capturing | "Recording 01:12" (+ response countdown "Left 00:48" if limited) | "Stop" (primary), "Pause" if allowed and supported | Mic level meter; navigation disabled; leaving the page warns |
| paused | Paused | "Paused 01:12" | "Resume", "Stop" | Only if `speaking.allowPause` and API supports it |
| stopped | Capture ended, not yet uploaded/confirmed | "Recording finished 01:48" | Playback (if `playbackBeforeSubmit`), "Record again" (if `allowReRecord`), "Save and continue" | Playback is a native `<audio controls>` styled minimally |
| uploading | Segments uploading (may overlap recording) | "Uploading 62%" | progress bar (`Meter`), none else | Upload can start during recording (chunked); only the final "uploading" gate blocks Next |
| upload-failed | Segment/final upload failed | "Upload failed" | "Retry upload" (primary), "Keep waiting" | `Alert` error: "Your recording is not saved yet. Keep this page open and retry." Does not allow leaving the part in Full Mock |
| saved | Server confirmed all segments | "Recording saved" | "Next" / "Next question" | Check icon; becomes `locked` per exam rules |
| time-limit-reached | Response limit hit | "Time limit reached, recording stopped" | continues to stopped/uploading | Announced once |

Transitions: idle -> permission-prompt -> (ready | permission-denied) -> (preparing ->)? recording <-> paused -> stopped -> uploading -> (saved | upload-failed -> uploading). Mic lost mid-recording: recording -> stopped (partial) with `Alert` "Microphone disconnected; your recording up to 01:12 was kept" - whether partial recordings are kept is for the architecture doc; copy must reflect actual behaviour.

Timers (Speaking): preparation countdown and response countdown are shown inside `RecorderPanel` in addition to the header timer; both are server-aligned like the main timer where the exam is formal. Part order and timing are exam-controlled by config (`speaking.order`, `prepSeconds`, `responseSeconds`). Countdown uses text, not colour alone; response limit warning at 10 s.

### 11.4 Timers

- Server holds the authoritative deadline per timed scope; client displays `deadline - (now + serverOffset)` where `serverOffset` is derived from server timestamps in responses. Re-synchronise on every save response and after reconnect. Display ticks once per second (`requestAnimationFrame` not needed).
- Timer continues while offline (assumed; the deadline is absolute). Open question 6 asks the PO to confirm; no pause is offered in formal modes.
- Expiry: client reaches zero -> locks inputs and calls the server; the server result is final (7.5).
- Practice may use client-only elapsed time with no deadline.

### 11.5 Question and answer states

- Per question: empty, answered, flagged, current; in Practice with immediate feedback also correct / incorrect shown with icon + text ("Correct", "Incorrect") after the server returns the result (never a client-side answer key). Locked-after-submit: read-only.
- Disabled vs active: disabled inputs use the standard disabled style (opacity .5, `aria-disabled`/`disabled`); read-only inputs keep normal contrast (form field read-only style).
- Loading a group's media: image/audio `Skeleton`; failure: inline `ErrorState` with "Try again" and the group's number so the candidate can continue other questions.

---

## 12. Accessibility

### 12.1 Landmarks and structure
`<header>` (banner), `<main id="main">` containing the workspace, `<nav aria-label="Questions">` for the navigator, `<footer>`. Two panes are `<section>`s with `aria-labelledby` ("Reading passage", "Questions"). Skip link "Skip to questions" is first focusable, plus "Skip to navigator". Question numbers are in headings of the appropriate level (group = `h2`, question = `h3`) so screen reader users can navigate by heading.

### 12.2 Keyboard map
No single-key global shortcuts (WCAG 2.1.4) are proposed; shortcuts, if wanted, need PO input (open question 13). The map uses standard keys only.

| Key | Action |
|---|---|
| Tab / Shift+Tab | Header controls -> workspace panes -> navigator -> footer actions (DOM order matches visual order) |
| Arrow keys | Within a radio group (answer choices); in the navigator: Left/Right/Up/Down move between items (roving focus, grid pattern); Home/End first/last item |
| Enter / Space | Activate navigator item, buttons; Space selects radio/checkbox |
| Esc | Closes dialogs and the navigator sheet; never exits the exam; does nothing in the editor |
| Enter on "Flag for review" | Toggles (`aria-pressed`) |
| Ctrl/Cmd+F etc. | Browser behaviour is not intercepted |

Pane scrolling is keyboard reachable: each scrolling pane is a focusable region (`tabindex="0"`, `role="region"`, labelled) so arrows/PageUp/PageDown scroll it.

Focus management: after navigating to a question focus goes to its heading (`tabIndex={-1}`); after opening a dialog focus goes into it and returns to the trigger on close (existing `Modal`); after the summary opens focus goes to its heading; on state changes (expired) focus moves into the modal.

### 12.3 Live regions (quiet by design)
- One polite status region and one assertive region exist from first render (empty), as with the Toast provider.
- **Timer: not a live region** (`role="timer"` on the visual element with `aria-live="off"`). Milestone announcements via the polite region only: "30 minutes remaining", "10 minutes remaining", "5 minutes remaining"; assertive at "1 minute remaining" and "Time is up". A "Time remaining" button announces the current time on demand (visually the timer itself; implemented as a button in the header region).
- **Save status:** not announced on every save. Announce only transitions that need action: failure after repeated retry (assertive), restored connection (polite), submission result (polite). "Saved" and "Saving..." are silent.
- **Word count:** visual only; an on-demand "Word count" is read via the button's `aria-label` when focused (or via the editor description), not live. Textarea limit warnings follow the existing Textarea counter rules.
- **Recorder:** announce state changes that matter once each: permission result, "Recording started", "Recording stopped", "Upload failed", "Recording saved". Never announce the running clock or the level meter.
- **Navigator counts** are not live.

### 12.4 Other
- Contrast: only existing tokens; AA checks as in `tokens.contrast.test.ts` (to be extended for new pairings). State uses icons and text in addition to colour.
- Targets 44px on touch; focus ring `--focus-ring` (inset where clipped).
- Reduced motion: the recording blink and spinners become static; no transitions elsewhere.
- Zoom/reflow: usable at 200% zoom and 320px width without two-dimensional scrolling in the panes (tabs layout takes over).
- Passage text, gap inputs and options have programmatic labels: gap input `aria-label="Question 21"` with `aria-describedby` instruction; the question number text is visible, and radio groups use `fieldset`/`legend` containing the question text.
- Audio: native media element semantics; custom controls have text labels; no-seek mode removes the slider rather than disabling it; the audio has an accessible name per part. A transcript is not available to candidates during an exam (assumption: IELTS Listening has no transcript).
- Screen-reader users and timed tests: whether to offer extra time (accommodations) is out of scope (open question 15).
- Exam content `lang`: see 13.

---

## 13. Light/dark and vi/en considerations

### 13.1 Themes
All components use semantic tokens only. Both themes are supported through the existing `data-theme`; the theme control is in the header overflow. Considerations: dark `--surface` passages for long reading stay at `--text` (E8EAF8) which is comfortable; avoid pure white blocks inside dark mode (images/diagrams may have white backgrounds - give them a 1px `--border` and `--r-sm` so they do not glow; do not auto-invert images). Highlights use `--warning-soft` in both themes (soft tone adapts). Flagged and answered states must be distinguishable in both themes (checked by shape: check mark and flag icon).

### 13.2 Language: UI vs content
- UI language (en/vi) affects chrome only: header, buttons, status text, dialogs, instructions about the player.
- **Learning-content language is separate.** IELTS passages, questions, options, audio, prompts and cue cards remain in their authored language (English). Content containers set `lang="en"` (from content metadata, not from the UI locale) so assistive tech pronounces correctly; chrome follows the UI locale on `<html lang>`.
- Official-style task instructions ("Choose the correct letter, A, B or C") are exam content, not UI strings; whether they are translated or shown with a Vietnamese helper is an open question (16).

### 13.3 Text expansion
Vietnamese strings are typically longer than English (roughly +20-30%, assumption). Rules: buttons never truncate text (wrap to two lines on mobile, `min-width` rather than fixed width); header title truncates with full text available; navigator labels use numbers only; status texts have `min-width: 0` and wrap; the summary and dialog text can wrap freely. Footer on a 360px screen: two buttons side by side at 50% each must still fit "Câu tiếp theo" and "Xem lại"; if not, stack buttons.

### 13.4 i18n key namespace proposal (ADR-010)
Add a top-level `exam` group in `frontend/src/i18n/messages/en.ts` (English source of truth, `vi.ts` typed partial with English fallback), written as whole sentences with `{var}` interpolation (no concatenation), using `Intl` for numbers/dates and `{n}` plural-aware phrasing by separate keys where needed (e.g. `unanswered.one` / `unanswered.other` or one neutral sentence form).

```
exam.player.{loading, loadFailed, skipToQuestions, skipToNavigator, readOnly, restored}
exam.header.{title, section, help, exit, showTimer, hideTimer, timeRemaining}
exam.timer.{remaining, minutesLeft, lessThanMinute, timeUp, elapsed}
exam.save.{saved, saving, retrying, failed, lastSaved}
exam.connection.{online, offline, reconnecting, restored}
exam.nav.{label, legend, answered, unanswered, flagged, current, locked, progress, partGroup}
exam.footer.{previous, next, flag, unflag, review, submit, finishSection, questionOf}
exam.summary.{title, total, answered, unanswered, flagged, warnUnanswered, allAnswered, returnToQuestions, filter.*}
exam.submit.{confirmTitle, confirmBody, confirm, pending, success, failed, retry, alreadySubmitted}
exam.expired.{title, bodyAuto, bodyManual, sectionEnded}
exam.exit.{title, practiceBody, formalBody, stay, leave}
exam.instructions.{start, soundCheck, rulesTitle, timingTitle}
exam.listening.{nowPlaying, part, noReplay, audioError}
exam.reading.{passage, questions, passageTab, questionsTab}
exam.writing.{task1, task2, words, minimumWords, lastSaved}
exam.speaking.{part1, part2, part3, cueCard, prepare, prepRemaining, respondRemaining, nextPart}
exam.recorder.{state.*, mic.*, errors.*, upload.*, help.*}
exam.qtype.{<type>.instruction fallback, <type>.label}
exam.mode.{practice, partTest, fullMock}
exam.errors.{loadFailed, forbidden, notEntitled, offline}
```
Interface strings only; authored question instructions are content (13.2).

---

## 14. Question-type answer-component catalog

Standard IELTS question types I am confident about (published by IELTS partners; to be mapped to our question-type table by the architecture doc; names of types in the bank are decided there).

**Listening:** multiple choice (single and multi-select), matching, plan/map/diagram labelling, form completion, note completion, table completion, flow-chart completion, summary completion, sentence completion, short-answer questions.
**Reading (Academic and General Training):** multiple choice (single/multi), identifying information (True/False/Not Given), identifying the writer's views/claims (Yes/No/Not Given), matching information (to paragraphs), matching headings, matching features, matching sentence endings, sentence completion, summary completion (with or without a word list), note completion, table completion, flow-chart completion, diagram label completion, short-answer questions.
Less certain / may vary: exact set used by each IELTS variant on computer, and whether the digital test uses drag-and-drop (unverified; see 1.4).

| Question type | Skills | Answer component | Notes |
|---|---|---|---|
| Multiple choice, single answer | L, R | `RadioGroup` (fieldset + legend = question) | Options as full-width rows; label click selects |
| Multiple choice, multiple answers ("Choose TWO") | L, R | `Checkbox` group; enforce max N by disabling remaining boxes once N are selected, with explanation text | One question number per answer or range; matches bank config |
| True / False / Not Given; Yes / No / Not Given | R | `RadioGroup` of 3 options (segmented layout allowed using the existing choice style; labels in English as content) | Option labels are content (fixed set) |
| Matching headings | R | One `Select` per paragraph choosing a heading (heading list visible above or in a panel); used items marked "used" in the list, not removed | Accessible alternative to drag-and-drop; drag-and-drop is not designed |
| Matching information (paragraph letters) | R | `Select` or radio group A-H per statement | Letters may repeat per rules |
| Matching features / matching | L, R | `Select` per item over a lettered list shown above (or a radio matrix when <= 5 options on wide screens) | |
| Matching sentence endings | R | `Select` per sentence start with endings list | |
| Sentence completion | L, R | `GapInputAnswer` inline in the sentence | Word limit hint shown ("NO MORE THAN TWO WORDS") as content text; the player does not validate wording against the key |
| Note / form completion | L, R | `GapInputAnswer` inside structured text | Labelled "Question N" |
| Table completion | L, R | `GapInputAnswer` in table cells (`<table>` with headers) | Wide tables use a labelled scroll region on mobile |
| Flow-chart completion | L, R | Gap inputs placed in steps; rendering as an ordered list (not graphics) for accessibility | Boxes and arrows conveyed by text (list) |
| Summary completion (free text) | L, R | `GapInputAnswer` | |
| Summary completion (word list) | R | `Select` per gap over the word list | |
| Short-answer questions | L, R | `ShortAnswerInput` (a single-line `TextField`, label = question) | |
| Map / plan / diagram labelling (select letter) | L | Image + `Select` or radio group per label; image gets a text alternative or description | Image `alt` summarises; question text carries the meaning |
| Diagram label completion (type word) | R | Image + `GapInputAnswer` | |

Common behaviour: input values are normalised on the server (spelling/case rules in the architecture/scoring docs); the player trims only leading/trailing spaces on blur. No answer key, correct option or accepted-answers list is ever in the client payload during an active attempt. Writing uses `WritingEditor`; Speaking uses `RecorderPanel` (not question-type inputs). Highlight/notes tools, if enabled, are an overlay on `PassagePanel` and not an answer component.

---

## 15. Open UX questions for the Product Owner

1. ~~Can the PO provide the screenshots/recordings in 1.4?~~ Resolved (PO-DECIDED, 2026-12-02): proceed on assumptions A1-A10; screenshots optional for later verification. Sections 2-6 remain assumptions, unverified.
2. Is the navigator at the bottom (assumed) or at the top? Does the real reference show it persistently?
3. Is flag-for-review required in all modes, or only Part Test and Full Mock?
4. Is a compact exam header height wanted (new token) instead of `--header-h`?
5. Are highlight and notes tools in scope? If yes, which modes, and are notes persisted with the attempt?
6. Timer and connection rules: does the timer keep running while offline or after leaving the page? Does Listening end by audio end or by timer? May audio resume after a refresh? Is there a Listening transfer-time period?
7. Is there a grace window for saves after the deadline, and how should late changes be reported?
8. In Full Mock, do section transitions need an explicit "Start next section" step (does the next timer start then), and is a break or ordering rule defined between Listening/Reading/Writing/Speaking?
9. Should partially answered multi-input questions have their own navigator state?
10. Draggable, keyboard-operable divider between panes (new behaviour) - wanted, or fixed 50/50?
11. ConnectionIndicator: always visible, or only when degraded?
12. Local buffering of unsent answers (browser storage) and multi-tab/second-device behaviour: allowed? This affects "restore unsaved changes" copy.
13. Are keyboard shortcuts wanted (for example next/previous/flag)? None are proposed by default.
14. Speaking without recording support or mic permission: block entirely in Full Mock; is there a fallback (e.g. skip with reduced result) in Practice?
15. Accessibility accommodations (extra time, larger text, high contrast within the exam): required in Phase 2?
16. Are IELTS task instructions shown only in English, or also with a Vietnamese helper line (content-language policy)?
17. Is the UI language/theme switch allowed during a formal exam, or only before it starts?
18. Is playback of the speaking recording before submit allowed in Full Mock?
19. Should drag-and-drop matching be offered at all (the plan is select-based for accessibility)?
20. Do Practice, Part Test and Full Mock all share the same visual player (assumed), or should Practice have a lighter header/footer?

---

This document is DRAFT. Approval status and unresolved questions above require Product Owner decisions before implementation.


---

## PO screenshot alignment (2026-12-03)

Status: PENDING PO CONFIRMATION. The PO supplied screenshots of the reference exam player (16 in total: Listening, the start overlay and the Options panel; Reading screenshots are used only as Sprint 9 input). The reference website itself was not inspected; only the screenshots are known. Everything below was built as our own implementation (ADR-017): own brand mark, own icons, own tokens, own words. The red logo of the reference is not used. Nothing here changes a status line, and the assumptions A1-A10 above stay as written; this section records what the screenshots confirmed or changed.

### What the screenshots confirmed or changed against A1-A10

| Assumption | Result | What the player does now |
|---|---|---|
| A1 chrome-free view | Confirmed | No site header, sidebar or footer. One white header bar and one footer row. |
| A2 slim top bar | Changed | About 55px, white, one grey line under it. Brand mark, a two-line block: the bold label "Test taker ID" (the candidate's name is only the tooltip and screen-reader text, not shown) and below it the audio status line (not started, loading, playing, paused, ended). No exam title. The timer in the centre when there is a deadline. On the right icons only: the connection icon and a small save check (the state is the icon's name and tooltip, and a problem changes the icon and colour) and one menu (hamburger) button. The old separate Menu, Theme, Language, Help and Exit controls moved into the Options panel. No bell or notes icon: nothing behind them. |
| A3 bottom bar with navigator and Previous / Next | Changed | One footer row: the current part is open (a segmented bar with one dash per question, then the part label and the question numbers); the other parts are one button each, "Part 2  0 of 10", that jumps to the part. A square grey check button at the far right opens the review. Previous and Next left the footer: they are two 56px square floating buttons at the right of the question area, about 90px above the footer. "Flag for review" is an icon-only button next to the check button (name and tooltip carry the text). |
| A4 Reading split pane | Confirmed, with more detail | Not built in this sprint (Sprint 9). See the Reading appendix below. |
| A5 distinct states | Confirmed, colours changed | Answered = a green dash (success token) and a filled number with a check; current = a blue box (thicker border); flagged = flag icon and border. State is never colour alone. |
| A6 review screen | Confirmed | Reached from the footer check button and from the Options row "Go to submission page". |
| A7 continuous save | Unchanged | Autosave queue, grace window, takeover and lapse handling are untouched. |
| A8 hide timer | Not seen | The screenshots do not show it. This refinement does not change the timer behaviour. Still an open question for the PO. |
| A9 exam controls the audio | Confirmed, extended | The recording starts from a full-page start overlay (neutral dark scrim over the page, headphones icon, a sentence that follows the audio flags, a black Play button). Pressing Play is the user gesture and the play-once policy is unchanged. There is no audio bar under the header (no progress bar, no volume): the audio status line in the header is the only control, a plain-looking button that pauses, resumes or replays when the config allows it. No seek. The candidate uses the device volume. |
| A10 neutral, restrained style | Changed | A plain white document look in Arial/Helvetica 16px, pure black on white in the default contrast mode (the site's dark theme still works through the semantic tokens). Content runs the full width with about 14px side margins; a light grey-beige part box; bold headings; gap boxes about 134 x 24px with a 3px radius; only the current question number is boxed (blue); options without letter prefixes as small round or square controls; the normal browser scrollbar. |

### Question layouts built from the screenshots (Listening)

- Part box ("Part 1", "Listen and answer questions 1-10.") above the questions; bold "Questions 1-10" heading; the instruction with the word limit in bold (a heuristic: runs of two or more capitalised words); a bold group title.
- Notes, forms and tables: a document with inline gap inputs; the bold question number is the placeholder, a blue border on focus. Bullet lists and tables are supported once the template may carry the markup (backend need below).
- Single choice: the question number in a small box (blue border when current) before the stem, then radio rows. Choose TWO: one merged label "3-4", square checkboxes, one footer cell for the group.
- Matching, map labelling, word-bank summary, sentence endings: drag a chip into a gap, or pick up with Enter and place with Enter, Esc cancels, a filled gap returns the chip. A chip that may be used once leaves a blank slot in the list. A Help link (keyboard icon) explains the controls. Sentence endings show the stem, a full-width dashed gap, the chips below. A map overlays gaps on the picture only when per-gap coordinates exist.

### Options panel (menu button)

A dialog "Options" with a primary row "Go to submission page", rows "Contrast" and "Text size" (each a sub-screen with a back control, a title and a close control, and a radio list with a check), plus Theme, Language, Help and rules, and Exit.

- Contrast: "Black on white" (default; follows the site's light or dark theme), "White on black", "Yellow on black". Each is a complete token set on the player root (text, backgrounds, borders, focus ring, gaps, chips, answered, current and flagged states, header, footer, dialogs, audio overlay, scrollbars), chosen for WCAG AA (text 4.5:1 or more, borders and focus ring 3:1 or more; to be measured with a tool before sign-off). Images are never inverted; the logo and transparent pictures get a white backing.
- Text size: Regular, Large, Extra large through one root-scoped scale (1, 1.25, 1.5; smaller steps on phones) applied to the font-size tokens.
- Scope: attributes on the player root only; the site is untouched. Saved in localStorage on this device inside try/catch, read before the first paint, never sent to the backend.
- Accessibility: focus trap, Esc, focus returns to the menu button, native radios.

### Reading layouts (Sprint 9 input, not built)

- A split pane: the passage on the left, the questions on the right, with a draggable divider between them (keyboard operable too). Each pane scrolls on its own; the page does not.
- Passage sections carry heading-gap boxes: a heading slot (a dashed box with the question number) placed above a paragraph for "match the heading" questions, filled by drag or by pick-up and place like the Listening chips.
- Per-group footer cells: the footer shows a group of questions as one cell when the group is answered together (choose TWO, or a matching group), labelled with its range.
- A part intro at the top of the questions: "Read the text and answer questions 1-4." (the Reading counterpart of the Listening part box).
- The renderers (template view, chip board, choice and gap answers) do not assume Listening, so Reading reuses them.

### Backend and data needs found (not changed here)

1. Template markup: `QuestionPayloadValidator::completion()` strips tags from `template`. Needed: allow a sanitised subset (p, br, strong, em, b, i, u, sup, sub, ul, ol, li, h3, h4, dl, dt, dd, table, thead, tbody, tr, th, td; numeric colspan and rowspan only), keeping the `[[n]]` markers, with the same allowlist as the passage body.
2. Per-gap picture coordinates: diagram question payload `x` and `y` (percent, 0-100); without them the map shows the list layout.
3. A word-bank "reusable" flag for completion groups (now treated as reusable).
4. Column headings for matching ("People", "Staff Responsibilities"): the optional payload fields `items_heading` and `options_heading` (plain strings); the player shows them above the stems and the chips when present, and drops a group title that only repeats one of them.

### Open points for the PO

- The wording of the four audio start sentences and all Vietnamese strings added by this refinement need native review.
- Whether the timer may be hidden (A8) and whether bell and notes icons are wanted (they have no function today).
- Whether the contrast sets meet the intended look; AA is argued from token choice, not yet measured.

### Admin "Preview as student" (Sprint 8 refinement)

- Route `/admin/exam-sets/:id/versions/:version/student-preview` (admin only, outside the admin layout). It renders the real player (`ExamPlayer`, workspace, footer navigator, floating buttons) from the admin preview payload mapped to the attempt shape (`features/exam-player/previewAdapter.ts`); question numbers come from `number_start` of each item.
- Read-only, no save: answers and flags stay in the browser, no attempt, entitlement or grant exists, submit is turned off (the review screen explains it) and "Exit" returns to the version page. The audio start screen is skipped; recordings and images load through the admin file endpoint (blob URLs).
- The mode is switchable in the strip above the questions. Answer keys sit in that strip behind a separate "Show answers" switch (a second preview request with `include_keys=1`, which the server audits); they are never rendered inside the question area. The timer is not shown (no deadline). Listening and Reading are served by the player (Reading since Sprint 9); other skills show the player's "not available" notice.

### Reading (Sprint 9), as built

Status: built from the screenshot input above; no status line changes. All of it is our own implementation (ADR-017).

- **Workspace.** `ExamWorkspace` picks `ReadingWorkspace` when the current part's questions are Reading. The passage pane is on the left and the questions pane on the right, both `<section role="region" aria-labelledby>` and focusable, each with its own scrollbar; the page never scrolls. Above the split sits one full-width part box (`PartBox`, the Listening component and style: the part label from the data in bold, then "Read the text and answer questions a-b." over the whole part); it is no longer inside the questions pane. The passage pane shows only the bold title as `h2` (the "Reading passage n" caption stays for screen readers as `visually-hidden`) and the body through `SafeHtml` (memoised, so typing an answer never rebuilds a long text). The questions pane starts with the group heading and instruction, as in Listening. Group headings are `h2`, question numbers `h3`. A part without a passage body shows the questions pane alone.
- **Divider.** A full-height 2px line with a 36px square handle (2px `--border-strong` border, a thin own-drawn left-right arrow, `aria-hidden`) centred on it. `role="separator"`, `aria-orientation="vertical"`, `aria-valuenow/min/max` (passage share in percent), `aria-valuetext`, `tabindex=0`. Left/Right move 5 points, Home/End go to the bounds; pointer drag uses pointer capture. The bounds keep each pane at least 360px (`logic/split.ts`), also enforced in CSS by `minmax(360px, ...)`. Default 50/50 at 1024px and wider, 45/55 below. The share is kept while the exam is open, not saved.
- **Narrow screens.** The rule is width, not device: the split needs 732px (two 360px panes and the 12px divider column); below that the panes become the existing `Tabs` (Passage / Questions). Both panes stay mounted (hidden), so answers, focus targets and the passage are kept, and the scroll offset of each tab is remembered and restored. Moving to a question (navigator, footer, previous/next) shows the Questions tab. Because the width rule is measured, 768px portrait tablets get the split (two 384px panes), and the wireframe 6.3 tab layout starts below 732px. The text-size option does not change the 360px rule.
- **Answer components.** Added the tri-state family (True/False/Not Given, Yes/No/Not Given): the single-choice look (boxed number, statement) with the three native radios stacked, about 60px per row, labelled in capitals (TRUE / FALSE / NOT GIVEN, YES / NO / NOT GIVEN); the stored value is `TRUE|FALSE|NOT_GIVEN` or `YES|NO|NOT_GIVEN`. All other Reading types use the Listening renderers unchanged: matching headings/information/features/sentence endings (`MatchAnswer` + `ChipBoard`, `items_heading`/`options_heading`), summary with and without word bank, note/table/flow-chart, sentence completion (a prompt with a blank, 3+ underscores or `[[n]]`, shows the inline gap with the bold number placeholder; without a blank, a labelled field as short answer), short answer, diagram label completion by typing, single and choose-TWO. In Reading the matching board stacks to one column because the pane is about half the screen (CSS only).
- **Navigation, save, review.** Unchanged engine: answers live in the session, so groups, passages and panes never lose one. The footer is the Listening footer (same component and CSS; part labels come from the data). The pane bottom padding is 180px in both skills so the last answer stays clear of the floating previous/next buttons (they can still overlay text while scrolling). The footer keeps one cell per question (choose TWO is one cell); a matching group is not merged into one cell (see open points).
- **Catalog and detail.** A Listening / Reading switch (`Tabs`, `?skill=READING`, default Listening) passes `skill` to the API. Audio wording and the audio acknowledgement are shown only when a section is Listening; the in-exam help dialog also drops the audio rules without audio. The Reading tab of the catalog (`/dashboard/exams?skill=READING`) is the entry; there is no Library menu item to link any more. Free trial attempts (PO decision 2026-12-05): a badge and a per-skill summary in the catalog, a note and "See packages" on the detail page, and a "Buy a package" alert when the skill's attempts are used up; fields missing from older responses read as "no trial".
- **Admin preview.** The same workspace renders a Reading preview, read-only, nothing saved.
- **Display options.** The passage and all Reading components use the root tokens, so Light/Dark, Contrast and Text size apply with no extra rules.

- **Release switch.** `READING_ENABLED` in `features/exam-player/logic/release.ts` is `import.meta.env.VITE_READING_ENABLED !== 'false'`: on by default; a Listening-only hosting build sets `VITE_READING_ENABLED=false` (no skill tabs in the catalog, `skill=LISTENING` always, and a Reading attempt shows the "not available" notice). Tests mock the switch both ways.

Deviations and open points:

1. **Matching headings are shown in the passage; matching information is not.** A lettered paragraph of the passage body starts with a bold single capital letter (`<p><strong>A</strong> ...</p>`). For each MATCHING_HEADINGS question whose paragraph is known (`payload.paragraph`, else the letter in a prompt such as "Paragraph B"), a dashed slot box with the question number sits above that paragraph; a paragraph that cannot be found leaves the question answerable from the questions pane only. When side by side, the questions pane shows only "List of Headings" and the chips (no "Paragraphs" row list); a question whose paragraph cannot be found, and every question in the tab layout (the passage is hidden then), keeps its row in the pane. An empty slot is a full-width dashed 2px blue box (4px radius, about 34px high, bold number centred; 3px while it is a target); a placed one is a thin 1px blue box that grows with its bold text (same size as the chips, left-aligned, wrapping), with no cross; on hover or keyboard focus it gets a stronger border and a soft glow and the cursor is a hand. A placed answer is removed by dragging it out and dropping it anywhere that is not a gap (it returns to the list), moved by dropping it on another gap (swapped when that one is filled), or from the keyboard: Enter picks it up (the chip is in hand), Enter on another gap moves it, Enter or Space on the list returns it, Delete or Backspace on the slot returns it, Escape puts it down. One click only picks it up. The removal is announced in the board status line. The same rules apply to every chip board (Listening matching, map labels, word bank). Heading chips are bold, auto width, 1px dark border, 3px radius, about 2px 8px padding with 0.8em between them; a placed chip leaves no empty box. The slot is a second view of the same gap, not a second state: the chip board of the group renders it into the passage through a portal, so answers, the picked-up chip, drag and drop and keyboard (Enter to pick up, Enter on a slot to place, activate a filled slot to return it) are shared with the questions pane. Matching information has no per-paragraph slot (its letters are answers, not places), so it stays in the questions pane.
2. **Highlight and notes (PL-11)** are deferred under the OQ-6 recommendation; the `review.highlight` and `review.notes` flags are not read by the Reading workspace.
3. **Matching group as one footer cell** (appendix, "Per-group footer cells") is not changed; only choose TWO is merged. Needs a PO decision before it is applied to matching.
4. **Vietnamese strings** of the new `exam.reading.*`, `exam.trial.*`, `exam.catalog.skill*` keys need native review.
5. **Footer lift (fixed).** After moving between questions or parts the footer could rise off the bottom edge, leaving an empty strip under it, in Reading and Listening. Cause: `.xp-layout` was `overflow: hidden` (still scrollable by `focus()` / `scrollIntoView`) and visually-hidden text inside a pane was positioned against the workspace, outside the pane clip, so the layout grew (scrollHeight 2642px on a 900px layout) and scrolled by up to 78px. Fix: the layout is `overflow: clip` and `.xp-pane` is `position: relative`. The layout also has one `minmax(0, 1fr)` column so a wide answer cannot widen the whole player (820px tablets), and collapsed parts in the footer no longer shrink under their label. Contract pinned in `layoutContract.test.ts`.
6. **Verified live (Edge, headless, Playwright) against the migrated dev API** with the demo student's existing in-progress attempts (no rows created): Reading at 1440x900, 820x1180 and 390x844 (split, tabs, divider, tri-state, inline sentence gaps, footer, part box); matching headings at 1440x900 with a real mouse drag (place from the list, move slot to slot, drag a placed heading out to the list) and hover shots, in standard and White on black with Extra large text; footer height and layout scroll measured after answer, flag, part jump, next, number, Tab, options, resize, review and offline in Reading and Listening. Not run: the e2e spec, the other two contrast sets, a touch device, and the keyboard path in a real browser (covered by Vitest only). A drag cancelled with Escape cannot be told from a drop outside a gap, so it also removes the answer.
