# ADR-014: Required Onboarding Survey and Profile Data

Status: Accepted (user decision, 2026-12-01). Open question on minors below.

## Context
Sign in and sign up move into a dialog. A new account fills in a short survey before entering the app. It collects the name the user wants to be called, date of birth, gender, an avatar and learning goals (target band, planned exam date, reason for IELTS, current level). Date of birth and gender are personal data (CONSTRAINTS.md privacy requirements; Vietnam Decree 13/2023).

## Decision
- **Required for new customer accounts** (email and Google/Facebook sign-ups) before the dashboard. Accounts created before 2026-12-01 were backfilled as completed; admins are never gated.
- **Survey sequence:** five pages: preferred name; avatar, date of birth and optional gender; study purpose; current level; target band and optional exam date.
- **Fields:** required: preferred name, date of birth (age 10–100), one of ten bundled portrait avatars or a private uploaded image, reason, current level, target band (4.0–9.0, 0.5 steps). Optional: gender (including "Prefer not to say"), planned exam date.
- **Storage:** profile values remain nullable columns on `users` plus `onboarding_completed_at`. Preset avatar IDs and the private image path are nullable columns; uploaded images are sanitized and stored on Laravel's private local disk under an owner-specific path. Only an authenticated owner can retrieve their image. Existing emoji avatar values remain supported for compatibility but are no longer offered as new choices.
- **API:** `POST /api/v1/me/onboarding` saves the survey; `PATCH /me` edits the same fields later. A server-side `onboarded` middleware returns 403 `onboarding_required` on `account/*`, `cart` and `checkout` for customers who have not finished. The SPA shows the survey in a non-dismissible dialog whenever `onboarding_completed` is false.
- **Purpose limitation:** date of birth, gender and learning goals are used only to personalise learning (recommendations, goal tracking) and age-appropriate content. Admins see the avatar, the learning goals (target band, exam date, reason, level) and completion, never date of birth or gender. None of these fields is sent to third parties or written to logs or audit rows (the `user.onboarded` audit row stores only whether it was the first submission). Profile edits through `PATCH /me` are not audited.
- **Account takeover:** when a Google sign-in claims an unverified local account (ADR-012), the profile fields, avatar image and completion are cleared so the real owner completes onboarding; the old private image is deleted.
- **Retention:** kept while the account exists; the planned account anonymisation routine (SCHEMA.md) must clear these columns (not implemented yet).

## Alternatives Considered
- **Optional survey with a Skip button.** Lower friction, but the product owner wants the data before first use.
- **Separate `learner_profiles` table.** Cleaner separation, but one-to-one data with no independent lifecycle; columns on `users` are simpler.

## Consequences
- The privacy policy draft must list these fields and their purpose before release.
- **Open question (product/legal):** learners under 16 may need guardian consent under Decree 13/2023. The minimum age is set to 10 for now; confirm the minimum age and any consent step before launch (KNOWN_ISSUES).
- Existing tests and factories default to onboarded accounts; tests that need the gate use a `notOnboarded()` factory state.
