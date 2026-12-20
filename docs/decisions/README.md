# Architecture Decision Records

Record significant technical and architectural decisions.

## ADR Structure

1. Title and Status.
2. Context.
3. Decision.
4. Alternatives Considered.
5. Consequences.

## Naming

ADR-NNN-short-description.md

Examples:
- ADR-001-technology-stack.md
- ADR-002-frontend-architecture.md
- ADR-003-database-strategy.md

Do not silently overwrite accepted decisions. Supersede them with new ADRs.

## Index

| ADR | Title | Status |
|---|---|---|
| ADR-001 | Technology stack | Accepted (migrated) |
| ADR-002 | Authentication: Sanctum SPA cookie mode | Accepted (migrated) |
| ADR-003 | API versioning and response envelope | Accepted (migrated) |
| ADR-004 | Money, currency and tax | Accepted (migrated) |
| ADR-005 | Packages and entitlements access model | Accepted (migrated) |
| ADR-006 | Payment providers (manual and test) | Accepted (migrated) |
| ADR-007 | Database engine: MySQL everywhere | Accepted (user decision 2026-11-29) |
| ADR-008 | Styling with plain CSS and design tokens | Accepted (migrated) |
| ADR-009 | Dependency policy | Accepted (migrated) |
| ADR-010 | In-house localization module (en/vi) | Accepted (user decision 2026-11-29) |
| ADR-011 | Cloudflare Turnstile robot check on the contact form | Accepted (user decision 2026-11-30) |
| ADR-012 | Sign in and sign up with Google and Facebook (Laravel Socialite) | Accepted (user decision 2026-11-30) |
| ADR-013 | Recharts and Fluent Emoji for the Dashboard and sidebar | Accepted (user decision 2026-12-01) |
| ADR-014 | Required onboarding survey and profile data | Accepted (user decision 2026-12-01) |
| ADR-015 | Central question bank shared by all exam modes | Accepted (PO approval, 2026-12-02) |
| ADR-016 | Integrated browser Speaking recording | Accepted (PO approval, 2026-12-02) |
| ADR-017 | Exam player reference and shared player architecture | Accepted (PO approval, 2026-12-02) |
| ADR-018 | Subscription plans and monthly exam quotas | DRAFT / Proposed (user decisions 2026-12-06) |
| ADR-019 | Schedule, scheduled exams and derived notifications | DRAFT / Proposed (user decisions 2026-12-07) |
| ADR-020 | Daily vocabulary hearts | DRAFT / Proposed (user decisions 2026-12-11, 2026-12-13) |
| ADR-021 | XP leaderboard | Accepted (user decision 2026-12-14) |
| ADR-022 | mammoth for Word import of exam parts | Accepted (user decision 2026-12-19) |
| ADR-023 | Sellable exam bundles alongside subscriptions (amends ADR-018) | Accepted (PO decision 2026-12-20) |

"Accepted (migrated)" records decisions the user approved on 2026-11-28 (former `docs/DECISIONS.md` / `docs/DECISIONS_RECORD.md`, recoverable from git history at commit `53f32c0`).

## Other Accepted Phase 1 Decisions (not separate ADRs)

| # | Decision | Note |
|---|---|---|
| 1 | Neutral working brand name from website settings; no invented testimonials or statistics | Final brand is an open input |
| 4 | English-only UI with an i18n-ready structure | Superseded by ADR-010 (English + Vietnamese, in-house module) on 2026-11-29 |
| 16 | SEO Tier 1 only (meta, sitemap, JSON-LD); no prerender/SSR unless requested | |
| 18 | Local legal pages were removed; required registration and checkout consent remains | Business review and publication of applicable disclosures is still required |
| 19 | Contact info and social links come from settings; empty if unset | |

Unconfirmed Phase 1 assumptions (A3, A4, A7, A10, B1–B15) and pre-launch business inputs are listed in the Open Questions sections of `docs/product/BILLING_AND_SUBSCRIPTIONS.md`, `docs/features/user-management.md` and `docs/product/CONSTRAINTS.md`.
