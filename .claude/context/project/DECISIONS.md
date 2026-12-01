# Project Decisions Context

## Purpose

This file summarizes important established project decisions and
points to their authoritative records.

Formal Architecture Decision Records and approved decisions belong in:

- `docs/decisions/`
- `docs/architecture/`
- Relevant approved product documents under `docs/product/`

Do not use this file as a substitute for formal decision records.

## Established Project Decisions

### DEC-001: Technology Stack

- Frontend: React. Backend: Laravel. Formal record: `docs/decisions/ADR-001-technology-stack.md`.
- Database: MySQL 8.4 in all environments (ADR-007, user decision 2026-11-29; supersedes #15). SQLite removed.
- Future mobile: React Native planned, not approved.
- Status: Confirmed (except the database and mobile items noted above).

### DEC-002: Delivery Priority

- Develop the Web application first.
- Mobile is a future development target.
- Do not impose a mobile-first development strategy.
- Status: Confirmed.

### DEC-003: Application Localization

- Support English and Vietnamese application UI.
- Application UI language is separate from IELTS learning-content language.
- Status: Confirmed. Implemented with an in-house module (ADR-010, user decision 2026-11-29), which supersedes decision #4. The first step covers the shared shell; other pages are migrated incrementally.

### DEC-004: Application Themes

- Support Light mode.
- Support Dark mode.
- Support System preference.
- Status: Confirmed.

### DEC-005: Agent Coordination

- Main Session handles task coordination and delegation.
- Specialized agents focus on their assigned responsibilities.
- No separate Orchestrator Agent is used.
- Status: Confirmed.

### DEC-006: Product Documentation Approval

- AI-generated requirements and proposals remain DRAFT.
- AI agents must not approve their own documentation.
- Authorized human approval is required before implementation
  of requirements or architecture that need approval.
- Status: Confirmed.

### DEC-007: Feature Documentation Organization

- Group related features by product domain.
- Avoid creating a separate folder for every small feature.
- Prefer updating existing grouped feature documents.
- Status: Confirmed.

### DEC-008: Phase 1 Accepted Decisions (migrated)

The user approved 22 Phase 1 decisions (#0–#21) on 2026-11-28. They are recorded as ADRs:

| Topic | Record |
|---|---|
| Auth: Sanctum SPA cookie, verification before checkout, account required | ADR-002 |
| `/api/v1`, error envelope, idempotency | ADR-003 |
| Single currency, integer minor units, tax-inclusive, no invoices | ADR-004 |
| Packages, entitlements, stacking, refunds, coupons | ADR-005 |
| Manual and test payment providers only | ADR-006 |
| Plain CSS with tokens | ADR-008 |
| Approved dependencies; Laravel Boost not approved | ADR-009 |
| Brand, SEO Tier 1, legal drafts, contact info from settings | `docs/decisions/README.md` |

- Status: Confirmed.

### DEC-009: Web checkout is single-package "Buy now" (2026-11-29)

- The user removed the cart from the web UX: no cart page, mini cart, guest cart or cart links. "Buy now" opens checkout for one package; guests sign in first.
- The backend cart API is unchanged and still used internally (checkout empties the cart, then adds the package). `POST /cart/merge` is no longer called by the web client.
- Recorded in `docs/product/PRODUCT_REQUIREMENTS.md` and `FEATURE_CATALOG.md` (F18).
- Status: Confirmed.

### DEC-010: Cloudflare Turnstile on the contact form (2026-11-30)

- The user chose Cloudflare Turnstile as the robot check for contact messages; verified server-side, required when the secret is configured, fails closed. Recorded in ADR-011.
- Status: Confirmed.

### DEC-011: Google and Facebook sign-in (2026-11-30)

- The user approved Laravel Socialite and social sign-in: provider-confirmed emails auto-link to existing accounts (never admin accounts); Facebook accounts without an email are refused. Recorded in ADR-012.
- Status: Confirmed.

### DEC-012: Recharts and Fluent Emoji (2026-12-01)

- The user approved Recharts for Dashboard charts and vendored Fluent Emoji (Flat, MIT) for Dashboard icons, with full licence notices; sidebar tabs keep lucide line icons (reverted 2026-12-01). Recorded in ADR-013.
- Status: Confirmed.

### DEC-013: Auth dialogs and required onboarding (2026-12-01)

- Sign in, sign up and forgot password open as a dialog over the current page (`?auth=`); reset password and verify email stay pages. New customer accounts must complete an onboarding survey (name, date of birth, optional gender, emoji avatar, target band, optional exam date, reason, current level) before using the app; gated server-side. Recorded in ADR-014.
- Status: Confirmed.

## Decisions Not Yet Confirmed

The following must remain open until formally decided:

- Future mobile framework (React Native planned).
- Proposed Phase 2+ learning-platform scope, which would supersede the Phase 1 exclusion of courses and video.
- Whether recurring subscriptions replace or extend packages.
- Payment provider.
- Supported payment methods.
- Pricing and subscription tiers.
- Supported currencies and countries.
- Tax handling.
- Free-tier limits.
- Trial policy.
- Refund policy.
- Exact IELTS scoring and evaluation policies.
- AI provider and related operational policies.
- Other product or architecture decisions not yet approved.

This list is indicative. Check official documents for the current
complete set of open questions.

## Decision Rules

- Never turn an assumption into a confirmed decision.
- Never silently override an approved decision.
- When a decision changes, update its authoritative document first.
- Keep this summary synchronized with important confirmed decisions.
- Do not create duplicate decision records.

## Authoritative References

- `docs/decisions/`
- `docs/architecture/`
- `docs/product/`
- `docs/product/CONSTRAINTS.md`
