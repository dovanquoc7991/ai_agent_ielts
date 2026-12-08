# ADR-019: Schedule, Scheduled Exams and Derived Notifications

Status: DRAFT / Proposed. The product rules below were decided by the user in chat on 2026-12-07 ("user decision"). The technical choices marked "proposed" were made by the Main Session. Formal approval of this record is pending.

## Context
`/dashboard/schedule` ran on sample data, the right rail had a fake Notifications card with local-only read state, and the bell had no count. The backend had no exam release dates, no events, no courses and no notifications. The user wants admins to schedule tests, courses and events; every learner's calendar to fill automatically; and learners to be notified 30 minutes before, 15 minutes before, at the start or release, and at the end.

## Decision

### Product rules (user decision)
- **Admin schedules three kinds of items:**
  - **Tests (exams):** a start (release) and an end time on an exam set.
  - **Courses:** a course with sessions; a learner enrolls and the sessions appear in that learner's calendar.
  - **Events (system events):** shown to every learner.
- **Courses are a mechanism for now:** a minimal Course (title, description, sessions) with an enroll and leave flow for the learner and admin management. Real course content (lessons, videos, progress) comes later.
- **A newly scheduled test appears as an event** for every learner's calendar and notifications.
- **Exam schedule gates access:** before the release time the exam shows "Opens soon" and cannot be started; after the end time it is closed. An attempt already in progress can still be continued. Exams without a schedule behave as before.
- **Four notifications per item:** 30 minutes before, 15 minutes before, at the start or release, and at the end.
- **Two delivery forms:**
  - the bell icon with an unread indicator and a panel;
  - a popup at the bottom-right of the screen. While the website is open in any tab, including a background tab or another window, it also raises a browser desktop notification once the user allowed it.
- **Personal study sessions** are stored on the server per account (they replace the earlier browser storage; no sample data). They are separate from the server schedule (`/me/schedule`). They notify their owner like other items (user decision 2026-12-08, replaces "no notifications").
- **No overlapping personal sessions** (user decision 2026-12-08): a personal session may not overlap another of the same user or a session of a published course the user is enrolled in. Exams and events do not block. Touching times are allowed.

### Technical choices (proposed)
- **Derived notifications, no fan-out:**
  - Notifications are not stored per user.
  - A schedule item has four trigger times. For each request the server computes the triggers that already fired within the last 7 days for the items the user can see: events and scheduled published exams for everyone, course sessions only for enrolled users, study sessions only for their owner, and nothing from before the user registered.
  - The key is `{type}:{id}:{trigger}`.
  - Unread means fired after `users.notifications_read_before` and not present in `notification_reads`.
  - No queue, cron or scheduler process is needed.
- **Polling:** the client polls every 60 seconds, including in background tabs (browsers may throttle background timers). The feed also returns `next_trigger_at` (earliest trigger of the next 24 hours) so the client can refetch at that moment. No Web Push, service worker or new dependency (ADR-009); delivery stops when the browser or tab is closed.
- **Times** are stored as UTC instants; the browser shows them in the user's time zone.
- **Gating** is enforced on the server at attempt start (403 `exam_not_open` / `exam_closed`); the frontend only explains it.

## Alternatives Considered
- **Store one notification row per user per trigger (fan-out) with a scheduler job:** more tables and a new always-on process for every environment, and a large write burst for "all users" events. Rejected for now.
- **Real Web Push:** works with the browser closed but needs a service worker, VAPID keys, a push library (ADR-009 approval) and HTTPS. Deferred as a later decision.
- **Exam schedule as information only:** simpler, but the user chose to gate access.

## Consequences
- A clock skew between the client and server can shift when a popup appears; the server returns `server_now` for comparison.
- A popup can be up to about a minute late in a background tab.
- Courses are a placeholder; enrollment and sessions exist, content does not.
- Notifications older than 7 days are not listed.
- Exam gating changes availability for scheduled exams only.

## Implementation notes (backend, DRAFT)
- Key format is `{item id}:{base36 epoch of starts_at}:{TRIGGER}` (a re-scheduled item gets fresh keys) where the item id is `event:{public_id}`, `exam:{public_id}`, `session:{id}` (a course session) or `study:{public_id}`, at most 80 characters. Triggers: `BEFORE_30`, `BEFORE_15`, `START`, `END` (END only when `ends_at` is set).
- The schedule check at attempt start runs before the plan quota check; resume and `Idempotency-Key` replay are never refused, `restart` is.
- Details of every endpoint and payload: `docs/api/API_CONTRACT.md`, section "Schedule, notifications and courses".
- A `BEFORE_30` / `BEFORE_15` notice is listed only if its time is on or after the moment the item became known to the user (`schedule_changed_at`, else `created_at`; course session: the later of that and the user's enrollment time), so late creation, re-scheduling or enrollment never produces a false notice. `schedule_changed_at` changes only with the start or end, so text edits keep due notices. It is also set to now when an item becomes visible late, so `BEFORE` notices that passed while it was hidden are not listed: a cancelled event is re-activated, a course becomes PUBLISHED (all its sessions), or a scheduled exam set becomes visible to students (first publish, or restore from archive). A new version of an already visible exam set does not change it. `START` and `END` are unaffected.
- All-day events notify only at `START`; their dates are anchored to the admin's local midnight, sent as UTC instants.
- An exam end time requires a start time (legacy end-only rows are still read tolerantly). A learner may leave a course in any status; enrolling requires PUBLISHED.
- Every datetime input must carry an explicit offset (`Z` or `+hh:mm`), validated by `App\Rules\IsoDateTime`.
- Personal study sessions: table `study_sessions`, endpoints `/me/study-sessions` (list by range, create, patch, delete), owner-scoped (another user's id is 404), at most 1000 per user, writes throttled by `study-session-write` (60/min). Not part of `/me/schedule`; included in `/me/notifications`.
- Overlap check: `StudySessionService`, inside a transaction holding the owner's row lock (create and update); 422 `schedule_conflict`. Enrolling in a course and admin course edits are not checked, and existing overlaps stay.
