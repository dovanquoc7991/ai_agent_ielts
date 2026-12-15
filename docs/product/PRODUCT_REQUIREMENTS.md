# Product Requirements

Status: DRAFT

## 1. Product Scope

The platform provides IELTS preparation, exam simulation, AI-assisted learning, vocabulary retention, gamification, courses and learning analytics.

### Scope Change Note

The approved Phase 1 scope (2026-11-28) defined the product as an e-commerce platform that sells IELTS mock-test access. It stated "not a teaching product", excluded courses and video teaching, and placed the exam interface in Phase 2. The learning-platform scope in this document is the **proposed Phase 2+ direction** (DRAFT). If approved, it supersedes the Phase 1 exclusion of courses and video teaching. The implemented commerce system remains the foundation, and new features check access through its entitlement model (ADR-005).

### Implemented Baseline (Phase 1, built in Sprints 1–5)

Source: the former `docs/REQUIREMENTS.md` (approved), verified against code on 2026-11-29. Sprint 6 QA sign-off is still pending.

- **Design system:** Light, Dark and System themes; tokens; shared UI components; responsive from 320px; motion that respects reduced-motion preferences.
- **Public site:** home, Basic/Plus/Premium pricing page (monthly/yearly prices, browser-locale VND/USD display, comparison table and FAQ), legacy package detail, About, Contact, SEO Tier 1. Local Terms, Privacy and Refund pages are not shipped. Paid plan actions are disabled until recurring billing is integrated.
- **Social sign-in:** sign in or sign up with Google or Facebook (ADR-012). A provider-confirmed email links to an existing account (never an admin account); a Facebook account without an email is refused. Users can connect or disconnect providers from their profile.
- **Contact:** the Contact page and the overview "Get advice today" panel send messages (name, email, optional phone, message) protected by a honeypot, rate limit and Cloudflare Turnstile (ADR-011). Public pages show a floating Zalo chat button linked to the site phone.
- **Authentication:** register, login, logout, email verification, password reset, session management, roles `CUSTOMER` and `ADMIN`.
- **Customer dashboard:** labelled "Dashboard" in both English and Vietnamese; overview, My Packages (entitlements), orders, payments, profile.
- **Checkout ("Buy now"):** one package per order. "Buy now" on a package opens checkout for that package (guests sign in first and return to it); there is no cart page, mini cart or guest cart in the web app. Coupons, quantity (for packages that allow more than one), server-side pricing, idempotent checkout and price snapshots are kept. Internally checkout still uses the server cart API: opening checkout for a package empties the cart and adds that package.
- **Payments:** `manual` (bank transfer) and `test` providers, signed webhooks, idempotent confirmation (ADR-006).
- **Entitlements:** test credits and time-limited access, plus the `access-feature` gate for future modules (ADR-005).
- **Admin:** overview, packages, users, orders (cancel, refund), payments, coupons, website settings, FAQ, contact messages, audit log.

Details: `docs/api/API_CONTRACT.md`, `docs/database/SCHEMA.md`, `docs/architecture/SYSTEM_ARCHITECTURE.md`.

### Home Page by Authentication State (user decision, 2026-11-29)

- **Guests:** `/` shows the **overview page**, together with the introductory pages (packages, about, contact, legal). The overview page is temporary and will be redesigned when the full feature set exists.
- **Signed-in users:** `/` sends customers to their dashboard (`/dashboard`) and admins to the admin dashboard (`/admin`). The introductory pages remain reachable.
- **Theme toggle:** public pages: the footer or the bottom of the auth layout. Signed-in area: the mini footer, in the right rail on desktops and tablets, or at the bottom of the content column on phones.
- **Signed-in layout on tablets (user decision 2026-12-15):** tablets show the same three columns as desktops; the drawer and compact top bar are for phones only. Sizes are in `docs/design-system/README.md`.
- **Language switcher:** English / Tiếng Việt, in the public header; in the signed-in area next to the theme toggle.

The functional requirements below are **proposed for Phase 2+** unless the baseline above already covers them.

## 2. Functional Requirements

### Examination
- Practice IELTS Listening, Reading, Writing and Speaking.
- Provide individual skill practice.
- Provide complete timed mock examinations.
- Save answers and session progress where supported.
- Display results and explanations.
- Support review of completed attempts.

### AI Learning
- Evaluate learner submissions.
- Provide actionable feedback.
- Explain strengths and weaknesses.
- Support transcript-based learning.
- Maintain a record of AI assessment results.

### Vocabulary
- Collect vocabulary from learning materials.
- Create and organize personal vocabulary lists.
- Review vocabulary using flashcards.
- Track vocabulary learning progress.

### Gamification
- Provide game-based practice activities.
- Track activity completion and performance.
- Define rewards and progression only after product approval.

### Courses
- Provide video-based learning.
- Organize courses into modules and lessons.
- Track lesson completion and progress.

### Analytics
- Show learning history.
- Analyze skill-level performance.
- Identify strengths and weaknesses.
- Provide progress trends and recommendations.

### User Management
- Registration and authentication.
- Profile management.
- Learning preferences.
- Language and theme preferences.
- Account and subscription management.

### Monetization
- Free and paid plans.
- Subscription management.
- Payment checkout.
- Usage limits and feature entitlements.
- Transaction history.

## 3. Global Requirements

- Support English and Vietnamese UI.
- Support Light and Dark themes.
- Responsive web design.
- Prepare architecture for a future mobile implementation (React Native planned; not yet an approved decision).
- Protect user learning data.
- Maintain consistent API contracts.

## 4. Requirement Governance

Every requirement must have an identifiable source and status.

Unconfirmed requirements must remain OPEN QUESTION or PROPOSED.

## 5. Approval

Status: DRAFT
