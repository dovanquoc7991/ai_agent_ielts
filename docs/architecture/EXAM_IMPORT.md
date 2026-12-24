# Exam Fast-Import (Word and JSON) for Reading and Listening

Status: DRAFT (architect proposal, nothing here is approved or implemented).
Owner: architect
Requirement source: Product Owner brief, "support creating tests by Part 1/2/3 for Reading and Listening from a Word file or a JSON file, following the website in `references/`": (a) a JSON file exported by the references site must import here as-is; (b) the Word files used by the references importer (`references/client/public/P2 Buying Time.docx` = question paper, `261 KEY P2 Buying Time.docx` = answer key) must also import here.
Related: `QUESTION_BANK_DESIGN.md`, `EXAM_ENGINE_ARCHITECTURE.md`, `docs/api/API_CONTRACT.md` (Admin API: media, passages, question groups, exam sets, versions), `docs/database/SCHEMA.md` section 11.
Labels: FACT (verified in code), PROPOSED, ASSUMPTION, OPEN (PO decision).

Verification limits (honest): the two sample `.docx` were NOT unzipped in this session (no shell tool was available). Section 1.2 is derived from the parser source (`docx-test-parser.ts`, 1236 lines), not from the sample XML. No exported reference JSON sample exists in the repository, so the schema in 1.1 is derived from `test-json.ts` and the reference create pages. QA must run both samples through the new importer (task Q1) and any difference from section 1.2 is a defect of this document. `references/` has no `package.json`, so reference library versions are unknown.

## 1. What the references site actually does

### 1.1 JSON (FACT: `references/client/src/assets/lib/test-json.ts`, `components/json-import-card.tsx`)

One exported file = ONE part (one passage or one audio, plus its question groups). Importer also accepts an array of such objects or `{ "tests": [ ... ] }`; the UI loads only the first entry.

```
{
  "format": "ielts-single-test",          // required, exact value
  "version": 1,
  "type": "Reading" | "Listening",        // required
  "title": "...",                         // required, non-empty
  "part_number": 1..4,                    // required integer (importer allows 4 even for Reading; server: Reading 1..3, Listening 1..4)
  "time": 20,                             // number or string, minutes
  "explanation": "<html or text>",        // whole-key explanation (docx import puts the entire key document HTML here)
  "passage": "text",                      // Reading: passage (paragraphs joined by "\n\n", or HTML from docx import). Listening: audio SCRIPT
  "audio_url": "...",                     // Listening only: URL/path string, not a file
  "isBasic": false,
  "backgroundImageURL": "",
  "groups": [ Group ]                     // required array
}
Group = {
  "type": "FILL_BLANKS|TFNG|YNNG|MCQ|MULTI|MATCH_TABLE|DRAG_DROP|MATCHING_HEADER|DROPDOWN",
  "instruction": "<html>",
  "paragraph": "<html with {n} blanks>",  // FILL_BLANKS, DRAG_DROP (and MATCHING_HEADER: empty)
  "choices": ["A. word", ...],            // MATCHING_HEADER ("i. Heading"), DRAG_DROP ("A. word"), MATCH_TABLE (column letters "A","B",..)
  "imgContent": "<html>",                 // MATCH_TABLE legend (the "List of ..." block); MATCHING_HEADER/DRAG_DROP legend HTML may be embedded in instruction
  "questions": [ Question ]
}
Question = { "number": 14, "type": "<same as group>", "question": "statement/stem", "options": ["text", ...], "answer": "..." | ["..."] }
```

Facts that matter for compatibility:
- Export is the API detail passed through `toEditorGroups`, so a real export carries EXTRA fields (DB ids, timestamps, `section_id`, ...). The importer must ignore unknown fields, never reject them.
- `answer` is a string for `TFNG, YNNG, MCQ, MATCH_TABLE, DRAG_DROP, MATCHING_HEADER, DROPDOWN` and an array for `FILL_BLANKS, MULTI`. An older API shape uses `answers[]`; accept both and normalize.
- Answers for option types are the option TEXT (MCQ, MULTI), the full choice string (DRAG_DROP "B. word", MATCHING_HEADER "iv. Heading"), or a bare letter (MATCH_TABLE).
- `{n}` markers in `paragraph` use the reference question NUMBER (e.g. `{14}`), not a position.
- Numbering is explicit and absolute (Part 2 starts at 14, Part 3 at 27); MULTI is one question that occupies several numbers (`number` = first).
- Reference server (`ExamController::saveSections`) stores `type, instruction, imgContent, paragraph, choices` per group and `number, question, answers, options` per question. The question `type` is not stored. `time`, `isBasic`, `backgroundImageURL`, `explanation` are section fields.
- One reference "section" = one part = one passage/audio. This maps to ONE of our exam parts (passage + groups).

