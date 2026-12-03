# ADR-017: Exam Player Reference and Shared Player Architecture

Status: Accepted (Product Owner approval, 2026-12-02; the PO delegated remaining choices to the recommendations recorded here).

## Context
The PO wants a professional computer-based exam experience for all skills. The reference URL (`demo-ielts.inspera.com` player) returned HTTP 403 when the Main Session fetched it because it needs an active assessment session. The reference has therefore NOT been inspected, and nothing in the project documents may claim details of it. Trademarks, logos, assets and source must not be copied.

## PO update (2026-12-02)
The PO answered "assumptions": proceed on the documented assumptions (A1-A10 in the UI spec). PO-DECIDED. The screenshots were NOT provided, so the reference remains UNINSPECTED and every pattern stays labelled "unverified" in the UI spec. The screenshot checklist is kept as an optional later verification and no longer blocks design. This ADR remains DRAFT / Proposed and is not approved.

## Decision (proposed)
- Use the reference as inspiration for general computer-based-exam patterns only; any pattern taken from general knowledge is labelled "assumption, unverified against reference" in the UI spec (`docs/design-system/EXAM_PLAYER_UI_SPEC.md`) until the PO supplies screenshots or recordings of the reference.
- Build our own player: one shared shell (layout, header, timer, connection and save indicators, navigator, footer, submission summary, dialogs) plus a specialized workspace per skill and an answer component per question type. All three modes use the same shell; behavior comes from the configuration snapshot of the attempt, not from mode checks in components (`EXAM_ENGINE_ARCHITECTURE.md` section 4).
- Implementation inside the existing frontend stack: React 19, TanStack Query, plain CSS tokens (ADR-008), in-house i18n (ADR-010), native `<audio>` and `MediaRecorder`, no new dependencies (ADR-009). Dedicated lazy route outside the dashboard layout.
- The server is authoritative for time, locking and answer-key protection; the client renders and persists via autosave.

## Alternatives Considered
- Embed a third-party exam player or LMS player: licensing and cost, loss of control, conflicts with the design system.
- Copy the reference's look closely: legal and trademark risk, and the reference is not even accessible.
- A separate player per mode or per skill: duplicates lifecycle, timers and autosave.
- A UI component library or a rich-text/highlight library: new dependencies, deferred until a concrete need and approval.

## Consequences
- The UI spec must keep an explicit list of unverified assumptions and may request from the PO (optional, non-blocking): screenshots/recordings of the reference for header, timer, navigator, flagging, review screen, audio controls, highlight/notes, submission flow, tablet layout, and error/timeout states.
- If the reference later contradicts an assumption, the UI spec is updated and this ADR remains valid (it records the approach, not the reference's details).
- Reusable at the contract level only for future mobile (React Native is not approved); web components are not assumed reusable.
