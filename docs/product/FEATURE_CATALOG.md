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
| F12 | Localization | Platform | TBD | Partial: en/vi switcher and shared shell translated (ADR-010); other pages pending |
| F13 | Theme Management | Platform | TBD | Implemented (Light/Dark/System, stored per browser) |
| F14 | Payment | Monetization | TBD | Implemented with `manual`/`test` providers; no real gateway |
| F15 | Subscription | Monetization | TBD | Pricing UI for Basic/Plus/Premium is implemented; recurring billing and subscription state are not (legacy time-limited packages remain; ADR-005) |
| F16 | Notifications | Platform | TBD | Partial (auth and contact emails only) |
| F17 | Package Catalog | Monetization | TBD | Legacy API/detail and admin catalog remain; the public `/packages` page now presents plan pricing instead of the package catalog |
| F18 | Cart and Checkout | Monetization | TBD | Implemented. Web UX changed to single-package "Buy now" (no cart page, mini cart or guest cart); idempotent checkout; server cart API kept internally |
| F19 | Coupons | Monetization | TBD | Implemented |
| F20 | Entitlements | Monetization | TBD | Implemented (credits, validity, usage ledger, expiry) |
| F21 | Customer Dashboard | User Management | TBD | Implemented (overview, packages, orders, payments) |
| F22 | Admin Back Office | Administration | TBD | Implemented (packages, users, orders, payments, coupons, settings, FAQ, messages, audit) |
| F23 | Public Website and SEO | Platform | TBD | Implemented (overview page, about, contact, sitemap, JSON-LD; local legal pages are not shipped). The overview page at `/` is **temporary**: it will be redesigned once the Phase 2+ learning features ship |
| F24 | Contact and FAQ | Platform | TBD | Implemented |

F17–F24 were added to record existing functionality that the new documentation did not list.

## Guidelines

- Each feature belongs to one primary domain.
- Cross-domain dependencies must be documented.
- Feature priority must be confirmed by the Product Owner.
- New features must be added here before implementation.
- Keep the Implementation column consistent with the repository.

Note (2026-11-29): the overview page hero slider promotes AI feedback (F03), flashcards (vocabulary, F05) and game practice (gamification) as "Coming soon". These slides must keep the badge and must not link to pages that do not exist until the features ship (`frontend/src/features/home/heroSlides.ts`).

Note (2026-12-01): the public header's "Pricing" tab (`/packages`) shows Basic/Plus/Premium with monthly/yearly prices, browser-locale VND/USD display, a comparison table and FAQ. Plan features are placeholders; paid actions are disabled until a recurring payment provider is integrated.

Note (2026-11-30): the overview page panel "Learn smarter with flashcards and games" promotes flashcards, four mini games (Word Match, Spell It, Sentence Builder, Speed Quiz) and a weekly XP leaderboard as "Coming soon". None of them is built; the panel links only to registration and the package catalog.

Note (2026-11-30): the overview page panel "Get instant feedback on your Writing and Speaking" promotes F03 AI feedback as "Coming soon", with a note that scores are AI estimates, not official IELTS results. It links only to registration and the package catalog.

Note (2026-11-30): the overview page ends with a "Get advice today" contact panel (name, email, optional phone, message, Cloudflare Turnstile; ADR-011) that posts to the existing contact endpoint; contact messages now store an optional phone. Every public page shows a floating Zalo chat button when a site phone is set.

Note (2026-12-01): visitors can sign in and sign up with Google and Facebook (ADR-012). Linked providers are managed under Profile → Connected accounts. The buttons appear only for providers whose OAuth credentials are configured.

Note (2026-12-01): the email/password sign-in form has an unticked "Remember me" box. When ticked, the user stays signed in for 30 days instead of until the session expires (120 minutes of inactivity by default). Signing out, changing or resetting the password, or revoking sessions ends "Remember me" on all devices. Social sign-in does not offer it.

Note (2026-12-01): the customer Dashboard home shows learning blocks (goal, skills, band progress, plan, vocabulary, results, AI feedback, courses) with static sample data labelled "Sample data" / "Coming soon"; only the package card uses real data. F07 analytics and the related Phase 2 features are still not built.