### 1.2 Word (FACT from `docx-test-parser.ts`, `components/docx-import-card.tsx`; Reading only)

Two files are required: the question paper and the answer key (`.docx`). Libraries: `mammoth` (docx to HTML) and `jszip` (read colours from raw XML), plus browser `DOMParser`. All parsing is client side; the output is the same structure as the JSON above (`ParsedReadingTest`: title, partNumber, startQuestionNumber, passageHtml, explanation, groups, warnings). There is also an "AI read and import" button that sends extracted text to `POST /api/ai/reading/import-docx`; out of scope here.

Question paper conventions:
- Preface (before the first group header): intro lines such as "Reading Passage 2", "You should spend ...", "Read the text ...", "Answer questions ..." are skipped; the first non-empty block after the last intro line is the TITLE; the remaining preface blocks (paragraphs, tables, images) are the PASSAGE HTML. Passage headings that are all-bold or `H1-H6` right after the title are kept as heading.
- Part number: a preface line `Reading passage|part|section N`; otherwise inferred from the first question number (>= 27 gives 3, >= 14 gives 2, else 1). Admin confirms in a dialog.
- Group header = a block whose first line matches `^Questions? N [ -|-|to|and|& M]` (case-insensitive). Everything up to the next header is that group. One confirmation dialog lets the admin correct the detected type per group before parsing.
- Type detection (in order): a "List of Headings" line gives MATCHING_HEADER; instruction contains "not given" gives YNNG (if also yes and no) else TFNG; a table whose header row has >= 3 letters A-H plus a "List of ..." legend and a "match" prompt gives MATCH_TABLE; "drag and drop" / "using the list of words|phrases|options" with lettered options (or "List of" + match + blanks) gives DRAG_DROP; dotted blanks (`...`, `…`, `___`, 3+) give FILL_BLANKS; lettered options with "choose two|three|four" gives MULTI else MCQ. Undetected groups are skipped with a warning.
- Blanks: runs of 3+ `.` `…` `_` are replaced by `{n}`; a number label before the blank sets n; otherwise sequential from the group's first number. Tables in a FILL_BLANKS group are kept as HTML (`NOTE/TABLE` completion).
- Statements for TFNG/YNNG/MATCH_TABLE are lines `n. text` (or a number line followed by the text line). MCQ: `n. stem` then `A. option` lines (inline `A. x B. y` on one line allowed; a lone `A.` merges with the next line). Matching grid: a table with first column `n statement` and header letters.
- Passage images (`<img>`) are kept in passage HTML. Highlight/colour is kept as `mark`/`span style`.

Answer key conventions (second file): lines `n answer`, `n. answer`, `n-m A, B` (multi), `n ... answer key: X`, inline sequences `27 I - loans 28 G - x 36 YES`, `Answer key | n x` summary lines, and table cells (`n` cell followed by the answer cell, or `n. answer` cells). Title may come from the key's first line `Label: Title` when the paper has none. The ENTIRE key document HTML becomes the test `explanation`. Answer normalization: TFNG `T|TRUE`, YNNG `Y|YES`, `NG|NOT GIVEN`; choices resolved by exact text or leading label; FILL_BLANKS `a / b` means alternatives. A missing key makes the answer empty ("NOT GIVEN" for TFNG/YNNG) with a warning that is NOT carried in the JSON.

Not supported by the references docx parser: Listening files, audio, DROPDOWN, map/diagram labelling, matching information/features as separate types, images inside question groups.

### 1.3 Reference form behavior (FACT: `pages/create-test.tsx`, `create-listening-test.tsx`)

The imported draft only fills the unsaved create form (`handleDocxImported`, `handleJsonImported`: title, time, explanation, level, background, part number, passage or audio_url + script, groups). Nothing is saved until the admin presses Create. This "fill, review, then save" idea is kept; the form is replaced by our staged preview.

## 2. What our system supports (FACT, `backend/app`, `docs/api/API_CONTRACT.md`)

