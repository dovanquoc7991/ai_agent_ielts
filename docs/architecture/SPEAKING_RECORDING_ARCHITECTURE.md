# Speaking Recording Architecture (Phase 2)

Status: APPROVED (Product Owner approval, 2026-12-02). Remaining open questions resolve to their recommended defaults; external prerequisites (verification of timings and seed band tables, hosting capabilities, AI vendor and budget) stay open and are tracked in PHASE_2_REQUIREMENTS.md section 11.
Owner: architect
Decision record: `docs/decisions/ADR-016-integrated-speaking-recording.md`.
Related: `EXAM_ENGINE_ARCHITECTURE.md` (attempt lifecycle, timers, locking), `QUESTION_BANK_DESIGN.md` (tables), `SCORING_AND_ANALYTICS.md` (evaluation), `docs/design-system/EXAM_PLAYER_UI_SPEC.md` (recording UI).
Scope: browser recording in the Full Mock Test (integrated) and in independent Speaking Practice (same mechanism, different configuration). Confirmed by the PO: recording in the browser, no large audio blobs in relational tables, no assumption that a recording survives browser close before upload completes.

PO answers applied (2026-12-02, status stays DRAFT, nothing approved). Labels used in this document: PO-DECIDED (the PO answered), PO-DELEGATED (the PO said "your choice"; our recommendation is adopted but remains changeable), OPEN (unanswered).
- Audio storage on "hosting": PO-DECIDED direction (storage through Laravel's filesystem disk abstraction, private, backend configurable). The hosting product is still unknown; see section 6A.
- Retention and AI privacy: PO-DELEGATED (recommendation adopted, sections 10 and 12).

## 0. Verified baseline and confidence legend

Verified in the repo: no recording/upload code exists; the only uploads are the logo and avatars; private local disk (`backend/config/filesystems.php`, `local` root `storage/app/private`) and an S3 disk template exist; avatars are served through an authenticated endpoint (`docs/database/SCHEMA.md` users avatar note); queue driver `database`; global API limiter 60/min per user.

Browser statements use these labels. Nothing below was tested in this task (documentation only):
- CONFIDENT: well-established behavior of the web platform.
- VERIFY: believed true from general knowledge but version-dependent; must be verified on real devices before the design is finalized (a spike is Sprint 11 task 1).

## 1. Client capture

- API: `navigator.mediaDevices.getUserMedia({ audio: {...} })` plus `MediaRecorder`. No library (ADR-009).
- Secure context: `getUserMedia` exists only on HTTPS (or `localhost`). CONFIDENT. Production must serve the SPA over HTTPS (already a Phase 1 production requirement; `SEC-*` cookie findings in KNOWN_ISSUES). The player checks `window.isSecureContext` and `navigator.mediaDevices` and shows the "unsupported/insecure" state if absent.
- Permission: requested from a user gesture on an explicit "Check microphone" step before the speaking section starts (not at the moment the first question appears). States: `prompt`, `granted`, `denied`, `no_device`, `busy`. `navigator.permissions.query({name:'microphone'})` is not reliable everywhere (VERIFY, especially Safari/Firefox); the design relies on the outcome of `getUserMedia` instead.
- Microphone check step: level meter (Web Audio `AnalyserNode`), short test recording with playback; blocks the section start if no signal is seen after N seconds (warning, not hard block, since a quiet environment is legitimate).
- Constraints: mono, `echoCancellation`, `noiseSuppression` and `autoGainControl` defaults left on unless the PO wants raw audio (open question; AI transcription generally copes with defaults). Sample rate is chosen by the browser.
- Recorder: `new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000..64000 })` (ASSUMPTION 48 kbps is adequate for speech; the PO/AI vendor may require more). `start(timesliceMs)` with about 5000 ms so chunks arrive incrementally.
- Pause/resume: `pause()`/`resume()` exist on MediaRecorder in current evergreen browsers (CONFIDENT for Chrome/Firefox, VERIFY for iOS Safari). Pause is exposed only when `speaking.pausable` is configured; Full Mock defaults to NOT pausable (real exams are continuous; ASSUMPTION).
- Track loss: listen to `track.onended`/`mute` (headset unplugged, permission revoked) and to `recorder.onerror`; move to the `device_lost` state, keep chunks already captured, offer re-test and re-record per configuration.
- Playback before submit: build a `Blob` from the chunks on the client (or stream the uploaded file through the playback endpoint after finalize; the latter proves the upload round-trip and is preferred when allowed by configuration).

## 2. MIME support matrix

Never user-agent sniff. At runtime iterate a preference list with `MediaRecorder.isTypeSupported()` and use the first supported type:

`audio/webm;codecs=opus` -> `audio/ogg;codecs=opus` -> `audio/mp4` (AAC) -> browser default (`new MediaRecorder(stream)` and read `recorder.mimeType`).

| Browser | Expected recording container | Confidence |
|---|---|---|
| Chrome / Edge / Chromium (desktop, Android) | `audio/webm;codecs=opus` | CONFIDENT. `audio/mp4` recording in newer Chromium: VERIFY. `audio/ogg`: expect unsupported, VERIFY |
| Firefox (desktop, Android) | `audio/ogg;codecs=opus` historically; `audio/webm;codecs=opus` in newer versions | OGG: CONFIDENT. WebM in current versions: VERIFY |
| Safari macOS | `audio/mp4` (AAC) | CONFIDENT for MediaRecorder with mp4 on modern Safari. WebM/Opus recording only in recent versions: VERIFY |
| Safari iOS / iPadOS and every iOS browser (WebKit engine) | `audio/mp4` (AAC) | Same engine as Safari; CONFIDENT that browsers on iOS use WebKit; VERIFY per iOS version |

iOS/iPadOS caveats (VERIFY each on devices; design handles them by assuming the worst):
- Recording must be started from a user gesture; mic permission can be re-requested per page load/session, so the check step runs every time the section starts.
- Recording can be interrupted when the page is backgrounded, the screen locks, or a call/Siri takes the audio session; treat `visibilitychange` to hidden during recording as a warning and treat unexpected `stop`/track end as `interrupted`.
- Playing audio while a capture session is active can change audio routing (earpiece vs speaker); do not play back and record at once.
- In-app browsers/webviews (social apps) may not support `getUserMedia`; the support check shows "open in Safari/Chrome".
- Audio produced is often AAC in MP4 fragments; chunk concatenation behavior must be verified (section 3 caution).
- Storage in IndexedDB can be evicted by the OS under pressure and in private browsing; do not treat it as durable.

Server allowlist: `audio/webm`, `audio/ogg`, `audio/mp4` (parameters like `codecs=` stored in a separate informational column or dropped). The real type is established by magic-byte sniffing, not by the client-declared header: EBML header `1A 45 DF A3` (WebM), `OggS`, `ftyp` box (MP4).

Playback compatibility (examiner/admin and AI): examiners must be able to play WebM/Ogg/MP4 in the admin UI. Chrome plays WebM and MP4; Safari playing WebM/Ogg is not guaranteed (VERIFY). Decision for the first release: store as recorded, no transcoding (no ffmpeg dependency, ADR-009); document supported examiner browsers (Chrome/Edge/Firefox desktop). If universal playback or AI-vendor format limits require normalization, adding server-side transcoding (ffmpeg) is a separate approved change. Open question 3.

## 3. Chunked upload protocol

Caution recorded from general knowledge of MediaRecorder (VERIFY by spike): chunks from `timeslice` are consecutive slices of ONE container stream. Only the first chunk carries the container header, so single chunks are not independently playable, but concatenating all chunks in order yields a valid file. The protocol therefore uploads ordered byte slices and the server concatenates; it does not treat segments as separate audio files. A truncated stream (missing tail) is generally still playable but may lack duration metadata.

Entities: `speaking_recordings` (one take) and `recording_segments` (one chunk) per `QUESTION_BANK_DESIGN.md`. All endpoints are under `/api/v1`, owner-scoped, subject to the attempt state (not locked, section IN_PROGRESS).

| Step | Request | Rules |
|---|---|---|
| 1 Create take | `POST /attempts/{a}/recordings` body `{ question_id, client_recording_id (UUID), mime_type }` | Idempotent on `unique(attempt, question, client_recording_id)` (replay returns the same row, 200 + `Idempotent-Replayed`). Server checks section state, order rules, take limit. Returns `{ id, upload: { timeslice_ms, segment_max_bytes, max_duration_ms, max_total_bytes } }` |
| 2 Upload segment | `PUT /recordings/{id}/segments/{seq}` raw body (`Content-Type` = recorded type), header `X-Segment-Sha256` (optional) | `seq` starts at 0. Same seq and same hash: 200 no-op. Same seq different hash: 409 `segment_conflict`. Rejected over `segment_max_bytes` (ASSUMPTION 1 MB; 5 s of Opus at 48 kbps is about 30 KB) or beyond `max_total_bytes`. Stored on the recordings disk as a temporary part |
| 3 Status | `GET /recordings/{id}` | Returns `status`, `received_seqs` (compact ranges), `next_seq`: the resume point |
| 4 Finalize | `POST /recordings/{id}/finalize` body `{ segment_count, total_bytes, duration_ms, sha256? }` | Verifies contiguous `0..n-1`, byte total, sniffs magic bytes and size, concatenates segments into the final object (stream copy), records final size/hash, status `READY`, schedules removal of temp segments. Idempotent. 409 `segments_missing` with the missing list lets the client re-send |
| 5 Discard | `DELETE /recordings/{id}` | Only before lock and only if the configuration allows re-record; marks `DISCARDED` and purges files |

Client uploader: a FIFO queue, one in-flight segment at a time (preserves order, low memory; parallelism is not needed for 30 KB chunks), exponential backoff with jitter (1, 2, 4, 8 s, cap 30 s), unlimited retries until the section upload grace ends. Segments stay in memory until acknowledged; they are mirrored to IndexedDB (native API) to survive a refresh (section 7). On reconnect call step 3 and send only missing seqs. Segment PUTs carry the Sanctum cookie and `X-XSRF-TOKEN`; a 419 is retried once after refreshing the CSRF cookie (existing client behavior); a 401 pauses the queue and prompts re-authentication without discarding data.

Rate limiting: a dedicated limiter for segment PUT (about 30/min per user per recording, to be tuned) so it does not consume the global 60/min bucket.

Server handling details: read the raw stream (`$request->getContent(true)` / `php://input`), not multipart; check `Content-Length` before reading; PHP `post_max_size` and the web server body limit must exceed `segment_max_bytes` (a deployment note for `docs/operations/RUNBOOK.md`).

## 4. Recording unit, order, and timing

- Recording unit: one take per question response (Part 1 question, Part 2 cue card long turn, Part 3 question), associated with `exam_attempt_id` + `question_id` (and thereby part and section). One continuous recording per part is an alternative (open question 5); per question keeps retries, limits and association simple and gives AI/examiners clean units.
- Order control: the exam configuration (Part 1 -> 2 -> 3, question order within a part) is enforced on the SERVER for forward-only navigation: creating a take for a question is rejected (409 `out_of_order`) if the previous required question has no take and is not skipped under the configuration.
- Timing: preparation (for example the Part 2 cue-card minute) and response countdowns are driven by the client state machine from configured durations and bounded by server limits: section deadline, `max_duration_ms` on the take, and `created_at` of the take. A strictly server-enforced preparation countdown is not cheaply possible and is not claimed. Responses exceeding `max_duration_ms` are cut by the client (stop) and rejected by the server on finalize if `duration_ms` or bytes exceed the cap by more than a tolerance.
- Defaults are configuration, not code: `speaking.parts[n].prep_seconds`, `response_seconds`/`max_duration_ms`, `max_takes`, `pausable`, `playback_allowed`. PO-DECIDED direction is the official IELTS standard; the default values (Part 2: 1 min preparation, up to 2 min talk, etc.) are listed in `EXAM_ENGINE_ARCHITECTURE.md` section 4A as configuration defaults to be verified against current official guidance.

## 5. Limits (ASSUMPTIONS to confirm)

| Limit | Proposed default | Rationale |
|---|---|---|
| Max duration per take | configured per question (e.g. Part 2: 3 min, others 5 min cap) | Avoid runaway recordings |
| Max total per attempt | 60 min of audio, about 25 MB per take hard cap | 48 kbps is about 21 MB/hour |
| Segment size | up to 1 MB | Bounded memory and request time |
| Takes per question | 1 in Full Mock, N in Practice | Exam realism |
| Upload grace after lock | 10 min | See section 8 |
| Concurrent open recordings per attempt | 1 | Simplicity |

## 6. Storage

- PO-DECIDED direction: all recording (and Listening exam audio) bytes go through Laravel's filesystem disk abstraction, on a private disk, never `public`; the concrete backend is configuration (local/hosting disk now, S3-compatible or other later). Application code must call only `Storage::disk(config('exam.recordings_disk'))` style APIs and must not assume S3-only features (see 6A for the signed-URL fallback).
- A dedicated private disk `recordings` (new config entry under `config/filesystems.php`, env driven; local private disk on the hosting account for the first release; an S3-compatible bucket only if later approved). Not `public`. Never directly web-accessible (the disk root must be outside the web root or denied by server rules; verify on the hosting, 6A).
- Key layout: `recordings/{yyyy}/{mm}/{attempt_public_id}/{recording_public_id}.{ext}`, segments under `.../{recording_public_id}/seg-{seq}`. Names are generated by the server; client-provided names are not used.
- Server-side encryption at rest on S3 (SSE), or encrypted volume for local disk (deployment concern, flag in runbook). No public ACLs.
- Metadata in MySQL only (size, duration, hash, status, path); bytes only on the disk.
- Single-server `local` disk limits horizontal scaling; moving to S3 later requires no schema change because paths are relative to the disk.

## 6A. Hosting constraints and prerequisites (PO-DECIDED direction; hosting product unknown)

The PO stated audio will be stored on "hosting" (web hosting, not necessarily S3). Shared or limited hosting is therefore assumed (ASSUMPTION) until the product and plan are named. Constraints and how the design responds:

| Constraint | Design response |
|---|---|
| PHP `upload_max_filesize`, `post_max_size`, `max_execution_time`, web server body limit | Segments stay small (default 1 MB; 5 s of Opus at 48 kbps is about 30 KB; consider a 256 KB cap if the hosting is strict). Raw-body PUT of small segments avoids large single requests. Per-recording size and duration limits are enforced (section 5). The Listening audio admin upload is the largest single file: its size limit must fit the hosting limits, or admin upload is chunked/placed by other means (OPEN, decide after the hosting check) |
| Disk quota | Per-take and per-attempt byte caps, retention purge (section 10) and temp-segment cleanup keep growth bounded. Estimate: about 21 MB per hour of audio at 48 kbps; a full Speaking test is roughly 11-14 min, about 5 MB. Quota is monitored (admin figure: total bytes of non-deleted recordings from metadata). Final quota planning needs the user count (OPEN) |
| No ffmpeg / no shell binaries | Already the design: store as recorded, no transcoding (section 2). Audio duration for Listening uploads is measured without ffmpeg (for example from admin-provided metadata or the browser) if no PHP library is approved (decision at Sprint 7, ADR-009) |
| Queue worker may be unavailable (no supervisor/systemd on shared hosting) | Phase 1 runbook assumes a supervised `php artisan queue:work --tries=3` (`docs/operations/RUNBOOK.md`) and cron `schedule:run` every minute. Recording upload and finalize are synchronous request work and do NOT need a queue. Only AI evaluation and mail need one. Fallback when no persistent worker exists: keep `QUEUE_CONNECTION=database` and schedule `php artisan queue:work --stop-when-empty --max-time=50` (or `queue:work --stop-when-empty` from a `Schedule::command(...)->everyMinute()->withoutOverlapping()` entry) via the single cron `schedule:run`. Cost: job latency up to about one minute and a slightly higher cron-time load; acceptable for AI evaluation, which is not interactive |
| Cron availability and granularity | Exam expiry (`attempts:expire`) and `recordings:purge` depend on cron. Expiry is also enforced lazily on every request (engine doc section 6), so a missed run affects reporting and cleanup, not exam integrity. If the hosting offers cron only every 5 minutes or longer, the lazy path still protects deadlines; the section 8 upload grace and INTERRUPTED sweep become coarser. Must be confirmed |
| Streaming playback | No presigned S3 URLs. Playback is a Laravel route that authorizes at request time and streams the file with Range support, or a temporary signed route (Laravel `URL::temporarySignedRoute`) then stream (section 9). Cost: PHP worker time and bandwidth per playback; keep audio small and apply a rate limit |
| Bandwidth limits | Playback goes through the app, so each play counts as bandwidth; examiner/AI use is moderate. Monitor transfer; a later move to S3-compatible storage or a CDN is a configuration change plus the signed-URL branch |
| Backup | Hosting backup scope must include the recordings disk and MySQL together (metadata and files consistent). Purge must tolerate missing files. Restore tests are an operations item (runbook) |
| HTTPS | Required for `getUserMedia`; confirm certificate and HTTPS-only (HSTS) on the hosting. Production cookie and CORS settings from the Phase 1 security review still apply |
| File permissions / open_basedir | The storage path must be writable by PHP and not served by the web server |
| Hosting adds limits on inode counts | Segments are stored as separate temporary files; they are concatenated and deleted at finalize, which bounds file counts. Alternative if inodes are scarce: append segments to one temp file (single file per take) |

Prerequisites before Sprint 11 (checklist, OPEN until the PO/host answers): confirm hosting capabilities: (1) PHP version and `upload_max_filesize` / `post_max_size` / `max_execution_time`; (2) disk quota and inode limit; (3) cron availability and minimum interval, and whether a persistent process (supervisor) is allowed; (4) HTTPS and storage outside the web root; (5) outbound HTTPS to the AI provider is allowed (needed for the AI evaluation); (6) backup coverage and bandwidth allowance. The device spike (section 0) is a separate prerequisite.

Design steps that assumed S3 or a long-running worker and their fallback: section 9 (temporary URL for S3 becomes the signed streaming route as the primary path); ADR-016 "private S3-compatible bucket in production" becomes "configurable disk, hosting local disk first"; SCORING_AND_ANALYTICS section 4 (queue worker) falls back as in the table above. Nothing else changes.

## 7. Failure UX states and recoverability

Recording/upload states shown to the student (labels in the UI spec; i18n keys follow ADR-010): `checking_mic`, `ready`, `permission_denied`, `no_device`, `device_busy`, `unsupported_browser`, `insecure_context`, `recording`, `paused`, `device_lost`, `recorded_local`, `uploading` (progress), `retrying` (offline or server error), `saved` (finalized and verified), `upload_failed` (retry button, keep local copy), `interrupted` (page reload or crash), `locked` (read only), `incomplete` (submission closed before upload completed).

What can be recovered after the browser closes or reloads:

| Situation | Outcome |
|---|---|
| Segments already acknowledged by the server | Kept. The server marks the take `INTERRUPTED` after inactivity (sweep) and finalizes the partial concatenation; usually playable (VERIFY) but shorter |
| Segments not yet acknowledged but persisted in IndexedDB | Recoverable on the next visit in the same browser profile if the attempt is still open or within upload grace; upload resumes (VERIFY eviction/private-mode behavior) |
| Segments only in memory | Lost |
| The live recording itself | Cannot resume: the MediaRecorder session and microphone stream die with the page. Student starts a new take if configuration allows; otherwise the interrupted partial stands |
| Local blob playback before upload | Lost on close; the uploaded file remains |
| Different device | No local data transfers; only server-acknowledged segments survive |

No design can guarantee that a recording survives a crash before the first upload; the product copy must say so (UI spec).

## 8. Locking and submission

- A take is `locked_at` when its section is submitted or expires, or when the attempt is submitted. After lock: no new takes, no discard, no overwritten segments.
- Takes created before the lock may still receive segments and be finalized until `lock + upload_grace` (ASSUMPTION 10 minutes) so a slow connection does not forfeit a response made in time; the `client_recording_id`/`created_at` before the deadline is the proof. After the grace, unfinished takes finalize as `INTERRUPTED` and the Speaking result is flagged `incomplete`.
- The submission summary for Speaking shows per question: saved, uploading, failed. The final submit button warns if uploads are pending and offers "wait for upload" (recommended) or "submit anyway" (only if the PO allows).
- Speaking evaluation starts only when takes are finalized (see scoring doc).

## 9. Playback and access control

- Student playback (own takes, if `playback_allowed`) and examiner/admin playback go through `GET /recordings/{id}/playback`, which authorizes at request time (owner or admin) and returns a short-lived URL (TTL 60-120 s, ASSUMPTION). On the hosting local disk (first release, 6A): a temporary signed Laravel route that streams with Range support. On S3-compatible storage, if later adopted: `Storage::temporaryUrl`. The URL is a bearer; hence the short TTL, no listing of keys, and an `Cache-Control: private, no-store` response. `<audio>` needs Range for seeking and iOS: verify.
- Admin/examiner access to a recording is written to `audit_logs` (`recording.accessed`, subject = recording). Students' own playback is not audited.
- No endpoint lists files by path; recordings are addressed by ULID public ids; foreign ids return 404 (existing dashboard convention).

## 10. Retention and privacy

- Voice recordings are personal data and can identify a person; treat as sensitive (CLAUDE.md section 8, `.claude/rules/security.md`). A legal/privacy review before launch is required (not legal advice; jurisdiction unknown).
- PO-DELEGATED (recommendation adopted, changeable): keep recordings (and essays) 12 months after the attempt, then delete the file and mark the row `deleted_at`, keeping metadata and scores. The user can request deletion and an admin can purge; period and behaviors are configuration. (This supersedes the earlier 90-day assumption.) A daily scheduled command `recordings:purge` implements it (same pattern as `entitlements:expire`), designed to work from the hosting cron (6A) and to tolerate missing files. Partial temp segments are removed after finalize or after 24 hours of inactivity. Account deletion/anonymization (planned in SCHEMA.md section 6) must include recordings. The user-visible policy text and the legal review remain OPEN.
- AI minimization (see scoring doc section 7): raw audio is sent to a third party only with explicit user consent; the preferred input is a transcript, if a transcription step is later approved; otherwise no audio leaves the platform. Pseudonymous attempt reference only, no name, e-mail, profile fields; vendor terms (no training, retention) are checked when a vendor is chosen.

## 11. Security checklist

Server-side authorization on every endpoint; CSRF via Sanctum; magic-byte sniffing and size limits; generated paths; private disk; short-lived URLs; per-endpoint rate limits; per-attempt byte quota; no audio content or transcripts in logs (`.claude/rules/logging.md`); no secrets in URLs beyond the signature; Content-Disposition inline with a generated filename; `X-Content-Type-Options: nosniff` on playback responses; audit of admin access; test coverage for IDOR (another user's recording id), locked-take writes, replayed segments, oversized segments, wrong MIME. No claim is made that the browser prevents impersonation or external recording; recordings are evidence for evaluation only.

## 12. Risks and open questions

Risks: Safari/iOS MediaRecorder variability; no resume of a live recording; examiner playback compatibility; storage growth and cost; shared-hosting limits (PHP limits, quota, no persistent worker, bandwidth for app-streamed playback) that are unverified until the host is named; privacy and consent.
Open questions: (1) OPEN minimum supported browsers/OS list (iOS support required for Full Mock, or desktop only?); (2) OPEN may a student re-record in Full Mock; (3) OPEN transcoding/format normalization need and examiner browser; (4) OPEN audio quality requirement (bitrate) from the AI vendor; (5) OPEN recording per question or per part; (6) PARTLY RESOLVED: retention 12 months recommended (PO-DELEGATED), deletion rights adopted; consent text and legal review OPEN; (7) OPEN is a speaking section allowed to be submitted with failed uploads; (8) PO-DECIDED direction: hosting storage via the disk abstraction, S3-compatible later; the exact hosting product and its capabilities are OPEN (6A prerequisite list).

## 13. Approval history

| Date | Change | Approved by |
|---|---|---|
| 2026-12-02 | Initial proposal (AI-generated, DRAFT) | Pending |
| 2026-12-02 | Applied PO answers (hosting storage, retention recommendation, AI consent); still DRAFT | Pending |
