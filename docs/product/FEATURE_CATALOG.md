# Feature Catalog

Status: DRAFT

Implementation status was verified against the repository on 2026-11-29. "Implemented" means it was built in Phase 1 and covered by automated tests; the Sprint 6 QA sign-off is still pending.

| ID | Feature | Domain | Priority | Implementation |
|---|---|---|---|---|
| F01 | Full Practice Test | Assessment | TBD | Not started (access check exists: `access-feature` gate) |
| F02 | Full Mock Exam | Assessment | TBD | Not started |
| F03 | AI Feedback | AI Learning | TBD | Not started |
| F04 | Transcript | AI Learning | TBD | Not started |
| F05 | Vocabulary Builder | Vocabulary | TBD | Not started |
| F06 | Flashcards | Vocabulary | TBD | Not started |
| F07 | User Analysis | Analytics | TBD | Not started (account overview shows purchases only) |
| F08 | Game Practices | Gamification | TBD | Not started |
| F09 | Video Courses | Courses | TBD | Not started (excluded by the Phase 1 scope; see PRODUCT_REQUIREMENTS §1) |
| F10 | Authentication | User Management | TBD | Implemented |
| F11 | User Profile | User Management | TBD | Partial (name, phone, password, sessions; no learning goals) |
| F12 | Localization | Platform | TBD | Not started (English only, decision #4) |
| F13 | Theme Management | Platform | TBD | Implemented (Light/Dark/System, stored per browser) |
| F14 | Payment | Monetization | TBD | Implemented with `manual`/`test` providers; no real gateway |
| F15 | Subscription | Monetization | TBD | Partial: time-limited packages, no recurring billing (ADR-005) |
| F16 | Notifications | Platform | TBD | Partial (auth and contact emails only) |
| F17 | Package Catalog | Monetization | TBD | Implemented (list, filter, sort, search, detail) |
| F18 | Cart and Checkout | Monetization | TBD | Implemented (guest cart merge, idempotent checkout) |
| F19 | Coupons | Monetization | TBD | Implemented |
| F20 | Entitlements | Monetization | TBD | Implemented (credits, validity, usage ledger, expiry) |
| F21 | Customer Dashboard | User Management | TBD | Implemented (overview, packages, orders, payments) |
| F22 | Admin Back Office | Administration | TBD | Implemented (packages, users, orders, payments, coupons, settings, FAQ, messages, audit) |
| F23 | Public Website and SEO | Platform | TBD | Implemented (home, about, contact, legal drafts, sitemap, JSON-LD) |
| F24 | Contact and FAQ | Platform | TBD | Implemented |

F17–F24 were added to record existing functionality that the new documentation did not list.

## Guidelines

- Each feature belongs to one primary domain.
- Cross-domain dependencies must be documented.
- Feature priority must be confirmed by the Product Owner.
- New features must be added here before implementation.
- Keep the Implementation column consistent with the repository.