- Bank aggregates: `Passage` (skill, module, title, `body` HTML subset, `audio_asset_id`, `transcript`, status DRAFT/READY) and `QuestionGroup` (skill, module, `question_type`, `passage_id`, `title` required, `instruction` plain text max 2000, `payload`, questions with `payload` + `answers[]` + optional `explanation{en,vi}`), composed by `ExamAdminService::updateVersion` into section > part (label, passage_id, instruction) > items. Services to reuse: `QuestionBankService::createPassage/createGroup`, `ExamAdminService::createSet/updateVersion`, `MediaAssetService::upload`, `QuestionPayloadValidator`, `HtmlSanitizer`.
- Our part = passage + groups; question numbers are computed at publish per section (consecutive), never stored on questions.
- Passage body allows only `p br strong em b i u sup sub ul ol li h3 h4 blockquote`, no attributes, NO images. Completion `template` allows the table/list subset and `[[n]]` (n = question POSITION in the group, 1..count). Images exist only as `image_asset_id` in DIAGRAM-family payloads (PNG/JPEG, private disk).
- Audio = MP3 or audio-only M4A, <= 20480 KB (config), private disk, uploaded through `POST /admin/media` (throttle `admin-upload`, 10/min).
- Publishing needs every passage, group and media asset to carry the originality confirmation (`confirm_original`), and groups READY with complete keys.
- No admin question-bank frontend is built from this baseline for import; admin pages exist under `frontend/src/pages/admin/` (`QuestionBankPage`, `PassageFormPage`, `QuestionGroupFormPage`, `ExamSetsPage`, `ExamSetDetailPage`, `ExamVersionPage`) using `frontend/src/api/questionBank.ts`.
- Dependencies today: no `mammoth`, `jszip` or docx library in `frontend/package.json`; `backend/composer.json` has no docx package; `HtmlSanitizer` already uses `DOMDocument` with libxml errors suppressed; no `ZipArchive` use in `backend/app`.

## 3. Mapping: reference types and fields to our model

General rules for the converter (PROPOSED):
- Group `title` (required by us, absent in reference): generated "Questions {first}-{last}" + short type label.
- `instruction` HTML is reduced to plain text (block tags to newlines, `strip_tags`, whitespace collapsed, max 2000). If instruction contained a legend (List of Headings, options), those lines are already extracted into options first.
- Reference question numbers are used only to (a) order questions, (b) resolve `{n}` markers, (c) warn when numbers are not contiguous. Our numbers are recomputed at publish.
- Every type conversion is a pure function of the reference group; no question type is guessed silently: each group carries `detected_type`, `alternatives[]` (same family) and the admin can change it in review.

| Reference type | Our `question_type` (default) | Field mapping | Lossy / unsupported and how it is reported |
|---|---|---|---|
| `TFNG` | `TRUE_FALSE_NOT_GIVEN` | question `question` to `payload.statement`; `answer` `TRUE|FALSE|NOT GIVEN` to `TRUE|FALSE|NOT_GIVEN` | Reading only: in a Listening import ERROR `type_not_allowed_for_skill`, group skipped. Reference default "NOT GIVEN" for an unkeyed question cannot be told from a real key: INFO `tri_state_default_key` on every NOT GIVEN. |
| `YNNG` | `YES_NO_NOT_GIVEN` | same | same |
| `MCQ` (one group, N questions, `options[]` of text) | `MULTIPLE_CHOICE_SINGLE` (one group, N questions) | `question` to `payload.prompt`; options get labels A.. by index to `{label,text}`; answer text to its label | Answer text not found among options: ERROR `answer_not_in_options` (answer left empty, group stays DRAFT). More than 8 options: ERROR. |
| `MULTI` (ONE question, `options[]`, `answer[]`) | `MULTIPLE_CHOICE_MULTI` | group `payload{prompt, options(labelled), select_count = answer.length}`; N questions each with one distinct label (sorted) | Prompt required by us: taken from `question.question`, else from the instruction text, WARNING `prompt_derived`. `answer.length` outside 2..options-1: ERROR. |
| `MATCH_TABLE` (`choices` letters, `imgContent` legend HTML, `question` statements, `answer` letter) | `MATCHING_FEATURES` (Reading), `MATCHING` (Listening); `MATCHING_INFORMATION` offered as alternative and chosen by default when the instruction mentions "paragraph" | options from the legend lines in `imgContent` ("A. text"); if no legend text, option text = "Option A" and WARNING `legend_missing`; `question` to `payload.prompt`; `answer` letter to label; `options_reusable = true` | Legend styling and any images in `imgContent` dropped (WARNING `html_downgraded`). For MATCHING_INFORMATION the statement stays the prompt; `payload.paragraph` is NOT set (it must not hold the answer). |
| `MATCHING_HEADER` (`choices` "i. Heading", question `question` empty, `answer` full heading) | `MATCHING_HEADINGS` | options `{label: roman or letter before the dot, text}`; answer to label; `prompt` is required by us and absent in reference: set "Paragraph {X}" | Slot to paragraph link: reference marks the slot with `{n}` paragraphs in the passage. Converter finds the `{n}` marker paragraph, assigns letters A.. in order of appearance, sets `payload.paragraph = letter`, removes the marker and (only if the passage has no leading `<strong>A</strong>` paragraphs yet) prefixes the paragraph with `<strong>A</strong>` per our passage convention. If a marker is not found: WARNING `paragraph_unresolved`, prompt "Question n". Reading only (ERROR in Listening). |
| `DRAG_DROP` (`choices` "A. word", `paragraph` with `{n}`, `answer` "B. word") | `SUMMARY_COMPLETION` with `word_bank` | `word_bank = [{label,text}]`; `paragraph` sanitized to template subset, `{n}` becomes `[[k]]` where k = position in the group; answer to label | Drag-and-drop interaction becomes our word-bank completion (same task, our player UI). Placeholder missing for a question: ERROR `placeholder_missing` (blocks READY). Template over 20000 chars: ERROR. |
| `FILL_BLANKS` (`paragraph` with `{n}`, `answer[]` alternatives) | `SUMMARY_COMPLETION` (alternatives offered: `NOTE_TABLE_FLOWCHART_COMPLETION`, selected by default when the paragraph contains a `<table>` or list; `SENTENCE_COMPLETION`, `FORM_COMPLETION` (Listening), `SHORT_ANSWER` is NOT offered because it needs per-question prompts) | `template` from `paragraph` (sanitized, `{n}` to `[[k]]`); answers array to alternatives (max 10); `max_words` parsed from the instruction ("NO MORE THAN TWO WORDS", "ONE WORD AND/OR A NUMBER", case-insensitive); if absent, the largest answer word count | `max_words` inferred: WARNING `max_words_inferred`. An alternative longer than `max_words`: ERROR. HTML styling, colours, inline images in `paragraph` dropped: WARNING `html_downgraded` / `image_dropped`. |
| `DROPDOWN` (question `question`, `options[]`, `answer`) | `MULTIPLE_CHOICE_SINGLE` | as MCQ | Inline dropdown-in-text rendering is lost: WARNING `dropdown_downgraded`. Not producible from docx. |
| Any other string | none | none | ERROR `unknown_type`, group skipped, listed with its index and question numbers. |

