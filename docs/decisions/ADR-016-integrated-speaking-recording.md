# ADR-016: Integrated Browser Speaking Recording

Status: Accepted (Product Owner approval, 2026-12-02; the PO delegated remaining choices to the recommendations recorded here).

## Context
Speaking must be part of the Full Mock workflow with microphone permission, recording state, upload with retry, secure storage and locking. The brief forbids large audio blobs in relational tables and forbids assuming recordings survive browser close before upload completes. Phase 1 has no recording or media upload (only logo/avatar), a private local disk and an S3 template (`backend/config/filesystems.php`), a database queue, and an authenticated avatar endpoint as precedent. Adding dependencies needs approval (ADR-009).

## PO update (2026-12-02)
- Storage: PO-DECIDED direction that audio is stored on "hosting" (web hosting, not necessarily S3). Storage goes through Laravel's filesystem disk abstraction on a private disk, with the backend configurable (hosting local disk now, S3-compatible or other later). The hosting product is unknown; constraints and the prerequisite checklist (PHP limits, disk quota, no ffmpeg, queue worker/cron, HTTPS, bandwidth, backup) are in `SPEAKING_RECORDING_ARCHITECTURE.md` section 6A and must be confirmed before Sprint 11.
- Retention (PO-DELEGATED, recommendation adopted, changeable): 12 months after the attempt, user deletion on request, admin purge, all configurable. AI processing of audio requires explicit consent and a disclosure.
- Status unchanged: DRAFT / Proposed, not approved.

## Decision (proposed)
- Capture with the native `getUserMedia` + `MediaRecorder` over HTTPS; MIME chosen at runtime via `isTypeSupported` from a preference list; no transcoding in the first release.
- Chunked upload: one take per question response; ordered raw-body segments (`PUT /recordings/{id}/segments/{seq}`), idempotent per sequence number, resumable via a status endpoint, finalized server-side by concatenation after validation. Client queue mirrored to IndexedDB for refresh recovery where available.
- Storage: dedicated private filesystem disk, backend configurable (hosting local disk first per the PO; S3-compatible bucket only if later approved). Playback is a signed/authorized Laravel route streaming with Range support. MySQL holds metadata only (`speaking_recordings`, `recording_segments`).
- Access: owner/admin only, authorized per request, short-lived URLs (or authenticated Range streaming), admin access audited.
- Locking at section/attempt submission; a bounded upload grace for takes created before the lock.
- Retention: scheduled purge command run from the hosting cron; recommended default 12 months (PO-DELEGATED), configurable.
- No claim of lockdown or anti-cheating capability.

Details and limits: `docs/architecture/SPEAKING_RECORDING_ARCHITECTURE.md`.

## Alternatives Considered
- Single blob upload at the end: simple, but a failure loses the whole response; rejected given the recovery requirement.
- A resumable-upload standard (for example tus) or third-party recorder libraries: new dependencies and server components not justified for small segments.
- Direct browser-to-S3 multipart upload: avoids PHP handling but needs S3 now, CORS and signing complexity, and weaker server-side validation; reconsider if volume requires it.
- Server transcoding (ffmpeg) to a single format: improves playback compatibility, adds an operational dependency (and ffmpeg is likely unavailable on shared hosting); deferred pending the examiner-browser decision.
- Storing audio in MySQL: rejected by the brief.

## Consequences
- New private disk configuration, upload limits (PHP/web server body size), rate-limit buckets and a purge job.
- Browser variability (Safari/iOS) must be verified by a device spike before Sprint 11 scope is final; matrix items marked VERIFY remain unconfirmed.
- Live recordings cannot be resumed after browser close; the product must say so.
- Voice data is sensitive: privacy/legal review, retention policy and deletion handling are required before launch.
- Depends on ADR-015 (question association) and the attempt lifecycle in `EXAM_ENGINE_ARCHITECTURE.md`.