Part/test-level fields:

| Reference field | Our target | Note |
|---|---|---|
| `type` Reading/Listening | `skill` of passage and groups | A file whose skill differs from the page chosen by the admin: ERROR `skill_mismatch` (as the reference does). |
| `title` | passage `title`, exam set title (single part) | Tag-stripped, max 190. |
| `part_number` | exam part `label` "Part n" and ordering | `part_number` outside 1..3 Reading, 1..4 Listening: ERROR. |
| Reading `passage` | passage `body` | No `<`: split on blank lines and wrapped in `<p>` with escaping. With HTML: `HtmlSanitizer` with the passage allow-list; images removed (ERROR-free WARNING `image_dropped` with count). |
| Listening `passage` (script) | passage `transcript` | Admin and post-result only, same meaning. |
| Listening `audio_url` | `passage.audio_asset_id` | NEVER fetched by the server (SSRF, copyright). Becomes a required upload in review (section 4.3). WARNING `audio_missing`; part cannot be READY or published until an AUDIO asset is linked. |
| `explanation` (whole key HTML) | `passages.explanation_html` | Sanitised (template allow-list) and stored on the passage; shown only after submit. Per-question `explanations` map to `question_explanations` (plain). Not part of the idempotency hash. |
| `time` | none | Timing is exam-version config (`EXAM_ENGINE_ARCHITECTURE.md` section 4): INFO `time_ignored`. |
| `isBasic`, `backgroundImageURL`, `locked`, `password` | none | Not in our model: INFO `field_ignored`. |
| (absent) `module` | `module` required by us | Admin selects ACADEMIC / GENERAL_TRAINING / BOTH in review; no default is invented. |
| (absent) content origin | `source`, `confirm_original` | Importer sets `source = "import:" + sha256(canonical payload)` (63 chars, fits 190) and requires the admin's originality confirmation (section 4.6). |

Issue reporting contract: each issue is `{severity: ERROR|WARNING|INFO, code, path, params}` where `path` is `parts.0.groups.2.questions.1` style, matching the existing validator error paths. ERROR means the group (or part) is not importable as-is or cannot become READY; the admin can fix it in review, skip the group, or cancel. WARNING means imported but must be reviewed. INFO is shown collapsed. The backend sends `code` + `params` + an English `message`; the frontend translates by `code` (ADR-010 module, en/vi). Nothing is dropped silently.

## 4. Recommended architecture (PROPOSED)

### 4.1 Where parsing happens

Two decisions, kept apart:

1. DOCX to reference-shaped JSON happens in the BROWSER (as the references site does).
   - Problem solved: reproduce the reference conventions exactly (requirement (b)) at the lowest risk. The parser is 1236 lines of heuristics on HTML produced by `mammoth`; porting it verbatim (TypeScript, same React stack) keeps behavior identical and testable with the two sample files. Rewriting it in PHP means also writing our own docx-to-HTML (runs, bold, tables, lists, images) and re-deriving every heuristic.
   - Why existing approach is insufficient: neither frontend nor backend has any docx capability today.
   - Cost: two npm packages (section 5), lazy-loaded only on the import page; the browser, not the server, opens the untrusted zip. Heuristic parser logic is not authoritative business logic (it only produces a draft that the server validates), so rule "do not duplicate business logic" is respected.
2. JSON (both sources) to our model is converted and validated ONLY on the BACKEND, in one place.
   - Problem solved: one authority for the type mapping, sanitization and validation (`QuestionPayloadValidator`, `HtmlSanitizer`), identical result for a `.json` file and a `.docx`, no trust in browser output.
   - The browser never sends raw docx HTML to be rendered; the preview renders the server's sanitized result.

Alternative rejected for v1: backend-only docx parsing (PHP `ZipArchive` + DOM, no composer package, needs `ext-zip` in hosting). It avoids npm dependencies and moves zip/XML handling into PHP tests, but costs a new docx-to-HTML reader and a PHP port of the parser (several days more, higher divergence risk from the reference conventions). It is the fallback if the PO refuses the npm packages (OPEN Q3).

Rejected: reuse of the reference "AI read and import" (external AI cost, privacy rules `.claude/rules/security.md`, not requested).

### 4.2 Staged flow

No staging table, no queue, no background job: everything is request/response, stateless until the final commit. The admin's browser holds the working draft.

1. Choose: skill (Reading | Listening) and source: `.json` (one file) or `.docx` (paper + key; Listening docx see Q2).
2. Parse (client): validate extension/size/zip structure (4.5), then for docx run analyze to confirm part number and per-group type (the reference two-pass dialog), then produce reference-shaped JSON plus parser warnings. For `.json` read text and `JSON.parse`; accept the three container shapes of the reference plus our native format (section 6).
3. `POST /api/v1/admin/exam-imports/convert` (JSON body, no DB writes, no side effects, idempotent by nature): body `{ skill, parts: [reference parts or native parts], type_overrides?: {...}, client_warnings?: [...] }`. Returns `{ data: { parts: [ { part_number, passage{title, body, transcript, audio_ref}, groups: [ native group bodies (QuestionGroupRequest shape) + detected_type + alternatives ], issues[] } ], duplicate?: {...} } }`. Parts are sorted by `part_number`.
4. Review (client): per part, rendered from the converted (sanitized) data: passage, groups with key table, type dropdown (re-calls convert with `type_overrides`), issues list grouped by severity, Listening audio upload (4.3), module select, optional group skip. Admin can edit via the existing passage/group editors later; v1 review is read, change type, skip, upload audio.
5. Target and confirmation: (a) "bank only", (b) "new exam set (DRAFT)": kind PART_TEST for one part, SKILL_TEST for several parts of the same skill, parts labelled "Part n"; (c) "add as a part to an existing DRAFT version". Checkbox of originality (required, uses the project copyright note).
6. `POST /api/v1/admin/exam-imports` (commit): body = reviewed parts in native format + `target` + `confirm_original` + `status_ready` (default false). One DB transaction creates passages, groups, (set, version composition). Imported passages/groups are created as DRAFT by default (the import cannot assure keys: see the "NOT GIVEN" default and docx key warnings); READY only if the admin ticks "mark READY" and validation is complete. The service NEVER publishes; publishing stays the existing admin action.
7. Result: links to created set/passages/groups; `GET .../validate` of the version gives the publish checklist.

A `dry_run: true` flag on commit runs the full create inside a rolled-back transaction to surface validator errors that `convert` cannot (e.g. media existence); the frontend calls it before enabling the final button. (Alternative of a separate staging table: rejected, no need while the draft lives in the browser.)

Backend components (PROPOSED, minimal):
- `ExamImportController` (Admin namespace) + `ExamImportRequest` (size/shape caps) + `ExamImportService` in `app/Services/Exams/`. Justification for the new service: it holds the converter and the transactional commit that span `QuestionBankService`, `ExamAdminService` and `MediaAssetService`, none of which should own import mapping. It adds no repository/action/event layers; it calls the existing services unchanged. Cost: one class (~400-600 lines), PHPUnit tests, no ops cost.
- Routes in the existing `/api/v1/admin` group; throttle `admin-write` for commit, `admin-exam-check` bucket for convert (read-like, 30/min).
- No schema change, no migration (SCHEMA.md untouched).
- Audit: `exam_import.committed` with counts, source hash and created ids, never content (`.claude/rules/logging.md`).

### 4.3 Media

- Listening audio: reference gives only an `audio_url` string. The review step shows "Audio required" per part with a file picker that calls the existing `POST /admin/media` (`kind=AUDIO`, `confirm_original` passed through, throttle 10/min, MP3 or audio-only M4A, 20 MB default). The returned asset id goes into the part before commit. A part without audio is importable only as DRAFT. Auto-link on re-import of our native export: match by `audio_ref.sha256` against `media_assets` (indexed column), else ask for upload. No server-side URL fetch ever.
- Passage and question images from docx: our passage body and templates cannot hold images (FACT). v1 reports `image_dropped` with the count and location (passage / group n). Images are not extracted or uploaded. Later option (OPEN Q4): offer docx image extraction into a DIAGRAM group (needs PNG/JPEG and coordinates, a UI of its own).
- Reference `backgroundImageURL`: ignored.
- Native export never embeds bytes; it carries `{sha256, original_name, kind}` references (section 6).

### 4.4 Per Part import

- File unit: a reference JSON/docx pair is one part. A JSON file may contain several parts (array or `{tests: []}`); a native file always has `parts[]`.
- Import units: always "part = passage + groups" bank items (reusable independently, as `QUESTION_BANK_DESIGN.md` intends). Composition into an exam is optional and chosen by the admin (4.2 step 5). Duplicate part numbers in one file: ERROR.
- Numbering warning: because our numbers are consecutive per section, importing only reference Part 2 (questions 14-26) into a PART_TEST yields 1-13. INFO `numbering_recomputed` with old and new ranges. Full set of Parts 1-3 in order reproduces 1-40 if question counts match.
- A skill section (full Reading) is built by importing three parts into one SKILL_TEST set; FULL_MOCK composition remains a manual admin task.

### 4.5 Security

Untrusted inputs: the `.docx`, the `.json`, and anything inside them (`.claude/rules/security.md`).
- No file ever reaches the server except audio (existing hardened upload). Docx and JSON are read in the browser; the server receives bounded JSON. That removes server-side zip bomb, zip-slip, XXE/entity expansion and executable-content storage risk for this feature.
- Client pre-checks (usability, not security): extension `.docx`/`.json`, size limits `.docx` 10 MB, `.json` 2 MB (ASSUMPTION, configurable constants); before calling mammoth read the zip central directory and reject if entries > 500, declared uncompressed total > 50 MB, or `word/document.xml` > 10 MB, or the file lacks `[Content_Types].xml`/`word/document.xml`; ignore macros (`vbaProject.bin`), embedded objects and external relationships (never followed). QA includes a zip-bomb fixture and a billion-laughs DOCTYPE fixture to confirm `mammoth`'s XML reader does not expand entities (verification required, not assumed).
- Server caps (FormRequest, the real enforcement): request body <= 2 MB (config `exam.import_max_kb`), parts <= 8, groups per part <= 30, questions per group <= 60 (existing), string field lengths as in the existing validators, depth-limited JSON decode (`json_decode` with depth 32), only whitelisted keys are read (unknown keys ignored, never merged), so no mass assignment or prototype pollution.
- Sanitization (server, existing code): passage body, explanation HTML and templates via `HtmlSanitizer::RICH_TAGS`/`RICH_ATTRIBUTES` (headings, lists, tables with colgroup/colspan/rowspan/width, sup/sub/mark/s, and a strict `style` property allow-list: text-align, text-indent, margin-left, padding-left, font-weight, font-style, text-decoration, color, background-color; full list in API_CONTRACT "Rich HTML allow-list"); every other text field `strip_tags`. Script, style tags, iframe, event handlers, `javascript:` links, images and url()/expression in styles cannot survive. The client renders only the server's sanitized output; unsanitized docx HTML never goes to `dangerouslySetInnerHTML`.
- Authorization: `/admin` group, admin only, with guest 401, customer 403 and suspended-admin 403 covered by the existing router-wide authorization test (new routes must be listed). Keys appear in the response, therefore admin only and `Cache-Control: no-store`.
- No outbound requests from the importer (no URL fetch, no AI call). Copyright: the importer cannot verify originality; the commit requires the admin's attestation (`confirm_original`), recorded with who/when on every created row, as for manual authoring. The two sample docx are third-party looking content: they must not be committed as fixtures without PO confirmation (OPEN Q5).
- Logging: counts and codes only; no passages, answers or file names beyond the hashed source.

### 4.6 Idempotency

- `convert` and `dry_run` are pure.
- Commit: no new table. Each created passage stores `source = "import:" + sha256(canonical converted payload of that part)`. Inside the commit transaction the service looks for an existing passage (same skill, same `source`); if found it answers 409 `reason: import_duplicate` with the existing ids unless the body sets `allow_duplicate: true`. The same check is shown in convert as `duplicate` so the admin is warned before commit. This makes double clicks and retried requests safe without storing Idempotency-Keys (the checkout-style `Idempotency-Key` is optional and not stored; the duplicate check is the guarantee). Residual risk: two truly concurrent identical commits can both pass the check (admin only, low); accepted and tested as a known limit, or closed later with a unique index (needs database-engineer, OPEN).
- Whole commit is one transaction: all parts or none; media uploaded earlier are independent assets and stay (reusable, deletable in the media list).

### 4.7 i18n and theming

Admin UI strings and issue `code` messages go through the existing in-house i18n module (en/vi); issue params are numbers/paths only. The imported content stays English. Styling uses existing admin components (`features/admin/ui.tsx`, `admin.css`); no new design tokens.

### 4.8 Tests

Backend (PHPUnit, MySQL): converter unit tests per mapping row (including every ERROR/WARNING code), a golden test that a synthetic reference export converts and commits, skill-mismatch, Listening type restrictions, sanitization (script, `onerror`, `javascript:`, nested tables), size caps, duplicate 409, transactional rollback on the third group failing, authorization on every new route, audit rows, no key leakage into student resources (existing test remains green).
Frontend (Vitest): parser port tests with the two sample files, plus synthetic docx for each of the 8 detected kinds; zip pre-check rejections; JSON container shapes (single, array, `{tests}`, extra fields, `answers[]` vs `answer`); review UI states; `tsc -b`, lint, build.
E2E (Playwright, one scenario): upload JSON, review, upload audio, commit to a new DRAFT set, open the existing validate/preview.
Verification of requirement (a) needs a REAL file exported from the references site (OPEN Q1); until then (a) is verified only against the schema derived from code.

## 5. Dependency note (needs explicit approval, none installed)

What the references use: client `mammoth` (docx to HTML, `convertToHtml`, `transformDocument`, `styleMap`), `jszip` (raw XML for colours), plus browser `DOMParser`/`TreeWalker`; `@shared/schemaAdmin` types (their own). Server: no docx library (the AI endpoint receives text).

Smallest option (recommended): frontend `mammoth` only, loaded with dynamic `import()` on the import page (not in the main bundle). `jszip` is a transitive dependency of `mammoth`; add it as a direct dependency only if we keep the central-directory pre-check on `JSZip`; otherwise a ~30-line manual zip directory check avoids it. We drop colour/highlight preservation (no value for our sanitized output), which removes the second reason the references import `jszip`. Licenses to be checked by the reviewer before approval (mammoth BSD-2-Clause, jszip MIT or GPLv3 dual: ASSUMPTION, verify). Maintenance cost: one dependency to keep patched; operational cost: none.
Zero-dependency fallback: backend with PHP `ZipArchive` + DOM (`ext-zip` must be enabled on the host, `ext-dom` is already used) and our own reader; larger scope (section 4.1).
No PHP docx package (for example phpoffice) is proposed.

## 6. Export in OUR format (JSON round trip) and shipped samples

Native format (PROPOSED), `format: "ielts-platform-exam-part"`, `version: 1`. Group objects are exactly the existing `QuestionGroupRequest` body, so the round trip needs no conversion:

```
{
  "format": "ielts-platform-exam-part", "version": 1,
  "skill": "READING", "module": "ACADEMIC",
  "parts": [ {
    "part_number": 2,
    "passage": { "title": "...", "body": "<p>...</p>", "transcript": null,
                 "audio_ref": { "sha256": "...", "original_name": "p1.mp3" } },
    "groups": [ { "question_type": "SUMMARY_COMPLETION", "title": "...", "instruction": "...",
                  "payload": { "schema_version": 1, ... },
                  "questions": [ { "payload": {...}, "answers": [ {"value": "A"} ], "marks": 1, "explanation": {"en": "...", "vi": "..."} } ] } ]
  } ]
}
```
Rules: `image_asset_id` in diagram payloads is exported as `image_ref {sha256, original_name}`; ids, statuses, revisions and `source` are not exported. The importer detects `format`: `ielts-single-test` goes through the converter (section 3); `ielts-platform-exam-part` skips conversion but still runs full validation, sanitization and media matching (a native file is untrusted too).
Export endpoints (admin only, include answer keys, audit `exam.exported`, `no-store`): `GET /admin/exam-sets/{id}/versions/{version}/export` (all parts of a version) and `GET /admin/passages/{id}/export` (passage with its groups). We do not emit the reference format (lossy, no requirement).

Samples to ship (PROPOSED paths, authored by us, original synthetic content so no copyright question):
- `docs/samples/exam-import/reference-reading-part.json` (reference format, covers all 8 mapped types plus extra DB fields).
- `docs/samples/exam-import/reference-listening-part.json` (Listening with `audio_url`, script, MATCH_TABLE, FILL_BLANKS).
- `docs/samples/exam-import/native-reading-part.json` and `native-listening-part.json` (our format).
- `docs/samples/exam-import/reading-part-template.docx` + `reading-part-key-template.docx` (blank templates following the conventions in 1.2, downloadable from the import page).
- Backend test fixtures copy the JSON under `backend/tests/Fixtures/exam-import/`; frontend fixtures under the import feature folder.
The two reference `.docx` files are used as private QA inputs only until the PO answers OPEN Q5.

## 7. Task breakdown

| # | Agent | Task | Depends on |
|---|---|---|---|
| B1 | backend-engineer | `ExamImportService` converter (section 3 table), issue codes, sanitization reuse, config keys (`exam.import_max_kb`) | approval |
| B2 | backend-engineer | `ExamImportRequest`, `ExamImportController` (`convert`, commit with `dry_run`), routes, throttles, audit, duplicate detection via `source` | B1 |
| B3 | backend-engineer | Export endpoints and native format, media `sha256` matching | B1 |
| B4 | backend-engineer | API contract section "Exam import" in `docs/api/API_CONTRACT.md` (before frontend work, per `architecture.md`) | B1 design |
| F1 | frontend-engineer | Port of `docx-test-parser` to `features/admin/examImport/` (analyze/confirm/parse), zip pre-check, lazy `mammoth` import | dependency approval |
| F2 | frontend-engineer | Import page: stepper, JSON container detection, review (issues, type change, audio upload, module), target and confirmation, result; routes and entry buttons from `ExamSetsPage` and `QuestionBankPage`; i18n en/vi | B2, B4 |
| F3 | frontend-engineer | Export buttons, template downloads | B3 |
| Q1 | qa-engineer | Run both reference docx and a real reference JSON export through the importer; fixture matrix; zip-bomb and XXE fixtures; Vitest and PHPUnit coverage review; Playwright scenario | B2, F2 |
| R1 | security-reviewer / code-reviewer | Review upload-free design, sanitization, limits, authorization | after B2, F2 |
| D1 | database-engineer | Only if OPEN Q7 (unique index for concurrent duplicate) is chosen | PO |

Docs to update after approval: `API_CONTRACT.md`, `SYSTEM_ARCHITECTURE.md` (pointer), and an ADR recording the dependency approval (`docs/decisions/`). This document is the only file changed now.

## 8. Risks

- Heuristic docx parser: wrong group boundaries or answers on files unlike the samples; mitigated by the confirm dialog, type override, DRAFT-by-default and issue report, but a human must review keys.
- Unverified reference JSON (no real export in repo) and unverified sample docx XML (section 0): requirement (a)/(b) acceptance depends on Q1.
- Lossy conversion (drag-drop to word-bank completion, headings paragraph letters, dropdown, images, explanations).
- Copyright of imported third-party exam material; only attestation, no verification (`QUESTION_BANK_DESIGN.md` section 4 "Content origin").
- New npm dependency (supply chain, size).

## 9. Open questions for the Product Owner

1. Can you provide one real JSON file exported by the references site (Reading and Listening)? Without it requirement (a) cannot be accepted, only designed.
2. Listening Word import: the references importer supports Reading only. Do you want Listening `.docx` in this release (we would reuse the same conventions; needs real Listening sample files and a definition of where the script/transcript sits), or JSON only for Listening now?
3. Approve adding `mammoth` (and optionally `jszip`) to the frontend, or choose the zero-dependency backend fallback (more effort)?
4. Images inside passages/questions (docx): is "dropped with a warning" acceptable for v1, or must they be preserved (needs a design change: image support in passages or a DIAGRAM extraction flow)?
5. May the two reference `.docx` files be used as committed test fixtures, or are they third-party material that must stay out of the repository?
6. Should the answer-key document be kept as per-question explanations (parsed lines "n ... answer key: ...") instead of being dropped?
7. Is a small risk of duplicate content on two truly simultaneous identical imports acceptable, or should a unique index be added (schema change)?
8. Import creates DRAFT by default and never publishes; is "mark READY" at import time wanted, or only after manual review?
9. Default `module` (Academic / General Training / Both) for imported content, and whether the set kind for multiple parts should be SKILL_TEST (proposed) or per-file choice.
10. Do you want the reference format also as an EXPORT target (to move content back to the references site)? Not proposed.

## Free Reading pack seeder

`php artisan db:seed --class=ReadingFreePackSeeder` (explicit, not part of `DatabaseSeeder`; works in every environment, needs an ADMIN user). It imports each `backend/database/seeders/data/reading_free/*.json` (one `ielts-single-test` part per file, sorted by name) with `mark_ready`, creates a PART_TEST/READING exam set with the stable slug `reading-free-<file name>` (title from the JSON, else `Reading Practice – Part N – NN`), and publishes it through `ExamPublishService`. A file that fails conversion, import or publish validation is skipped with a warning (console and log) and the run continues. Then it creates or updates the bundle `free-reading-pack` ("Free Reading Practice Pack", price 0 = trial, USD, 30 days), adds every published set not yet in it and publishes it (ADR-023). Re-running creates nothing twice (sets are found by slug, content by the `import:<sha256>` source). `ReadingFreePackContentTest` checks every content file (no ERROR issues, one part, 10-14 keyed questions).

## 10. Approval history

| Date | Change | Approved by |
|---|---|---|
| 2026-12-19 | Initial DRAFT proposal (AI-generated) | Pending |
