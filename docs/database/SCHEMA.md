# Database Schema (as-built with historical design reference)

Status: DRAFT (current migrations are authoritative)
Source: `backend/database/migrations/`. Sections describing packages, carts, orders, one-time payments, coupons, and purchase entitlements below are the original design reference, not the current schema.
Owner: database-engineer. Keep consistent with migrations.

## As-built deltas (code is authoritative)

- Engine: MySQL 8.4 in every environment (`docs/decisions/ADR-007-database-engine.md`); SQLite was removed on 2026-11-29. Mentions of SQLite in the original design below are historical. Enums stay string-stored (no DB ENUM types).
- The forward-only `2026_12_10_160000_remove_legacy_purchase_tables` migration removes the one-time commerce tables and the old entitlement references from `exam_attempts`. It is destructive to those legacy records and must be applied explicitly.
- `2026_12_14_100000_create_subscription_plans_and_subscriptions_tables` creates `subscription_plans` and `subscriptions`; `2026_12_16_100000_create_payment_transaction_tables` adds provider-neutral payment and refund-request records. Checkout remains unavailable until a provider is configured.
- The next migration sequence, `2026_12_17_100000_create_daily_heart_usages_table`, adds the vocabulary daily-heart usage table (section 18.5).
- Sprint 7 (Phase 2) added 11 content-side tables in `2026_12_02_110000` (question bank) and `2026_12_02_120000` (exam management); see section 11. Both are forward-only. No Phase 1 table was altered.
- Sprint 8 (Phase 2) added the attempt-engine tables `exam_attempts`, `attempt_answers`, `scoring_records` (`2026_12_03_100000`) and `attempt_media_plays` (`2026_12_03_110000`); see section 12. Forward-only. No Phase 1 or Sprint 7 table was altered.
- Project migrations up to `2026_11_28_120000` are forward-only (`down()` is empty). `2026_11_30_100000` has a reversible `down()` that drops `contact_messages.phone` (discarding stored phones). Never edit an applied migration; add a new one.
- Admin seeding uses `ADMIN_*` env vars through the seeder; there is no `app:create-admin` command and no `SEED_ADMIN_*` variables.
- The legacy `faq` row in `website_settings` is superseded by the `faqs` table (deprecated, still seeded).

---


Historical proposal only: its former commerce tables have been retired as noted above. Do not use this design section to infer the current database schema.

Baseline observed: Laravel ^13.17, PHP ^8.3, SQLite dev, no Sanctum/Pest yet in composer.json, only the health route.

## 1. Conventions
- Primary keys: `id` bigint unsigned (internal FKs). Public-facing identifiers (orders, payments, invoices) get a separate `public_id` ULID or human code (`ORD-2027-000123`) so sequential ids are never exposed (prevents enumeration).
- Money: integer minor units (`*_amount` bigint, e.g. cents/VND has no minor unit but integer still fine) plus `currency` char(3). No floats/decimals in PHP math. ASSUMPTION: single currency per deployment (default configurable), column kept for the future.
- Enums: stored as `string` (varchar 32) with PHP backed enums + validation. Avoid DB ENUM types (SQLite lacks them, altering is painful on MySQL).
- Timestamps in UTC. `created_at/updated_at` on all tables. JSON columns use `json` (SQLite stores as text; fine).
- FKs: `restrictOnDelete` for financial history (orders, payments, items, entitlements); `cascadeOnDelete` only for pure child rows (package_features); `nullOnDelete` for optional links (audit actor).
- SQLite needs `PRAGMA foreign_keys=ON` (Laravel enables via `foreign_key_constraints` config; keep true).

## 2. ER diagram

```mermaid
erDiagram
    users ||--o{ orders : places
    users ||--o{ user_entitlements : holds
    users ||--o{ payments : pays
    users ||--o{ coupon_redemptions : uses
    users ||--o{ audit_logs : "acts (actor)"
    users ||--o{ contact_messages : "optional author"
    users ||--o{ social_accounts : "signs in via"
    packages ||--o{ package_features : lists
    packages ||--o{ order_items : "referenced by (snapshot)"
    packages ||--o{ package_entitlement_rules : defines
    orders ||--|{ order_items : contains
    orders ||--o{ payments : "paid via"
    orders ||--o{ coupon_redemptions : applies
    coupon_codes ||--o{ coupon_redemptions : redeemed
    order_items ||--o{ user_entitlements : "grants (source)"
    user_entitlements ||--o{ entitlement_usages : consumed
    user_entitlements ||--o{ entitlement_features : unlocks
    payments ||--o{ payment_events : "callbacks log"
    carts ||--o{ cart_items : has
    users ||--o| carts : owns
    packages ||--o{ cart_items : in
```

## 3. Tables

### users (additive migration on existing table)
Existing: id, name, email (unique), email_verified_at, password, remember_token, timestamps.
Add: `role` string(16) default `CUSTOMER` (CUSTOMER|ADMIN), `status` string(16) default `ACTIVE` (ACTIVE|SUSPENDED), `phone` string(32) null, `locale` string(8) null, `last_login_at` timestamp null, `deleted_at` (soft delete). Index: `(role)`, `(status)`.
Also `terms_version` string(20) null and `terms_accepted_at` timestamp null (2026_12_26_100000): the terms and privacy policy version the learner accepted.
Decision: a single `role` column rather than a roles/permissions table, since the spec has exactly two roles. If more roles appear, a `roles` table + pivot can replace it additively (keep access through `User::isAdmin()` only).
Also uses Sanctum `personal_access_tokens` only if token mode is chosen (see architecture; SPA cookie mode does not need it).

Onboarding profile columns were added by `2026_12_01_100000_add_onboarding_profile_columns_to_users_table` (after `last_login_at`) and `2026_12_02_100000_add_avatar_image_columns_to_users_table` (avatar columns after `avatar_emoji`). All are nullable, with no indexes since no query filters or sorts on them; reads are by the authenticated user's own row.

| column | type | notes |
|---|---|---|
| date_of_birth | date null | personal data |
| gender | string(24) null | `App\Enums\Gender`: `male`, `female`, `other`, `prefer_not_to_say`. Personal data |
| avatar_emoji | string(32) null | legacy emoji avatar (utf8mb4); retained for existing accounts |
| avatar_id | string(32) null | selected bundled portrait ID (`portrait-01` through `portrait-10`) |
| avatar_image_path | string(255) null | owner-specific path on Laravel's private local disk; never returned in API resources |
| target_band | decimal(2,1) null | target IELTS band, e.g. `6.5`; range/step validated in the app |
| exam_date | date null | planned exam date |
| study_purpose | string(24) null | `App\Enums\StudyPurpose`: `study_abroad`, `immigration`, `work`, `school`, `other` |
| current_level | string(24) null | `App\Enums\CurrentLevel`: `beginner`, `band_4_5`, `band_5_6`, `band_7_plus` |
| onboarding_completed_at | timestamp null | null = onboarding not completed (`User::isOnboarded()`) |

Enum values are lowercase strings validated in the app (no DB ENUM). The columns are not mass assignable; they are written with `forceFill()` from validated input.
Backfill: the migration sets `onboarding_completed_at = COALESCE(created_at, CURRENT_TIMESTAMP)` for every existing row (soft-deleted included), so accounts that existed before onboarding shipped are never gated. Their other profile fields stay null.
Personal data: `date_of_birth` and `gender` are personal data. Return them only to the account owner (and admins where required), do not log them, and do not send them to external AI services. Uploaded avatars are sanitized, kept on the private local disk, and served only through the authenticated `/api/v1/me/avatar` endpoint for the owner.

### social_accounts (added by `2026_11_30_110000`)
OAuth sign-in identities (Google/Facebook) linked to a user. id, `user_id` FK users cascadeOnDelete (pure child row), `provider` string(20) (`google`|`facebook`, lowercase), `provider_user_id` string(191) (the provider's stable subject id), `email` string(254) null (the email the provider reported when the account was linked; informational, `users.email` stays authoritative), timestamps.
Constraints: unique(provider, provider_user_id) (one local owner per provider identity; sign-in lookup), unique(user_id, provider) (at most one account per provider per user; its leftmost `user_id` also serves the FK and "list my linked providers", so there is no separate user_id index). `users` is unchanged: social-only users get a random unusable password hash. Soft-deleting a user keeps its rows; the FK cascade only fires on a hard delete.

| column | type | notes |
|---|---|---|
| id | bigint pk | |
| slug | string(160) unique | public URLs and SEO |
| name | string(160) | |
| short_description | string(300) | |
| description | text null | detailed |
| type | string(24) | TEST_QUANTITY, MONTHLY, YEARLY, HYBRID (extensible, see rules) |
| price_amount | bigint | current price, minor units |
| original_price_amount | bigint null | for strike-through; discount % is DERIVED (`round(1 - price/original)`), not stored, to avoid drift. Admin form may accept % and compute price |
| currency | char(3) | |
| tests_total | unsigned int null | null when unlimited_tests or not test-based |
| unlimited_tests | bool default false | |
| validity_value | unsigned smallint null | |
| validity_unit | string(8) null | DAY, MONTH, YEAR; null = no expiry (pure quantity, per ASSUMPTION A1) |
| usage_restrictions | text null | shown on detail page |
| status | string(16) | DRAFT, ACTIVE, INACTIVE |
| is_featured | bool default false | |
| display_order | int default 0 | |
| max_quantity_per_order | unsigned tinyint default 1 | "update quantity where applicable" (A2) |
| meta_title / meta_description | string null | per-package SEO |
| created_at, updated_at, deleted_at | | soft delete = archive |
Indexes: unique(slug); (status, deleted_at, display_order); (is_featured, status); (type, status); (price_amount). CHECK-style rules enforced in a Form Request/service (not DB CHECK, for SQLite/MySQL parity): at least one of tests_total, unlimited_tests, validity must be set; ACTIVE requires price > 0 (or explicit free flag, open question).
Archive: soft delete hides from public and admin default list but order_items keep working via snapshot + `restrictOnDelete`-free reference (see order_items, FK uses `nullOnDelete`-safe design; soft delete never removes the row anyway).

### package_features
id, package_id FK cascade, `label` string(200), `sort_order` int, `is_highlight` bool. Index (package_id, sort_order). Display-only "included features" bullets.

### package_entitlement_rules  (what a package GRANTS; drives the entitlement model)
id, package_id FK cascade, `kind` string(24) (see section 4: TEST_CREDITS, TIME_ACCESS, FEATURE_ACCESS), `config` json null. Rationale: lets a future package type add rules without altering `packages`. Phase 1 may materialize rules from the flat columns of `packages` (tests_total, validity_*) in a `PackageEntitlementPlanner` service and defer this table; ADOPTION OPTION: ship the table empty in S1 only if needed. Recommended minimal path: use flat columns now, keep `entitlement_features` (below) for feature scope. Decision to confirm at S4 kickoff.

### carts, cart_items
Server-side cart so it survives devices and prices are re-validated on checkout.
- carts: id, user_id FK unique (one open cart per user), `coupon_code_id` FK null, timestamps. Guests: cart kept client-side (localStorage) and merged on login (no guest table; less PII/abuse).
- cart_items: id, cart_id FK cascade, package_id FK, `quantity` unsigned smallint default 1, unique(cart_id, package_id).
Prices are NEVER stored in the cart; computed live.

### orders
| column | type | notes |
|---|---|---|
| id | pk | |
| public_id | string(26) unique | ULID or order number |
| user_id | FK restrict | |
| status | string(24) | PENDING, CONFIRMED (paid and fulfilled), CANCELLED, REFUNDED, PARTIALLY_REFUNDED(optional) |
| payment_status | string(24) | PENDING, PAID, FAILED, CANCELLED, REFUNDED (denormalized rollup of payments, updated in the same transaction) |
| currency | char(3) | |
| subtotal_amount | bigint | sum of item line totals before coupon |
| discount_amount | bigint default 0 | coupon discount |
| total_amount | bigint | payable |
| coupon_code_id | FK null (nullOnDelete) | |
| coupon_code_snapshot | string(64) null | code text at purchase time |
| fulfilled_at | timestamp null | set once when entitlements are activated (activation guard) |
| cancelled_at, cancel_reason | | |
| billing_name/email snapshot | string null | for receipts |
| ip_address | string(45) null | fraud review |
| created_at, updated_at | | |
Order status vs payment status are separate columns with separate enums and separate transition rules (service-enforced state machine). Example: order PENDING + payment FAILED allows retry; order CONFIRMED requires payment PAID.
Indexes: unique(public_id); (user_id, created_at); (status, payment_status); (created_at).

### order_items (price snapshots)
id, order_id FK cascade-from-order? NO: restrict, `package_id` FK nullable restrict (package may be archived, never hard-deleted), `quantity`, SNAPSHOT columns: `package_name`, `package_type`, `unit_price_amount`, `original_unit_price_amount` null, `line_total_amount`, `tests_total` null, `unlimited_tests` bool, `validity_value` null, `validity_unit` null, `features_snapshot` json (labels), `entitlement_plan` json (the exact rules to grant, so later package edits never alter what was bought). Index (order_id), (package_id).
Activation always reads the snapshot, never the live package.

### payments
| column | notes |
|---|---|
| id, public_id (ULID unique) | |
| order_id FK restrict, user_id FK restrict | |
| provider | string(32): `manual`, `test`, later `stripe`, `vnpay`, etc. |
| method | string(32) null: card, bank_transfer, cash... |
| status | PENDING, PAID, FAILED, CANCELLED, REFUNDED |
| amount, currency | amount requested; must equal order total at creation |
| provider_reference | string(128) null: provider transaction/intent id |
| idempotency_key | string(100) null: client-supplied or generated per attempt |
| paid_at, failed_at, refunded_at | |
| failure_reason | string null |
| confirmed_by | FK users null: admin who verified a manual payment |
| is_test | bool default false: flags test/manual-sandbox payments, must be false in production unless admin-verified manual |
| raw_payload | json null (sanitized, no card data) |
Unique constraints: `unique(provider, provider_reference)` (a callback for the same provider transaction maps to one row; NULLs allowed multiple in SQLite/MySQL/PG); `unique(user_id, idempotency_key)` for checkout retries. Indexes (order_id), (status, created_at), (user_id, created_at).

### payment_events (callback/webhook ledger, idempotency)
id, `provider` string(32), `event_id` string(128) (provider's event id), `payment_id` FK null, `type` string(64), `payload` json, `processed_at` timestamp null, `signature_valid` bool, created_at. **unique(provider, event_id)**: inserting a duplicate throws, so a repeated callback is detected and ignored (return 200). Processing happens inside a transaction (section 6).

### user_entitlements (flexible access model; see section 4)
| column | type | notes |
|---|---|---|
| id | pk | |
| user_id | FK restrict | |
| order_item_id | FK restrict null | source; null for admin grants |
| package_id | FK null | convenience, historical |
| source | string(24) | PURCHASE, ADMIN_GRANT, PROMO, MIGRATION |
| kind | string(24) | TEST_CREDITS, TIME_ACCESS, HYBRID (both limits) , extensible |
| status | string(16) | PENDING (not used normally), ACTIVE, EXPIRED, EXHAUSTED, REVOKED, SUSPENDED |
| tests_total | unsigned int null | null with unlimited_tests |
| tests_used | unsigned int default 0 | remaining = total - used (derived, not stored, avoids drift) |
| is_unlimited_tests | bool | |
| starts_at | timestamp null | activation time (A3: starts at payment confirmation) |
| expires_at | timestamp null | null = no time limit |
| revoked_at, revoke_reason | | |
| metadata | json null | future types |
| created_at, updated_at | | |
Unique: `unique(order_item_id, sequence)` where `sequence` smallint default 1 (one row per unit of quantity), the DB-level activation idempotency guard: a second activation attempt for the same order item violates the constraint. Indexes: (user_id, status, expires_at), (expires_at, status) for the expiry job, (order_item_id).
Row-level lock: consumption uses `lockForUpdate()` inside a transaction, and `tests_used` is incremented with a guarded update (`WHERE tests_used < tests_total`).

### entitlement_features (Phase 2 permission scope)
id, `user_entitlement_id` FK cascade, `feature_key` string(48) (e.g. `listening`, `reading`, `writing`, `speaking`, `mock_test`, `practice`, `question_bank`, `analytics`, `*`), unique(user_entitlement_id, feature_key). Index (feature_key). Populated from the package at activation (default `*` = all modules, A4). Package side: `package_features.feature_key` string null links display bullets to keys (additive column, optional).

### entitlement_usages (consumption ledger)
id, user_entitlement_id FK restrict, user_id FK, `feature_key` string(48), `usage_type` string(24) (TEST_CONSUMED, TEST_REFUNDED), `quantity` default 1, `reference_type`/`reference_id` (polymorphic string+bigint, Phase 2 test attempt), `idempotency_key` string(100) null, created_at. unique(user_entitlement_id, idempotency_key): consuming the same attempt twice is a no-op. Gives auditable remaining-tests history and refunds of a consumed test.

### subscriptions (OPTIONAL, defer)
The spec lists `subscriptions` but time-limited access is fully covered by `user_entitlements.expires_at`. Recommendation: do NOT create a separate table in Phase 1. Add later (additive) only for recurring billing: `subscriptions(id, user_id, package_id, entitlement_id, status, auto_renew, current_period_end, canceled_at, provider_subscription_id)`. "Renewal" in Phase 1 = buying again; a new entitlement is stacked or extended per A5.

### coupon_codes
id, `code` string(64) unique (stored uppercase, case-insensitive match), `description`, `discount_type` (PERCENT|FIXED), `discount_value` unsigned int (percent 1-100 or minor units), `max_discount_amount` null, `min_order_amount` null, `starts_at`, `ends_at` null, `usage_limit_total` null, `usage_limit_per_user` null, `times_redeemed` unsigned int default 0 (counter, updated transactionally), `is_active` bool, `applies_to_package_ids` json null (A6), timestamps, soft deletes. Indexes: unique(code); (is_active, starts_at, ends_at).

### coupon_redemptions
id, coupon_code_id FK restrict, user_id FK, order_id FK restrict, `discount_amount`, `redeemed_at`, `status` (APPLIED, RELEASED when the order is cancelled/failed). unique(order_id, coupon_code_id). Index (coupon_code_id, user_id). Usage-limit check runs under `lockForUpdate` on the coupon row at order creation.

### contact_messages
id, user_id null FK nullOnDelete, name, email, `phone` string(32) null (added by `2026_11_30_100000`; optional, stored normalised by the request layer), subject, message text, `status` (NEW, READ, REPLIED, SPAM), `ip_address`, `user_agent` string(255) null, timestamps. Index (status, created_at). Rate limited; honeypot field not stored.

### website_settings
Key/value: id, `group` string(32), `key` string(100) unique, `value` json/text, `is_public` bool (only public keys are exposed by the public settings endpoint), `updated_by` FK null, timestamps. Keys: site_name, logo_path, contact_email, phone, address, social_*, homepage sections (hero text, FAQ as json), seo_title/description/og_image. Cached (`Cache::rememberForever`, bust on update). Logo uploaded to `storage` disk; store path only.

### audit_logs
id, `actor_id` FK users nullOnDelete (null for system), `actor_role` string(16), `action` string(64) (e.g. `package.updated`, `order.refunded`, `payment.manual_confirmed`, `user.suspended`, `coupon.created`, `settings.updated`, `entitlement.revoked`), `subject_type` string(64) + `subject_id` bigint (morph), `before` json null, `after` json null (redact secrets/passwords), `ip_address`, `user_agent`, `request_id` string(36) null, created_at only (append-only; no update/delete paths, no soft deletes). Indexes: (subject_type, subject_id), (actor_id, created_at), (action, created_at).

### Laravel framework tables
`sessions` (if cookie session driver on DB), `password_reset_tokens` (exists), `jobs`, `failed_jobs` (add if missing), `cache`, `personal_access_tokens` (only for token mode), `notifications` (optional).

## 4. Entitlement model and feature permission check

One row in `user_entitlements` = one grant with up to two independent limits:
- quantity limit: `tests_total/tests_used` or `is_unlimited_tests`
- time limit: `starts_at/expires_at` (null = none)
Both apply when set (hybrid). Mapping from packages:
| Package | tests_total | unlimited | expires_at |
|---|---|---|---|
| A 20 tests | 20 | false | null (or validity if configured) |
| B 3 months | null | true | starts_at + 3 months |
| C 1 year | null | true | starts_at + 1 year |
| D 10 tests + 1 month | 10 | false | +1 month |
| D unlimited + 1 year | null | true | +1 year |
`kind` is informational/filtering; logic relies on the columns, so a future type (e.g. per-module credits, "speaking-only 5 reviews") adds feature rows + `metadata` without schema change.

Effective status is computed, not trusted from the stored column alone: `isUsable(now) = status ACTIVE && starts_at <= now && (expires_at null || expires_at > now) && (unlimited || tests_used < tests_total)`. Scheduled job flips stored status to EXPIRED/EXHAUSTED for reporting; checks never depend on the job having run.

Phase 2 check API (single entry point, in a service):
`EntitlementService::can(User $u, string $featureKey, int $cost = 1): ?UserEntitlement` returns the best usable entitlement (selection policy A7: earliest `expires_at` first, then time-only before quantity, so quantity credits are preserved) and `consume(User, featureKey, idempotencyKey, reference)` which locks the row, increments `tests_used`, writes `entitlement_usages`. Exposed to Phase 2 via a Gate `access-feature` and middleware `entitled:listening`. Rule for stacking multiple active entitlements: user holds many; remaining tests = sum over usable quantity entitlements; "current active package" on dashboard = usable entitlement with nearest expiry.

Activation (idempotent), executed inside the confirmation transaction:
1. lock order row (`lockForUpdate`), if `fulfilled_at` not null: return (no-op).
2. for each order_item, for sequence 1..quantity create entitlement from `entitlement_plan` snapshot (unique(order_item_id, sequence) is the backstop).
3. set `orders.status=CONFIRMED`, `payment_status=PAID`, `fulfilled_at=now()`.
Refund: entitlements REVOKED (or tests reduced) per policy A8, order REFUNDED, audited.

## 5. Enumerations (PHP backed enums, string-stored)
- Role: CUSTOMER, ADMIN. UserStatus: ACTIVE, SUSPENDED.
- PackageType: TEST_QUANTITY, MONTHLY, YEARLY, HYBRID. PackageStatus: DRAFT, ACTIVE, INACTIVE. DurationUnit: DAY, MONTH, YEAR.
- PlanTier (DRAFT 2026-12-06, ADR-018 proposed; section 13): FREE, PLUS, PREMIUM with `rank()` 0/1/2. FREE is implicit and never stored.
- OrderStatus: PENDING, CONFIRMED, CANCELLED, REFUNDED. PaymentStatus: PENDING, PAID, FAILED, CANCELLED, REFUNDED.
- EntitlementStatus: ACTIVE, EXPIRED, EXHAUSTED, REVOKED, SUSPENDED. EntitlementSource: PURCHASE, ADMIN_GRANT, PROMO.
- DiscountType: PERCENT, FIXED. ContactStatus: NEW, READ, REPLIED, SPAM.
Allowed transitions live in enum methods (`canTransitionTo`) and are unit tested.

## 6. Integrity, idempotency, concurrency
- Payment confirmation transaction (`DB::transaction`, retries 3 for deadlocks): insert `payment_events` row (unique violation = duplicate, stop) -> lock payment and order `FOR UPDATE` -> verify amount/currency equal order snapshot and status transition is legal -> mark payment PAID -> activate entitlements (guard above) -> record coupon redemption finalize -> write audit log -> after-commit dispatch events (email receipt). Any exception rolls back everything.
- Triple duplicate protection: payment_events unique, order `fulfilled_at` guard, entitlement unique(order_item_id, sequence).
- Checkout idempotency: `unique(user_id, idempotency_key)` on payments and an `Idempotency-Key` request header.
- Coupon usage limit enforced under row lock, counter decrement on release.
- Never trust client amounts; totals recalculated server-side from live package prices at order creation, then frozen in snapshots.
- Preserving history: packages soft-deleted/archived, never hard-deleted; FKs from order_items restrict deletion; editing a package affects only future orders.
- Users: soft delete + anonymization routine (GDPR-style) planned; financial rows kept with `restrictOnDelete`.

## 7. Indexing summary
Listing: packages(status, deleted_at, display_order), (type,status), (price_amount). Dashboard: orders(user_id, created_at), payments(user_id, created_at), user_entitlements(user_id,status,expires_at). Admin search: users(email unique, name index), orders(public_id), payments(provider_reference). Expiry job: user_entitlements(expires_at,status). MySQL/PG: fulltext search on package name/description deferred (use LIKE with indexes for Phase 1; small catalogue).

## 8. Seeding strategy
- `DatabaseSeeder` calls environment-aware seeders. ALWAYS (safe in prod, idempotent via `updateOrCreate`): `WebsiteSettingsSeeder` (defaults: site name, empty contact placeholders flagged for admin to fill, FAQ), no packages.
- Local/testing only (guarded by `app()->environment(['local','testing'])`): `AdminUserSeeder` (credentials from env `SEED_ADMIN_EMAIL/PASSWORD`, never hard-coded; fail if missing in production), `PackageSeeder` (one example per type A-D, DRAFT/ACTIVE mix, clearly sample data), `CouponSeeder`, demo customer with orders via factories.
- DRAFT 2026-12-06 (ADR-018 proposed): `BandConversionSeeder` runs in ALL environments (reference data, idempotent `updateOrCreate` on skill/module/raw_min). `PackageSeeder` is now subscriptions-only: TEST_QUANTITY and HYBRID samples are INACTIVE (kept, not deleted; `sample-draft` stays DRAFT), 1- and 3-month packages have tier PLUS, the 1-year package PREMIUM; a re-run re-applies `tier` and `status` to existing rows.
- Production admin: created by artisan command `app:create-admin` (prompts), not seeders.
- Factories for every model (needed by Pest tests); factory states `active()`, `expired()`, `exhausted()`, `paid()`.
- No fake sample reviews/testimonials presented as real (spec: no placeholder content). Seeded demo data is flagged by `is_demo`-style naming only in dev.

## 9. SQLite (dev) vs MySQL/PostgreSQL (production) — historical, superseded by ADR-007 (MySQL everywhere)
- Recommend PostgreSQL or MySQL 8 in production (business decision; document). SQLite is dev/test only (single writer; `lockForUpdate` is a no-op in SQLite, so concurrency tests for double activation must rely on unique constraints and run against MySQL/PG in CI).
- Avoid driver-specific SQL; JSON querying via Eloquent `->` only for reads, never filter on JSON in hot paths.
- SQLite: ALTER constraints limited, so design columns up front, additive migrations only; Laravel handles column adds. FK enforcement must be ON.
- Case sensitivity: coupon codes and emails normalized to lower/upper in app (collation differs between engines). Use `utf8mb4` + `utf8mb4_unicode_ci` on MySQL.
- Money as bigint behaves identically across engines. Timestamps stored UTC (`config app.timezone=UTC`).
- Queue/cache/session: dev can use `database` driver (already migrated); production should use Redis (optional) or keep database for small scale.
- Backups and migrations: `php artisan migrate --force` in deploy, forward-only, take DB backup before; no rollback in prod (consistent with project rules).

## 10. Assumptions and open decisions (need business confirmation)
- A1 Pure test packages never expire unless admin sets validity. A2 Quantity >1 per package allowed only if `max_quantity_per_order>1`; each unit produces its own entitlement. A3 Validity starts at payment confirmation (not purchase and not first use). A4 Default feature scope is all modules. A5 Buying the same subscription again stacks a new entitlement (no extension of the old one); alternative is extending expiry. A6 Coupons apply to whole cart unless `applies_to_package_ids` set. A7 Consumption order: soonest-expiring first. A8 Refund revokes unused entitlement; consumed tests are not clawed back. A9 Single currency. A10 Free (0 price) packages: not allowed in Phase 1. A11 Unused tests expire with the package validity when hybrid; pure quantity packages keep them ("unused tests remain per package rules").

## 11. Sprint 7: question bank and exam management (Phase 2, content side)

Added by `2026_12_02_110000_create_question_bank_tables` and `2026_12_02_120000_create_exam_management_tables` (forward-only, empty `down()`). Design: `docs/architecture/QUESTION_BANK_DESIGN.md`, ADR-015. Only content tables were added in Sprint 7. The execution tables arrived in Sprint 8 (section 12); recording, examiner-feedback and band-conversion tables (`speaking_recordings`, `recording_segments`, `examiner_feedback`, `band_conversion_*`) belong to Sprints 10-13 and do NOT exist yet. Skills and question types are PHP enums (no tables). Eloquent models are not part of the migrations.

Conventions: every table has `id` bigint and `created_at`/`updated_at`. Enum-like columns are strings (values below, validated in the app). JSON columns are validated in the app (per-question-type payload validators, config schema) and never filtered in SQL. FKs are `restrictOnDelete` unless stated. "Frozen" and "published is immutable" are enforced by services and tests, not by triggers.

```mermaid
erDiagram
    media_assets ||--o{ passages : "audio_asset_id"
    passages ||--o{ question_groups : "passage_id"
    question_groups ||--|{ questions : contains
    questions ||--o{ question_answers : "key rows"
    questions ||--o| question_explanations : explains
    exam_sets ||--o{ exam_versions : versions
    exam_versions ||--o{ exam_sections : contains
    exam_sections ||--o{ exam_parts : contains
    exam_parts ||--o{ exam_items : contains
    question_groups ||--o{ exam_items : "referenced by"
    passages ||--o{ exam_parts : "bound to"
    exam_versions ||--o| exam_sets : "current_version_id"
```

### Question bank (Sprint 7)

| table | columns (beyond id/timestamps) | constraints and indexes |
|---|---|---|
| `media_assets` | `public_id` string(26) ULID; `kind` string(16) AUDIO/IMAGE/DIAGRAM; `disk` string(32); `path` string(255) (generated, never user input); `mime_type` string(100); `size_bytes` bigint unsigned; `duration_ms`, `width`, `height` unsigned int null; `sha256` char(64); `original_name` string(190) null (display only); `alt_text` json null (`{en, vi}`); `status` string(16) default UPLOADED (UPLOADED/READY/REJECTED); `source` string(190) null; `original_content_confirmed_at` timestamp null; `original_content_confirmed_by` FK users null; `uploaded_by` FK users | unique(public_id), unique(disk, path), index(sha256) (dedupe), index(kind, status). Immutable: replacing a file creates a new row. Bytes live on a filesystem disk, never in tables |
| `passages` | `public_id`; `lineage_id` string(26); `revision` smallint default 1; `skill` string(16) LISTENING/READING; `module` string(24) ACADEMIC/GENERAL_TRAINING/BOTH; `title` string(190); `body` mediumtext null (Reading); `audio_asset_id` FK media_assets null (Listening); `transcript` mediumtext null (admin and post-result only); `explanation_html` longtext null (sanitised answer explanation of the whole part, shown only in post-submit review); `status` string(16) default DRAFT (DRAFT/READY/ARCHIVED); `frozen_at` timestamp null; `source`, `original_content_confirmed_at/by` (as media_assets); `created_by` FK users | unique(public_id), unique(lineage_id, revision), index(skill, module, status) |
| `question_groups` | `public_id`; `lineage_id`, `revision`; `skill` string(16) LISTENING/READING/WRITING/SPEAKING; `module`; `question_type` string(40) (PHP enum `QuestionType`); `passage_id` FK passages null; `title` string(190); `instruction` text null; `payload` json NOT NULL (group-level typed payload; never keys); `scoring_mode` string(24) default ORDERED (ORDERED/UNORDERED_SET); `status`; `frozen_at`; `source`, `original_content_confirmed_at/by`; `created_by` | unique(public_id), unique(lineage_id, revision), index(skill, question_type, module, status) (practice by type), FK index on passage_id. The group is the revision unit |
| `questions` | `public_id`; `question_group_id` FK question_groups CASCADE; `position` smallint; `marks` tinyint unsigned default 1; `payload` json NOT NULL (prompt/options; never keys); `slot_label` string(20) null | unique(public_id), unique(question_group_id, position). The student-facing number is NOT stored here (it is per exam item) |
| `question_answers` | `question_id` FK questions CASCADE; `value` string(500); `normalized` string(500); `position` smallint default 1; `is_primary` bool default false; `meta` json null | index(question_id, position). Several rows per question are alternative accepted answers. Answer keys exist only in this table; Writing/Speaking questions have no rows |
| `question_explanations` | `question_id` FK questions CASCADE; `body` json NOT NULL (`{en, vi}`) | unique(question_id) (one row per question; this index also serves the FK) |

Content origin (QB-10): `source`, `original_content_confirmed_at` and `original_content_confirmed_by` exist on `media_assets`, `passages` and `question_groups`. The publish check that rejects unconfirmed content is application logic, not a DB constraint; the platform records who declared and when, it does not verify originality.

Revisions (copy-on-write): `lineage_id` holds the `public_id` of the first revision, so it is known at insert time and the lineage can be unique on (lineage_id, revision). Revision 1 has `lineage_id = public_id`.

### Exam management (Sprint 7)

| table | columns (beyond id/timestamps) | constraints and indexes |
|---|---|---|
| `exam_sets` | `public_id`; `slug` string(160); `title` string(190); `kind` string(16) FULL_MOCK/SKILL_TEST/PART_TEST (SKILL_TEST was PRACTICE until 2026-12-08, section 20); `skill` string(16) null (null for Full Mock); `module` string(24); `status` string(16) default DRAFT (DRAFT/PUBLISHED/ARCHIVED); `current_version_id` FK exam_versions null; `created_by` FK users; `deleted_at` (soft delete = archive, as `packages`) | unique(public_id), unique(slug), index(status, kind, skill, module) (catalog) |
| `exam_versions` | `exam_set_id` FK exam_sets; `version` smallint; `status` string(16) default DRAFT; `config` json null (per-mode overrides; null = code defaults; schema in `EXAM_ENGINE_ARCHITECTURE.md` section 4); `allowed_modes` json NOT NULL (list of FULL_MOCK/SKILL_TEST/PART_TEST); `published_at` null; `published_by` FK users null; `content_hash` char(64) null (set at publish); `notes` text null | unique(exam_set_id, version). Once PUBLISHED only status -> ARCHIVED may change (service-enforced). The circular FK `exam_sets.current_version_id` is added after `exam_versions` is created |
| `exam_sections` | `exam_version_id` FK exam_versions CASCADE; `skill` string(16); `position` smallint; `title` string(190); `config` json null (section overrides) | unique(exam_version_id, position) |
| `exam_parts` | `exam_section_id` FK exam_sections CASCADE; `position` smallint; `label` string(100); `passage_id` FK passages null; `instruction` text null | unique(exam_section_id, position), FK index on passage_id |
| `exam_items` | `exam_part_id` FK exam_parts CASCADE; `position` smallint; `question_group_id` FK question_groups (restrict); `number_start`, `number_end` smallint unsigned null (computed at publish; null in drafts) | unique(exam_part_id, position), FK index on question_group_id (usage lookup "where is this group used") |

Per-mode configuration has no table of its own: it is `exam_versions.config` (keyed by mode) plus the optional `exam_sections.config`; the attempt snapshot (Sprint 8) copies the resolved result.

Delete rules: `CASCADE` only for pure child rows (questions, answers, explanations, and sections/parts/items of a draft version). Everything else restricts: a bank row referenced by an exam item or part, a version referenced by a set, and any user referenced as author/uploader/confirmer cannot be deleted. Frozen or published rows must never be deleted or updated by services (archive instead).

Index justification: composite indexes serve the catalog listing, practice-by-type and bank browsing filters (skill, module, type, status) and the usage lookup; unique constraints enforce revisions, ordering positions and slug. FK columns get MySQL's automatic index; no single-column index was added where a unique or composite index already has the column as its leftmost prefix.

## 12. Sprint 8: attempt engine (Phase 2, execution side)

Added by `2026_12_03_100000_create_exam_attempt_tables` (`exam_attempts`, `attempt_answers`, `scoring_records`) and `2026_12_03_110000_create_attempt_media_plays_table` (`attempt_media_plays`). Forward-only, empty `down()`. Design: `docs/architecture/EXAM_ENGINE_ARCHITECTURE.md` sections 4-9, `QUESTION_BANK_DESIGN.md` section 4, `SCORING_AND_ANALYTICS.md` sections 5-6. No Phase 1 or Sprint 7 table was altered. Eloquent models are not part of the migrations. Conventions as section 11: `id` bigint, `created_at`/`updated_at`, enum-like columns are strings validated in the app, every FK restricts deletion (attempt history is never cascaded away).

```mermaid
erDiagram
    users ||--o{ exam_attempts : starts
    exam_versions ||--o{ exam_attempts : "attempted version"
    user_entitlements ||--o{ exam_attempts : "charged entitlement"
    entitlement_usages ||--o| exam_attempts : "charge record"
    exam_attempts ||--o{ attempt_answers : has
    questions ||--o{ attempt_answers : answered
    exam_attempts ||--o{ scoring_records : scored
    scoring_records ||--o| scoring_records : supersedes
    exam_attempts ||--o{ attempt_media_plays : "audio granted"
    media_assets ||--o{ attempt_media_plays : played
```

| table | columns (beyond id/timestamps) | constraints and indexes |
|---|---|---|
| `exam_attempts` | `public_id` string(26) ULID; `user_id` FK users; `exam_version_id` FK exam_versions; `mode` string(16) FULL_MOCK/SKILL_TEST/PART_TEST; `status` string(16) default IN_PROGRESS (IN_PROGRESS/SUBMITTED/EXPIRED/ABANDONED/VOIDED); `result_status` string(16) default PENDING (PENDING/PARTIAL/COMPLETE); `config_snapshot` json NOT NULL; `start_key` string(100); `active_client_id` string(36) null; `entitlement_id` FK user_entitlements null; `entitlement_usage_id` FK entitlement_usages null; `started_at` timestamp NOT NULL; `deadline_at`, `submitted_at`, `expired_at`, `last_activity_at` timestamp null; `last_position` json null | unique(public_id); unique(user_id, start_key) (idempotent start; leftmost prefix also serves the user FK); index(user_id, status, started_at) (resume lookup, history); index(status, deadline_at) (`attempts:expire` sweep); FK index on exam_version_id (admin "attempts per exam", "exam in use") |
| `attempt_answers` | `exam_attempt_id` FK exam_attempts; `question_id` FK questions; `answer` json null (typed value, null for a flag-only row); `client_seq` int unsigned default 0; `is_flagged` bool default false; `answered_at` timestamp null (server receipt time); `is_correct` bool null and `marks_awarded` decimal(4,1) null (set at grading) | unique(exam_attempt_id, question_id) (upsert target, duplicate-safe); FK index on question_id (item analysis). A row exists only after the first answer or flag |
| `scoring_records` | `public_id` string(26); `exam_attempt_id` FK exam_attempts; `skill` string(16); `scope` string(16) SECTION/SKILL/OVERALL; `source` string(16) AUTO/AI/EXAMINER; `status` string(16) PENDING/ESTIMATED/VERIFIED/SUPERSEDED; `supersedes_id` FK scoring_records null; `raw_score` decimal(4,1) null; `raw_max` smallint unsigned null; `evaluated_at` timestamp null | unique(public_id); unique(supersedes_id) (a record has at most one successor, so the chain is linear; NULLs repeat freely); index(exam_attempt_id, skill, status) (latest non-superseded record per attempt and skill) |
| `attempt_media_plays` | `exam_attempt_id` FK exam_attempts; `media_asset_id` FK media_assets; `created_at` = time of the first granted play | unique(exam_attempt_id, media_asset_id) (play-once: the second insert fails atomically, also across tabs); FK index on media_asset_id |

### Snapshot strategy (as built)

A published exam version and the frozen passages/groups/questions it references are immutable (copy-on-write revisions, ADR-015), so an attempt stores a reference, not a copy: `exam_version_id` plus `config_snapshot` (the effective configuration resolved once at start: code defaults, then `exam_versions.config[mode]`, then `exam_sections.config`). No content hash column is added: `exam_versions.content_hash` is set at publish and the version is immutable, so a copy on the attempt would be redundant. Immutability of published and frozen rows is enforced by services and tests, not by the database.

### Entitlement link (no change to entitlement tables)

The attempt row is the idempotency owner of a start. Charge link: `exam_attempts.entitlement_id` and `entitlement_usage_id` point to the consumed `user_entitlements` / `entitlement_usages` rows (null for cost-0 gate-only modes); the usage row points back with `reference_type = 'exam_attempt'` and `reference_id = exam_attempts.id`, and `idempotency_key = 'attempt:' + public_id` (server-derived). No schema change was needed: `TEST_REFUNDED` is a `usage_type` string value (refund finds the usage through `exam_attempts.entitlement_usage_id`), and the double-consumption race described in the engine doc section 8 is closed by `unique(user_id, start_key)` on the attempt, not by a new entitlement constraint. The optional `entitlement_usages(reference_type, reference_id)` index is NOT added: no Sprint 8 query looks usage up by reference.

### Integrity notes

- State machines (`status`, `result_status`, scoring `status`) and "terminal attempts are immutable" are enforced by enums, `SELECT ... FOR UPDATE` on the attempt row and services; the database holds no triggers.
- `scoring_records` is append-only in application logic: corrections insert a new row with `supersedes_id`; the only permitted update of an existing row is flipping its `status` to SUPERSEDED. There is no unique key preventing two non-superseded records for one attempt and skill (MySQL has no partial unique index); the submit transaction under the attempt lock is the guard.
- `exam_attempts.status` has no DB check that `submitted_at`/`expired_at` agree with it; the service sets them together.
- Sprint 8 stores only raw scores (`raw_score`, `raw_max`) from `source = AUTO`. `band` was added on 2026-12-06 (section 13). Criteria, feedback, rubric/band-table references, evaluator and AI metadata columns are added by additive migrations in Sprints 10 and 13.

### Deliberately not created

`attempt_sections` (Sprint 8 attempts are single-scope: the whole Skill Test (then called Practice) or Part Test version, so `exam_attempts.deadline_at` is the one timer; the table is added with Full Mock sequencing and `scoring_records.attempt_section_id` then), `attempt_events` (no Sprint 8 requirement; the only need, play-once audio, is `attempt_media_plays`), recording tables (added in section 17), `examiner_feedback`, band conversion tables (Sprint 13). Also omitted from the design columns: `exam_attempts.is_preview` (Sprint 7 preview never creates attempts), `attempt_answers.word_count` (Writing, Sprint 10), `scoring_records.scoring_rules_version`.

## 13. Subscription plans, monthly quotas, exam thumbnails, bands (DRAFT 2026-12-06, ADR-018 proposed)

Added by `2026_12_06_100000_add_plans_quotas_thumbnails_bands` (forward-only, empty `down()`). Additive only: every new column is nullable, no existing column or row is removed. This supersedes the "band conversion tables do not exist yet" notes in sections 11 and 12 for `band_conversions` and `scoring_records.band`; the other later-sprint tables there are still absent.

Historical note: the `packages.tier` and `user_entitlements.tier` columns introduced by that migration were dropped with the retired purchase tables in `2026_12_10_160000_remove_legacy_purchase_tables`. The active plan schema is in section 22.

| table | new columns | constraints and indexes |
|---|---|---|
| `packages` | `tier` string(16) null after `type` (`App\Enums\PlanTier`: PLUS/PREMIUM; null = no plan tier) | none (catalogue is small; no query filters by tier yet) |
| `user_entitlements` | `tier` string(16) null after `kind`: snapshot of `packages.tier` at grant, so later package edits do not change an existing entitlement | none |
| `exam_sets` | `thumbnail_path` string(255) null after `title` (storage path, not a URL); `first_published_at` timestamp null after `status` | index(status, first_published_at) (published catalog ordered by first publication / "new" exams) |
| `exam_attempts` | `counted_at` timestamp null after `started_at`: moment the attempt starts consuming the monthly quota (null = not counted) | index(user_id, mode, counted_at) (monthly quota count per user and mode); index(user_id, started_at) (per-user attempts in a period regardless of status; the existing (user_id, status, started_at) needs a status prefix) |
| `scoring_records` | `band` decimal(2,1) null after `raw_max` | none |

Active study time, added by `2026_12_07_100000_add_active_seconds_to_exam_attempts` (forward-only, empty `down()`, DRAFT): `exam_attempts.active_seconds` unsigned integer NOT NULL default 0 and `exam_attempts.active_seconds_tracked` boolean NOT NULL default false (after `last_activity_at`; no index). `active_seconds` accumulates the gaps between activity signals (start, heartbeat, answers save, resume, submit) that are at most `exam.attempt.heartbeat_gap_seconds` (default 90); longer gaps add 0. `active_seconds_tracked` is true only for attempts started after this change; legacy rows stay false and keep the wall-clock estimate in the progress summary.

Website study time, added by `2026_12_15_100000_add_website_study_time_tracking` (forward-only): `users.study_time_last_seen_at` timestamp nullable is the serialized active-page heartbeat marker; `daily_activity.study_seconds` unsigned integer NOT NULL default 0 stores the counted visible website seconds by local `day_key`. The authenticated student website heartbeat adds only gaps up to `exam.attempt.heartbeat_gap_seconds`; it pauses outside the visible student site, including the full-screen exam player, whose time remains stored on `exam_attempts`.
| `band_conversions` (new) | `skill` string(16) (`App\Enums\Skill`); `module` string(24) null (`App\Enums\Module` ACADEMIC/GENERAL_TRAINING; null = any module); `raw_min` tinyint unsigned (0..40, raw out of 40); `band` decimal(2,1); timestamps | unique(skill, module, raw_min) (also serves the lookup) |

Notes:

- Backfill: `exam_sets.first_published_at = MIN(exam_versions.published_at)` per set, only for sets with at least one non-null `published_at` (plain `UPDATE ... = (SELECT MIN ...) WHERE EXISTS (...)`). Keeping it set on later publishes is the publishing service's job.
- Band lookup rule (application): the row with the largest `raw_min <= raw` for the skill and module, falling back to `module IS NULL`. Seeded tables (`BandConversionSeeder`, indicative values, verify against official IELTS guidance): LISTENING (module null), READING ACADEMIC, READING GENERAL_TRAINING, 15 rows each, floor `raw_min = 0`.
- Integrity: MySQL unique indexes treat NULLs as distinct, so unique(skill, module, raw_min) does NOT stop duplicate rows with `module = NULL`. The seeder matches with `updateOrCreate` (IS NULL) for that reason; any admin write path must check before inserting.
- `tier` values and "FREE is never stored" are enforced by the PHP enum and services, not by the database. No FK or check constraint is added.
- Models: `Package.tier`, `UserEntitlement.tier` cast to `PlanTier`; `ExamSet.thumbnail_path`, `first_published_at` (datetime); `ExamAttempt.counted_at` (datetime); `ScoringRecord.band` (`decimal:1`); new `App\Models\BandConversion`.

## 14. Study goals (DRAFT 2026-12-07)

Added by `2026_12_07_110000_add_study_goal_minutes_to_users` (forward-only, empty `down()`). Additive: three nullable `unsignedSmallInteger` columns on `users`, after `current_level`, no indexes (read only with the owner's row).

| column | type | notes |
|---|---|---|
| daily_study_minutes | smallint unsigned null | app range 5..720 |
| weekly_study_minutes | smallint unsigned null | app range 5..5040 |
| monthly_study_minutes | smallint unsigned null | app range 5..21600 |

null = the learner never set the goal (clients show 60 / 480 / 1800). `weekly >= daily` and `monthly >= weekly` (when both non-null) are enforced by `PATCH /me` validation, not by the database. Written with `forceFill()` from validated input; reset to null with the other profile fields when a Google sign-in claims an unverified local account.

## 15. Schedule, minimal courses and derived notifications (DRAFT 2026-12-08, ADR-019 proposed)

Added by `2026_12_08_100000_create_schedule_tables` (forward-only, empty `down()`). Additive; no existing data is rewritten. Enums are PHP backed enums stored as strings: `EventStatus`, `CourseStatus`, `ScheduleKind` (EXAM/COURSE/EVENT, not stored), `NotificationTrigger` (BEFORE_30/BEFORE_15/START/END, not stored; `minutesBefore()` returns 30/15/0/null).

| table | columns | indexes / constraints |
|---|---|---|
| events | id, public_id (ULID), title 160, description text null, starts_at, ends_at null, all_day bool default 0, status (ACTIVE/CANCELLED, default ACTIVE), created_by null, timestamps | unique public_id; index (status, starts_at); FK created_by to users, nullOnDelete |
| courses | id, public_id (ULID), title 160, description text null, status (DRAFT/PUBLISHED/ARCHIVED, default DRAFT), created_by null, timestamps, deleted_at | unique public_id; index status; FK created_by nullOnDelete |
| course_sessions | id, course_id, title 160, starts_at, ends_at, timestamps | index (course_id, starts_at); index starts_at (range queries across courses); FK course_id cascadeOnDelete |
| course_enrollments | id, user_id, course_id, enrolled_at, timestamps | unique (user_id, course_id); index course_id (enrolled count); both FKs cascadeOnDelete |
| exam_sets (added) | scheduled_start_at null, scheduled_end_at null (after first_published_at) | index scheduled_start_at; index scheduled_end_at |
| notification_reads | id, user_id, key 80, read_at (no created/updated timestamps) | unique (user_id, key); FK user_id cascadeOnDelete |
| users (added) | notifications_read_before null | none (read with the owner's row) |

Notification-read design: notifications are derived, there are no per-user notification rows and no fan-out. The server computes, per request, the triggers that already fired (key `{type}:{id}:{trigger}`) for items visible to the user. A notification is unread when it fired after `users.notifications_read_before` and its key is not in `notification_reads`. "Mark all read" sets `notifications_read_before = now()`; marking one item inserts a `notification_reads` row (idempotent through the unique index; use insert-or-ignore).

Integrity notes:
- `ends_at >= starts_at`, `scheduled_end_at > scheduled_start_at` and the daily range rules are validated in the application, not by check constraints.
- `courses` is soft-deleted like `packages`; enrollments and sessions of a soft-deleted course stay and must be hidden by the services (queries go through the Course model).
- `created_by` is nullable with nullOnDelete (unlike `exam_sets.created_by`, restrictOnDelete) so deleting an admin never blocks or removes schedule content.
- `notification_reads.key` has no FK to its source item; stale keys are harmless and removed with the user. Deliberately not created: per-user notification table, reminder jobs table, course lessons/video tables.
- Models: `Event`, `Course`, `CourseSession`, `CourseEnrollment`, `NotificationRead`; `ExamSet.scheduled_*` and `User.notifications_read_before` cast to datetime; `User::courses()`; factories for Event, Course, CourseSession.

## 16. Personal study sessions (DRAFT 2026-12-09)

Added by `2026_12_09_100000_create_study_sessions_table` (forward-only, empty `down()`). Additive; replaces the learner's old browser-storage study sessions, which are now stored per account.

| table | columns | indexes / constraints |
|---|---|---|
| study_sessions | id, public_id (ULID), user_id, title 70, starts_at, ends_at, notes 500 null, timestamps | unique public_id; index (user_id, starts_at) for the owner's range listing; FK user_id cascadeOnDelete |

Notes:
- Personal to the account: only the owner reads or writes them. They are not part of the derived notification feed (section 15) and create no `notification_reads` rows.
- `ends_at > starts_at` and the title/notes limits are validated in the application, not by check constraints.
- Existing browser-storage data is not migrated by the server.
- Models: `App\Models\StudySession` (datetime casts, `user()`), `User::studySessions()`, `StudySessionFactory`.

## 17. Speaking recordings (DRAFT 2026-12-30, Sprint 11)

Added by `2026_12_30_100000_create_speaking_recording_tables` (forward-only, empty `down()`, additive). Design: `docs/architecture/SPEAKING_RECORDING_ARCHITECTURE.md` sections 3, 4, 8, 9, 10. Scope SP-01..SP-10 and SP-13. Evaluation (SP-12), consent and AI-settings tables are NOT created; they are designed with Writing evaluation (Sprint 10).

```mermaid
erDiagram
    exam_attempts ||--o{ speaking_recordings : has
    questions ||--o{ speaking_recordings : "spoken answer to"
    speaking_recordings ||--o{ recording_segments : "uploaded as"
```

| table | columns (beyond id/timestamps) | constraints and indexes |
|---|---|---|
| `speaking_recordings` | `public_id` string(26) ULID; `exam_attempt_id` FK; `question_id` FK; `client_recording_id` string(36); `take_no` smallint unsigned default 1; `status` string(16) default RECORDING; `mime_type` string(100); `duration_ms` int unsigned null; `size_bytes` bigint unsigned null; `sha256` char(64) null; `segment_count` smallint unsigned null; `disk` string(32); `path` string(255) null; `failure_code` string(40) null; `last_segment_at`, `finalized_at`, `locked_at`, `retain_until`, `deleted_at` timestamp null; `deleted_reason` string(16) null | unique(public_id); unique(exam_attempt_id, question_id, client_recording_id) (idempotent create take); unique(exam_attempt_id, question_id, take_no) (take numbering; its prefix serves "recordings of an attempt" for submit-time locking and the attempt FK); index(status, last_segment_at) (stale-upload sweep, admin failure list); index(retain_until) (`recordings:purge`); FK index on question_id; FKs restrict deletion |
| `recording_segments` | `speaking_recording_id` FK; `seq` smallint unsigned (0-based); `size_bytes` int unsigned; `sha256` char(64) null; `status` string(16) default RECEIVED; `path` string(255) null; `received_at` timestamp | unique(speaking_recording_id, seq) (idempotent retry, duplicate chunks, ordered range/`next_seq` queries); FK cascades on recording delete |

Enums (string-stored): `RecordingStatus` RECORDING, UPLOADING, ASSEMBLING, COMPLETE, INTERRUPTED, FAILED, DISCARDED, DELETED; `RecordingSegmentStatus` RECEIVED, ASSEMBLED; `RecordingDeleteReason` USER, ADMIN, RETENTION, DISCARD.

Decisions and notes:
- Recordings are NOT stored in `media_assets` (that table holds admin content assets with a different lifecycle); no audio bytes in any table. `disk` is stored per row so a later disk change does not strand old files; `path` is relative to it (null before assembly and after deletion).
- Part (1/2/3) is not stored: it is derived from `questions.question_group.question_type` (SPEAKING_PART_1/2/3).
- Retention (OQ-11): at lock the service sets `locked_at` and `retain_until = locked_at + config('exam.recordings.retention_months')` (default 12). `recordings:purge` selects `retain_until <= now AND deleted_at IS NULL`, removes the file (tolerating a missing one), sets `status = DELETED`, `deleted_at`, `deleted_reason`, clears `path`; metadata is kept. User-requested deletion and admin purge use the same path with `deleted_reason` USER/ADMIN; admin purge and admin playback are additionally written to `audit_logs` (`recording.purged`, `recording.accessed`). There is no separate `purged_at`: `deleted_at` is the single timestamp.
- Playback uses temporary signed Laravel routes (architecture section 9), so no token table is stored.
- Locking (`locked_at`) and the upload grace are enforced by services under the attempt lock; no DB check. `status`/timestamp consistency is service-owned. `failure_code` holds a machine code only, never content.
- Status names differ from the architecture doc's `READY`/`INTERRUPTED`/`DISCARDED` list: `COMPLETE` replaces `READY`; `ASSEMBLING`, `DELETED` added per the PO-adjusted scope; `PURGED` was not added (it would duplicate `DELETED` + `deleted_reason`).
- Config keys (ASSUMPTIONS, OQ-19 open, hosting unknown) in `config/exam.php` `recordings`: `disk`, `timeslice_ms` 5000, `segment_max_bytes` 262144, `max_segments` 150, `max_duration_ms` 300000, `max_total_bytes` 26214400, `max_attempt_duration_ms` 3600000, `upload_grace_seconds` 600, `stale_after_hours` 24, `retention_months` 12, `playback_ttl_seconds` 90, `purge_batch` 200. Private disk `recordings` added to `config/filesystems.php` (`EXAM_RECORDINGS_ROOT`, default `storage/app/private/recordings`). No per-user storage cap (not required).
- Models: `SpeakingRecording` (enum/datetime casts, `attempt()`, `question()`, `segments()` ordered by seq), `RecordingSegment`, `ExamAttempt::recordings()`, `Question::recordings()`; scopes `forAttempt`, `live`, `expiredRetention`; hidden: id, FKs, `client_recording_id`, `disk`, `path`, `sha256`, `failure_code`; enums carry `canTransitionTo`; factories for both. Tests: `SpeakingRecordingSchemaTest`.

## 18. Vocabulary Track VT-1 (DRAFT-aligned 2026-12-11)

Added by `2026_12_11_100000_create_vocab_word_bank_tables` and `2026_12_11_110000_create_user_vocabulary_tables` (forward-only, empty `down()`, additive). Design: `docs/architecture/VOCABULARY_ARCHITECTURE.md` sections 1.1-1.3 and 1.7 (DRAFT, recommendations accepted by the PO 2026-12-08); scope `docs/features/vocabulary-learning.md` section 10 (VT-1). The review log is VT-2 (section 18.1); games, Spelling Lab and gamification tables (VT-3..VT-5) are NOT created. Section 17 describes the parked Speaking tables; this track does not depend on them.

Columns, keys and indexes are exactly those of architecture section 1.2/1.3/1.7 (not repeated here). Differences and clarifications:

| table | notes |
|---|---|
| `vocab_words` | no soft delete (ARCHIVED is the removal state); `source` and `licence` NOT NULL; unique(`headword_key`,`pos`) rejects duplicate bank words; `status` default DRAFT; audio asset FKs restrict, `reviewed_by`/`created_by` nullOnDelete |
| `vocab_senses`, `vocab_topics` | no timestamps; senses cascade from the word; `vocab_senses.examples` JSON (ordered list of English sentences, used by the games; replaced `example_en`); JSON lists never filtered by SQL |
| `vocab_word_topic` | PK(`topic_id`,`word_id`); the word_id FK index serves topic-of-word lookups; both FKs cascade |
| `vocab_decks` | `owner_user_id` null = system deck; soft delete; `topic_id` nullOnDelete; `cover_path` string(255) null (private `local` disk, `deck-covers/{deck public_id}/cover-{hex32}.{png\|jpg}`); `ielts_level` null = FUNDAMENTAL on the learner roadmap (separate from the CEFR `level`; set by `VocabularySeeder`, one system deck per topic and level) |
| `vocab_deck_words` | `word_id` cascade (deviation: architecture left the action open), `user_word_id` cascade; "exactly one of the two is set" is a service rule, not a check constraint (MySQL unique keys allow several NULLs) |
| `vocab_deck_steps` | finished practice sessions and quizzes of a system deck: `kind`, `number`, `best_correct`/`total` of the best score, first `completed_at`; unique(`user_id`,`deck_id`,`kind`,`number`); both FKs cascade; step boundaries are computed from the deck's visible words, not stored |
| `user_words` | `pos` is NOT NULL default `''` (decision: a missing part of speech is stored as `''`, so unique(`user_id`,`term_key`,`pos`) also rejects duplicates without POS; no generated column needed); `word_id` restrict (a bank word saved by a learner cannot be hard-deleted); `state` default NEW, `box`/counters default 0, `leech`/`suspended` default 0; soft delete keeps the unique key, so saving again must restore the row (service rule); due queue served by index(`user_id`,`suspended`,`due_on`) |
| `user_learning_settings` | PK = `user_id` (cascade), timestamps added, defaults `daily_new_cards` 10, `accent` `en-GB`, `show_vi` 1, `sound` 1, `speech_rate` 1.0; created lazily |

Enums (string-stored PHP backed enums): `VocabWordStatus` DRAFT, IN_REVIEW, PUBLISHED, ARCHIVED; `VocabDeckStatus` DRAFT, PUBLISHED, ARCHIVED; `UserWordSource` MANUAL, BANK, READING, LISTENING, MISTAKE; `UserWordState` NEW, LEARNING, REVIEWING, MASTERED; `IeltsVocabLevel` BASIC, FUNDAMENTAL, ADVANCED; `DeckStepKind` SESSION, QUIZ.

Notes:
- Account deletion cascades to `user_words`, learner decks (and their pivot rows) and settings; the global bank is untouched.
- Normalisation of `headword_key`/`term_key` and the one-of rule in `vocab_deck_words` are application responsibilities.
- Models: `VocabWord`, `VocabSense`, `VocabTopic`, `VocabDeck`, `VocabDeckWord`, `UserWord`, `UserLearningSetting`; factories for all except the deck pivot and settings. `User` relations are not added yet.
- Test: `tests/Feature/VocabularySchemaTest.php`.

### 18.1 VT-2 review log

Added by `2026_12_12_100000_create_vocab_reviews_table` (forward-only, empty `down()`, additive). Columns, keys and indexes are exactly those of architecture section 1.4: unique(`user_id`,`client_event_id`) is the idempotency key, index(`user_id`,`day_key`) serves daily caps/XP/activity, index(`user_word_id`,`reviewed_at`) serves history and replay. Clarifications: both FKs cascade (account or hard user_word delete removes the log; a soft-deleted `user_words` row keeps its history); no `created_at`/`updated_at` (`received_at` is the server insert time; the model is `$timestamps = false` and blocks updates through Eloquent); `applied` defaults 1; `source`/`rating` stored as strings (enums `VocabReviewSource` SRS, GAME, LESSON_TEST, PRACTICE (deck-style practice results; the column is `string(12)`, no migration); `VocabRating` AGAIN, HARD, GOOD, EASY); times are UTC datetimes, `day_key` is the learner-local date computed by the application. No change to `user_words`: it already holds every scheduler field. Model `VocabReview` (`user()`, `userWord()`), factory `VocabReviewFactory`; test `tests/Feature/VocabularyReviewSchemaTest.php`.

### 18.2 VT-3 games and gamification ledger

Added by `2026_12_13_100000_create_vocab_game_tables` (forward-only, empty `down()`, additive; DRAFT-aligned with architecture 1.5, 1.7, 8). Tables:

- `game_sessions`: `public_id` (ULID, unique), `user_id` (cascade), `game`, `difficulty`, `source_kind`, `source_ref` null, `seed` bigint, `status` (default ACTIVE), `round_count`, `correct_count`/`score`/`duration_ms`/`finished_at` null, `xp_awarded` default 0, `started_at`, `expires_at`. No `created_at`/`updated_at`. Indexes: (`user_id`,`game`,`finished_at`) for per-game history, (`status`,`expires_at`) for expiry cleanup.
- `game_rounds`: `session_id` (cascade), `position`, `user_word_id` and `word_id` (both nullable, `ON DELETE SET NULL` so round history survives a removed word; account deletion still cascades through the session), `payload` JSON (answer key, server side only), `response` JSON null, `is_correct` null, `response_ms` null. Unique (`session_id`,`position`); FK indexes on the two word columns.
- `xp_ledger` (append-only, `created_at` only): `user_id` (cascade), `event_type`, `source_ref`, `delta` (unsigned int; always > 0 is an application rule, the database only blocks negatives), `dedupe_key`, `day_key`. **unique(`user_id`,`dedupe_key`)** is the idempotency key (insert-or-ignore; skip the summary updates when 0 rows were inserted); index(`user_id`,`day_key`) for daily caps.
- `daily_activity`: PK (`user_id`,`day_key`), `reviews`, `game_rounds`, `lab_sessions`, `xp` (all default 0), `goal_met` default 0. `lab_sessions` is kept as in the architecture, written from VT-4. Eloquent has no composite keys: write with upsert/insert-or-ignore.
- `user_gamification`: `user_id` PK (cascade), `xp_total` bigint default 0, `level` default 1, `updated_at` only; created lazily.

Decision on streak freezes: no columns. Architecture 8.2 derives streak, `longest` and held freezes (earned per 7 consecutive active days, max 2, consumed by a single missed day) by scanning active dates (`daily_activity.goal_met` plus exam-attempt dates), so a stored counter would only add drift and double-increment risk. If the PO later wants a stored freeze, add it in a new migration. `user_badges` and `user_quests` arrived with VT-5 (section 18.4).

Enums (string-stored): `GameType` MULTIPLE_CHOICE, MATCH_PAIRS, TYPE_WORD, CLOZE; `GameDifficulty` EASY, NORMAL, HARD; `GameSourceKind` DECK, TOPIC, MY_WORDS; `GameSessionStatus` ACTIVE, FINISHED, ABANDONED; `XpEventType` REVIEW, GAME_ROUND, LAB_SESSION (a lesson-step type is not added: no lesson entity exists yet). Models `GameSession` (`rounds()`), `GameRound`, `XpLedgerEntry` (updates blocked), `DailyActivity`, `UserGamification`, with factories; test `tests/Feature/VocabularyGameSchemaTest.php`. `VocabularySchemaTest` now only asserts that `spell_sessions`, `user_badges`, `user_quests` do not exist yet.

### 18.3 VT-4 Spelling and Numbers Lab

Added by `2026_12_14_100000_create_spelling_lab_tables` (forward-only, empty `down()`, additive; DRAFT-aligned with architecture 1.6). Columns, keys and indexes are exactly those of 1.6. All FKs to `users` cascade. Enums are string-stored: `SpellCategory`, `SpellMode` (TRAINING, SIMULATION), `SpellSessionStatus` (ACTIVE, SUBMITTED, EXPIRED), `SpellConfusionKind` (LETTER, DIGIT, STRUCTURE).

- `spell_pool_entries` (global, admin; `public_id` unique, timestamps): unique(`category`,`value`), index(`category`,`enabled`,`difficulty`); `enabled` default 1.
- `spell_sessions`: `public_id` unique, `status` default ACTIVE, `correct_count`/`score_pct`/`submitted_at` null; index(`user_id`,`started_at`), index(`status`,`expires_at`). No timestamps columns.
- `spell_items`: `session_id` cascade, unique(`session_id`,`position`), `answer_key` JSON server only, `plays` default 0. This is the only table holding the raw typed answer (SPL-30).
- `spell_items.assisted` (boolean, default false; migration 2026_12_19_100000): the learner opened the transcript before answering. Used by the Practice-area spelling summary (`assisted_count`) only; scoring is unchanged.
- `spell_mistakes` (migration 2026_12_20_100000): one row per spelling item the learner got wrong; unique(`user_id`,`category`,`expected`), `script` and `answer_key` JSON copied from the item (answer_key server only), `miss_count`, `last_missed_at`, `resolved_at` null until typed right again; index(`user_id`,`resolved_at`,`last_missed_at`). Written by `SpellingService::answer`.
- `spell_confusions` (append-only): `session_item_id` null, `ON DELETE SET NULL`; `actual` null = missed; index(`user_id`,`occurred_at`).
- `spell_confusion_stats`: PK(`user_id`,`kind`,`expected`,`actual`), index(`user_id`,`count`). Deviation: `actual` is NOT NULL default `''` (a primary-key column cannot be null), `''` = missed, whereas the log stores null.
- `spell_levels`: PK(`user_id`,`category`), `updated_at` only (nullable, as `user_gamification`).

Assumption: `SpellCategory` is one enum for pool and session/item categories: ALPHABET, NAME, PHONE, ADDRESS (lab categories SPL-01..04) plus the pool kinds STREET, TOWN, POSTCODE_PATTERN, PHONE_FORMAT, EMAIL_DOMAIN, FILLER_PHRASE; the architecture lists only the pool kinds, so confirm the final set. Composite-PK models (`SpellConfusionStat`, `SpellLevel`) are written through upsert. Models `SpellPoolEntry`, `SpellSession` (`items()`), `SpellItem` (`session()`), `SpellConfusion`, `SpellConfusionStat`, `SpellLevel`, with factories; test `tests/Feature/VocabularySpellSchemaTest.php`. The `user_badges`/`user_quests` assertions moved to `VocabularyAchievementSchemaTest` (18.4).

### 18.4 VT-5 badges and daily quests

Added by `2026_12_15_100000_create_badges_and_quests_tables` (forward-only, empty `down()`), per VOCABULARY_ARCHITECTURE 1.7. Definitions (badge and quest keys, targets, XP) live in `config/vocabulary.php` `achievements`, so there are no definition tables.

- `user_badges`: `user_id` (FK users, cascade), `badge_key` string(40), `awarded_at` timestamp (default now). PK(`user_id`,`badge_key`). A badge is written with insert-or-ignore, never updated or deleted by the application.
- `user_quests`: `id`, `user_id` (FK users, cascade), `quest_key` string(40), `period_key` string(10) (learner-local day `2026-12-08`; an ISO week key fits the column but only daily quests exist), `progress` smallint unsigned default 0, `target` smallint unsigned (copied from config when the row is created), `completed_at` timestamp null. unique(`user_id`,`quest_key`,`period_key`). A row is created by the first event of the day; progress only goes up and stops at `target`.
- Enum change without a schema change: `XpEventType::QUEST` (`xp_ledger.event_type` is string(24)); ledger key `quest:{quest_key}:{day}`. `SpellCategory` gains `DATE_TIME`, `EMAIL_WEB` (lab categories) and `WEAK_SPOTS` (adaptive session category); all fit the existing string(16) columns. An adaptive session stores `WEAK_SPOTS` on `spell_sessions.category`, while each `spell_items.category` keeps the category of its own item (the weak flag lives in the server-only `answer_key` JSON as `weak: true`). No other column changed.
- Models: none added (the tables are written with the query builder, like `spell_levels`). Test `tests/Feature/VocabularyAchievementSchemaTest.php`.

### 18.5 Daily vocabulary-heart usage

Added by `2026_12_17_100000_create_daily_heart_usages_table` (forward-only, empty `down()`). The schema inventory is `daily_heart_usages`: `id`, `user_id` (FK to `users`, cascade on account deletion), `usage_date` (DATE for the Vietnam-local usage day), `used_count` (unsigned tiny integer, default 0); unique(`user_id`,`usage_date`) ensures at most one row per account and usage date. The application supplies the Vietnam-local date. The composite unique index also serves lookups by `user_id`; no additional index is needed. This is separate from exam quota accounting and does not change exam quotas.

Heart restoration (DRAFT 2026-12-15), `2026_12_25_100000_add_heart_regeneration_columns_to_daily_heart_usages` (forward-only, empty `down()`): `restored_count` (unsigned tiny integer, default 0, hearts given back by restore sessions today, cap `vocabulary.hearts.restore.daily_cap`), `regen_count` (unsigned tiny integer, default 0, hearts already written back by time regeneration) and `regen_anchor_at` (timestamp null, UTC: when the next regenerated heart is counted from; null when nothing is missing). Deficit = `used_count - restored_count - regen_count`. Reads compute pending regeneration without writing; `PlanService::chargeHeart` and `restoreHeart` write it under the user row lock. Rows created before the migration have a null anchor, so a deficit of that day does not regenerate until the next charge (midnight refill is unaffected).

`2026_12_25_100100_add_purpose_to_game_sessions_table` (forward-only, empty `down()`): `game_sessions.purpose` string(16) default `NORMAL` (`NORMAL|HEART_RESTORE`), `need_correct` unsigned tiny integer null (pass mark of a restore session), `hearts_awarded` unsigned tiny integer default 0 (stored result of a restore session, 0 or 1); index (`user_id`,`purpose`,`status`). `source_kind` also accepts `MISTAKES` (string column, no schema change). No other table was added.

## 19. Schedule change time (DRAFT 2026-12-10)

Added by `2026_12_10_100000_add_schedule_changed_at` (forward-only, empty `down()`): `schedule_changed_at` timestamp null on `events`, `course_sessions`, `study_sessions` (after `ends_at`) and `exam_sets` (after `scheduled_end_at`). No index (read with the row).

- Meaning: the last time the item's start/end time was set or changed. Title and description edits do not touch it. It is also set when an item becomes visible late (see ADR-019). Readers use `schedule_changed_at ?? created_at`.
- Backfill: only `exam_sets` rows that had `scheduled_start_at`, set to `updated_at` (an exam set is created long before it is scheduled). This is an approximation, since `updated_at` may reflect a later non-schedule edit. All other rows stay null.
- Models cast it to datetime. It is not fillable; services set it with `forceFill()`.

## 20. PRACTICE mode renamed to SKILL_TEST (DRAFT 2026-12-08)

Product decision 2026-12-08: the test kinds are FULL_MOCK, SKILL_TEST (one whole skill) and PART_TEST; there is no practice kind. `2026_12_11_100000_rename_practice_mode_to_skill_test` is a data-only migration (no schema change; `SKILL_TEST` fits the string(16) columns) that rewrites every stored mode value in one transaction:

- `exam_sets.kind` and `exam_attempts.mode`: `PRACTICE` becomes `SKILL_TEST` (plain UPDATE).
- `exam_versions.allowed_modes` (list values) and `exam_versions.config` (object keys): rewritten in PHP, in chunks of 200, only on rows that mention `PRACTICE` (`JSON_CONTAINS` / `JSON_CONTAINS_PATH`). The `timer`, `audio` and `feedback` overrides of a renamed `PRACTICE` block are dropped so the timed SKILL_TEST defaults apply; other overrides are kept.
- Not rewritten: `exam_sections.config` and `exam_attempts.config_snapshot` are not keyed by mode (an existing attempt keeps the rules it started with, for example no deadline); `audit_logs.before/after` are history; `exam_versions.content_hash` of published versions keeps the fingerprint computed at publish (with the old mode name).
- `down()` performs the reverse rename (`SKILL_TEST` to `PRACTICE`). This is an exception to the forward-only convention, requested for this data rename. It cannot restore the dropped practice overrides, and is otherwise lossless only while no row mentions both values, which the application cannot produce.

## 21. User nickname (DRAFT 2026-12-08)

User decision 2026-12-08. Added by `2026_12_12_100000_add_nickname_to_users` (forward-only, empty `down()`): `users.nickname` string(60) null, after `name`. No index (read with the owner's row), no backfill.

- Meaning: the optional name the learner wants to be called; null = not set and clients fall back to `name`, which stays the full name given at sign-up.
- Written by `PATCH /me` and `POST /me/onboarding` (the "What should we call you?" answer) from validated, trimmed, tag-stripped input; an empty value is stored as null. The 60-character limit is enforced by validation as well as the column.
- `nickname` is mass assignable on `User` (like `name`). It is reset to null with the other onboarding answers when a Google sign-in claims an unverified local account.

## 22. Subscription plans and subscriptions (as built)

Added by `2026_12_14_100000_create_subscription_plans_and_subscriptions_tables` (forward-only). Plans and quotas are implemented; provider-backed checkout and billing are not.

| table | columns and constraints |
|---|---|
| `subscription_plans` | `id`, unique `code`, `tier`, `name`, nullable `billing_interval` (`MONTHLY`/`YEARLY`, null for FREE), `price_amount` (integer: USD cents or whole VND), `currency`, `status`, `display_order`, timestamps; index(`status`,`display_order`). |
| `subscriptions` | `id`, `user_id` cascade FK, `plan_id` restrict FK, `tier` snapshot, `status` (`ACTIVE`, `CANCELED`, `EXPIRED`), `current_period_start`, `current_period_end`, `cancel_at_period_end`, nullable `canceled_at`, nullable `provider` and `provider_ref`, timestamps; indexes for user/status/period end and status/period end; unique(`provider`,`provider_ref`). |

`FREE` is represented by a `subscription_plans` row and is not stored as a subscription. `PlanService` uses the highest current subscription tier when present and otherwise resolves the FREE plan; exam quota usage is derived from exam attempts, not purchase entitlements. Admin accounts resolve to PREMIUM by role. Provider-backed subscriptions are not created because checkout is disabled.

## 23. Payment transactions and refund requests (provider-neutral groundwork)

Added by `2026_12_16_100000_create_payment_transaction_tables` (forward-only). These records do not mean a payment succeeded: the checkout gateway currently returns `503 payment_provider_unavailable` and creates no transaction. A future adapter must verify provider notifications and atomically enforce idempotency.

| table | columns and constraints |
|---|---|
| `payment_transactions` | `id`, unique public ULID, `user_id` cascade FK, `subscription_plan_id` restrict FK, nullable `subscription_id` null FK, `provider`, `provider_method`, `status`, integer `amount`, `currency`, unique `merchant_order_id`, nullable `provider_transaction_id` (unique with provider), unique `idempotency_key`, nullable `checkout_url`, `expires_at`, `paid_at`, `refunded_amount` (default 0), timestamps; indexes on(`user_id`,`created_at`) and (`status`,`expires_at`). |
| `refund_requests` | `id`, unique public ULID, `payment_transaction_id` restrict FK, `user_id` cascade FK, nullable `requested_by` null FK, `source`, `status`, `reason`, `requested_amount`, nullable `approved_amount`, nullable `reviewed_by` null FK, `reviewed_at`, `admin_note`, nullable unique `provider_refund_reference`, `refunded_at`, timestamps; indexes on(`status`,`created_at`) and (`payment_transaction_id`,`status`). |

Customer payment/refund history is owner-scoped. Refund requests are serialized on the payment row, so duplicate pending requests and amounts above the refundable balance are rejected. Admin approval is required. Marking a refund complete only records an externally executed refund and reference; it does not call a provider or revoke current-period access. Manual subscriptions can be scheduled for cancellation through period end; provider-backed cancellation remains unavailable until an adapter is configured.

## XP and quests extension (DRAFT)

- Migration `2026_12_21_100000_add_show_aura_to_user_gamification_table`: `user_gamification.show_aura` boolean, default true.
- Migration `2026_12_22_100000_add_title_key_to_user_gamification_table`: `user_gamification.title_key` string(40), nullable (the worn achievement title; a badge key).
- `user_quests.period_key` holds the local day for daily quests and the local Monday for weekly quests.
- `xp_ledger.event_type` adds `EXAM` and `STREAK` (no column change). Dedupe keys: `exam:{attempt_public_id}`, `badge:{badge_key}`, `quest:{quest_key}:{period_key}`.

## 24. XP leaderboard (ADR-021)

Added by three forward-only migrations (empty `down()`): `2026_12_23_100000_add_leaderboard_columns`, `2026_12_23_100100_create_leaderboard_tables` and `2026_12_23_100200_backfill_leaderboard_ranked_xp` (data only). Numbers live in `config/vocabulary.php` (`leaderboard`). `week_start` is the Monday and `day_key` the date in the learning timezone.

### New columns

| table | column | type and default | meaning |
|---|---|---|---|
| `daily_activity` | `ranked_xp` | int unsigned, 0 | XP of the day that counts for ranking: XP received while the day was in the current week. `xp` is unchanged. |
| `daily_activity` | `ranked_at` | timestamp null | when `ranked_xp` last increased (tie break) |
| `user_gamification` | `ranked_xp_total` | bigint unsigned, 0 | sum of the daily ranked XP |
| `user_gamification` | `ranked_at` | timestamp null | when `ranked_xp_total` last increased |
| `user_gamification` | `leaderboard_key` | char(26) null, unique | random public key: 26 random characters of the ULID alphabet, no timestamp part. Rows created after the backfill start as null; the application must set it. |

Index `daily_activity(day_key, ranked_xp)`: day and week boards read all learners of a date or date range (the primary key starts with `user_id`). The all-time board has no index on `ranked_xp_total`.

### New tables (written with the query builder, no models)

| table | columns and constraints |
|---|---|
| `leaderboard_weeks` | `week_start` date PK, `closed_at` timestamp default current. A row means the week is closed. |
| `leaderboard_week_results` | `week_start`, `user_id` (cascade), `position` tinyint unsigned, `xp` int unsigned; PK(`week_start`,`user_id`), unique(`week_start`,`position`). No FK to `leaderboard_weeks`. |

### Backfill

- Recalculates from `xp_ledger`, per learner and `day_key`: the sum of `delta`; the total is the sum over days; `ranked_at` is the latest ledger `created_at`. Every existing `user_gamification` row gets a `leaderboard_key`. The backfill takes every ledger row of a day, including XP that was backdated into an earlier week (the current-week rule applies to new awards only).
- Writes only the new columns, inserts and deletes nothing, and is safe to run again. Works in chunks of 200 users, one transaction each, locking their `user_gamification` rows.
- XP awarded by code that does not yet write the ranked columns, after the backfill has passed that learner, is not counted. Deploy with the application in maintenance mode.


## 25. Sprint 10: Writing evaluation, AI consent and usage (DRAFT 2026-12-15)

Added by `2026_12_24_100000_add_writing_evaluation_columns` and `2026_12_24_100100_create_ai_evaluation_support_tables`. Forward-only, additive, empty `down()`. Design: `SCORING_AND_ANALYTICS.md` sections 4-7 (an evaluation is a `scoring_records` row; no `evaluation_tasks` table). No Speaking tables (Sprint 11 reuses these structures).

### Altered tables

| table | new columns |
|---|---|
| `attempt_answers` | `word_count` int unsigned null (server-computed for written answers; null otherwise). The essay text stays in `answer`. |
| `scoring_records` | `attempt_answer_id` FK attempt_answers null restrict (the written answer evaluated); `criteria` json null (criterion bands); `feedback` text null; `feedback_language` string(8) null (`en`/`vi`); `rubric_version` string(32) null; `provider` string(32) null and `model` string(64) null (AI source); `evaluator_id` FK users null restrict (ADMIN evaluator, EXAMINER source); `claimed_at` timestamp null (queue claim); `evaluation_status` string(16) null (AI job: PENDING/PROCESSING/COMPLETED/FAILED, enum `EvaluationStatus`); `evaluation_attempts` tinyint unsigned default 0; `error_code` string(64) null (machine code only) |

Estimated versus verified is the existing `status` (ESTIMATED = AI, VERIFIED = examiner); no new label column. `band` already exists. Index added: `scoring_records(status, skill)` for the admin queue (PENDING per skill). Not stored anywhere on the record: essay text, prompt, raw model output.

### New tables

| table | columns and constraints |
|---|---|
| `examiner_feedback` | `scoring_record_id` FK restrict, `examiner_id` FK users restrict, `comment` text, `annotations` json null, timestamps. Examiner actions are audited through `audit_logs` (no new audit table). |
| `ai_consents` | `user_id` FK cascade, `version` string(16), `consented_at` timestamp, timestamps; unique(`user_id`, `version`). Consent is current when a row exists for the current disclosure version. |
| `ai_usage_counters` | `user_id` FK cascade, `period` string(7) `YYYY-MM` UTC, `request_count` int unsigned default 0, timestamps; unique(`user_id`, `period`) (atomic upsert target, per-user limit); index(`period`) (monthly total for the cost cap). Short-window rate limiting uses the cache, not this table. |

### Integrity notes

- `scoring_records` stays append-only in application logic; `evaluation_status`, attempts and error code are the only mutable job fields on an AI record besides the result fields filled at completion.
- Deviation from section 6 of the scoring doc: `feedback` is text plus `feedback_language` (one language per evaluation) instead of a `{en, vi}` JSON; `ai_meta` is replaced by `provider`, `model`, `rubric_version`.
- A written answer evaluated twice yields two records (retry/requeue or supersede chain); no unique(`attempt_answer_id`) is imposed.

## 26. Admin-editable runtime settings: `app_settings` (2026-12-15)

Added by `2026_12_24_100200_create_app_settings_table`. Forward-only, additive, empty `down()`. First use: AI resources (Writing evaluation) configured by an admin instead of `.env`.

| column | notes |
|---|---|
| `key` | string(100) unique, namespaced. Global: `ai.enabled`, `ai.active_provider`, `ai.monthly_user_limit`, `ai.monthly_global_cap`, `ai.rate_per_minute`. Per provider (`gemini`, `openai`, `anthropic`, `openai_compatible`): `ai.<provider>.api_keys` (secret; Laravel `Crypt` ciphertext of a JSON list `[{"id": uuid, "value": key}]`, max 10 keys, one row per provider; deleted when the last key is removed), `ai.<provider>.model`, `ai.<provider>.base_url` (only `openai_compatible`). Obsolete rows left by earlier versions (`ai.fallback_provider`, `ai.timeout`, `ai.connect_timeout`, `ai.gemini_timeout`, `ai.gemini_connect_timeout`) are ignored and harmless; no migration deletes them. Legacy keys still read when the new one is absent (no data migration): `ai.provider`, `ai.<provider>.api_key` and `ai.gemini_api_key` (a single key, treated as the first key of the list with an id derived from the key), `ai.gemini_model`; the first key add/remove moves the single key into `ai.<provider>.api_keys` and deletes the old rows; saving or resetting a field deletes its legacy row |
| `value` | text null; plain string, or Laravel `Crypt` ciphertext (APP_KEY) when `is_secret` |
| `is_secret` | boolean default false |
| `updated_by` | FK users null, null on delete |
| timestamps | |

A row overrides the config/`.env` default; no row means the default applies. Secrets are encrypted at rest, hidden from serialization and never written to `audit_logs`. Distinct from `website_settings` (public site content). If APP_KEY is rotated, a stored secret becomes unreadable and is treated as not set.

## 27. Vocabulary types and packs (DRAFT 2026-12-19, PO approved the defaults)

Design: `docs/architecture/VOCABULARY_GROUPS_AND_PACKS.md`. Hierarchy: type (`vocab_groups`) > pack (`vocab_packs`) > station (system `vocab_decks` row with `pack_id` and `topic_id`) > words (`vocab_deck_words`). Topics (`vocab_topics`) are reusable; a station holds that pack's own word subset for the topic. Packs are not decks. Added by `2026_12_31_100000_create_vocab_groups_and_packs` (schema) and `2026_12_31_100100_backfill_vocab_groups_and_ielts_packs` (data); both forward-only with an empty `down()`; nothing existing is dropped or rewritten.

| table | notes |
|---|---|
| `vocab_groups` | `slug` string(40) unique (`ielts`, `toeic`, `conversation`); `name_en`/`name_vi` string(80); `lead_en`/`lead_vi` string(160) null; `art` string(24) default `generic` (picture key: `ielts`, `toeic`, `talk`, `generic`); `visible` bool default 1; `position` smallint; timestamps. No delete: hide with `visible` |
| `vocab_packs` | `public_id` string(26) ULID unique; `group_id` FK `vocab_groups` restrict; `slug` string(60); `name_en`/`name_vi` string(100); `description_en`/`description_vi` string(255) null; `difficulty` tinyint (1 to 5 by rule, not a check constraint); `range_label` string(40) null; `target_words` smallint null (planned size; real size comes from the stations); `art` string(24) null (default from the type); `status` string(16) default DRAFT (`PackStatus`: DRAFT, PUBLISHED, ARCHIVED); `position` smallint; timestamps. unique(`group_id`,`slug`); index(`group_id`,`status`,`position`) for the picker (a type's published packs in order) |
| `vocab_decks` (+2 columns) | `pack_id` FK `vocab_packs` restrict, null for learner decks; `title_vi` string(120) null (pack-level Vietnamese label; the label falls back to the topic names). unique(`pack_id`,`topic_id`): a topic is one station per pack (NULL `pack_id` of learner decks never collides). index(`pack_id`,`status`,`position`) orders the stations of a pack on the map |

Data step (`backfill_vocab_groups_and_ielts_packs`, idempotent): inserts the types IELTS, TOEIC, Conversation (only when the slug is missing); the three IELTS packs `basic`, `fundamental`, `advanced` (range labels 3.0-4.5, 5.0-6.0, 6.5-8.0, difficulty 1 to 3, PUBLISHED); sets `pack_id` on system decks without a pack by `ielts_level` (null counts as FUNDAMENTAL, as the roadmap does). Topics, decks (ids kept), words, `vocab_deck_steps` and `user_words` are not changed, so learner progress stays. A second run changes nothing. Risk: if two system decks ever shared (topic, level) the unique key would make the backfill fail loudly; the service's `firstOrCreate` prevents it.

`VocabularyPackSeeder` (run on its own, not part of `DatabaseSeeder`): skeletons only, all DRAFT, no words. Conversation packs `starter-50`, `basic-100`, `basic-200`, `everyday-300`, `everyday-500`, `common-1000` with 5, 8, 12, 15, 20, 30 stations; TOEIC packs `core-200`, `core-500`, `core-1000` with 10, 20, 30 stations; 30 reusable Conversation topics (positions 101 to 130) and 30 business topics (slugs `biz-*`, positions 201 to 230); a pack takes the first N topics of its type's list; station decks are system decks (owner null, `ielts_level` null, status DRAFT, title and `title_vi` from the topic, position 1..N).

Rules left to the services (not constraints): a word is in at most one station per pack; a visible station needs a PUBLISHED pack, a PUBLISHED deck and at least one visible word; `vocab_word_topic` is not authoritative for pack membership. Admin semantics (PackService, no schema change): a station removed from a pack is its deck with `status` ARCHIVED (words and `vocab_deck_steps` kept; adding the topic again restores it, which is why the unique key never blocks); a pack is archived through `vocab_packs.status`; publishing a pack sets its active stations to PUBLISHED; a topic can be deleted only when no system deck (any status) uses it; words created in the pack editor have no `vocab_word_topic` row and null `band_min/max`. Models: `VocabGroup`, `VocabPack` (relations `group`, `decks`/`stations`), `VocabDeck::pack()`; factories `VocabGroupFactory`, `VocabPackFactory`. Tests: `tests/Feature/Vocabulary/VocabularyPackSchemaTest.php`.

## 28. Sellable exam bundles (DRAFT 2026-12-20)

Design: `docs/architecture/EXAM_BUNDLES.md` (DRAFT; PO decisions below override it where different). Added by `2027_01_01_100000_create_exam_bundles_tables` and `2027_01_01_100100_add_bundle_columns_to_existing_tables` (forward-only, empty `down()`, no data backfill). Bundles are sold alongside subscriptions; an admin picks existing exam sets (any kind) into a bundle; price 0 is a free trial bundle claimed without payment; `validity_days` is required (no lifetime option); access is "all current tests in the list". Admin may add and remove sets and edit every field at any time.

| table | columns and constraints |
|---|---|
| `exam_bundles` | `id`, unique `public_id` (ULID), unique `slug` string(160), `title_en`/`title_vi` string(190), `description_en`/`description_vi` text null, `thumbnail_path` string(255) null, `price_amount` unsigned bigint (minor units, ADR-004; same name and type as `subscription_plans.price_amount`; 0 = trial), `currency` char(3), `validity_days` unsigned smallint NOT NULL (>= 1 by service rule), `status` string(16) default `DRAFT` (`BundleStatus`: DRAFT, PUBLISHED, ARCHIVED), `position` unsigned int default 0, `created_at`, `updated_at`. index(`status`,`position`) for the shop list. |
| `exam_bundle_items` | `id`, `exam_bundle_id` restrict FK, `exam_set_id` restrict FK, `position` smallint default 0, `added_at` timestamp (default now), `removed_at` timestamp null. No `created_at`/`updated_at` (`added_at`/`removed_at` are the history). unique(`exam_bundle_id`,`exam_set_id`); index(`exam_set_id`,`exam_bundle_id`) for the access check and "bundles containing this set". |
| `exam_bundle_grants` | `id`, `user_id` cascade FK, `exam_bundle_id` restrict FK, `source` string(16) (`GrantSource`: PURCHASE, TRIAL, ADMIN), `payment_transaction_id` nullable restrict FK, unique (webhook idempotency; NULLs repeat), `starts_at` NOT NULL, `expires_at` NOT NULL (= `starts_at` + the bundle's `validity_days` at grant time), `revoked_at` null, timestamps. index(`user_id`,`exam_bundle_id`,`expires_at`) (user's active grants and the "already owns" check; `revoked_at` filtered on the few rows found); index(`expires_at`) (expiry sweeps and reminders). |

Altered tables:

| table | change |
|---|---|
| `exam_sets` | `sale_only` boolean NOT NULL default false (a sale-only set can be started only through an active grant; admins pass). |
| `exam_attempts` | `bundle_grant_id` nullable FK `exam_bundle_grants`, `ON DELETE SET NULL`, auto-indexed. Set when the attempt was started through a grant (excluded from monthly quota counts by the service). |
| `payment_transactions` | `subscription_plan_id` now NULLABLE (was NOT NULL; restrict FK unchanged; `change()` only alters nullability, existing rows untouched). New nullable `exam_bundle_id` restrict FK. The service must set exactly one of the two (not a DB check). |

### Editing rules and the grant access rule (backend must implement exactly this)

- Price, currency, `validity_days`, titles, descriptions, status and items can be edited at any time. Editing price or validity affects only FUTURE grants: each grant stores its own `starts_at`/`expires_at` and no price snapshot is needed on the grant (the money lives in `payment_transactions.amount`).
- ARCHIVED hides the bundle from the shop; existing grants keep working. Hard delete of a bundle with items or grants is blocked by the restrict FKs.
- Removing a set sets `exam_bundle_items.removed_at` and keeps the row. Re-adding the same set clears `removed_at` on the SAME row and keeps the original `added_at` (never insert a duplicate; the unique key would refuse it). Appending a new set inserts a row with `added_at = now`.
- New buyers receive the current list: items with `removed_at IS NULL`.
- A grant G gives access to set S when G is usable (`revoked_at IS NULL AND starts_at <= now AND expires_at > now`), the bundle has an item I for S, and:
  `I.removed_at IS NULL OR I.added_at <= G.starts_at`
  Meaning: sets still in the list (including ones appended after the grant) are accessible; a set removed later stays accessible to every grant that was created after it was first added (it was in the bundle when bought); a set added after the grant and then removed again is lost (never bought). A learner never loses a set they had at grant time because of a removal.
- Known edge case, accepted: if a set is removed, a grant is created during the removal window, and the set is re-added and removed again, that grant keeps the set (`added_at` is not reset on re-add). Resetting `added_at` would instead cost old buyers a set they paid for; extra access in a rare case was chosen over lost access.
- Suggested query shape (set ids of a page): join `exam_bundle_grants g` to `exam_bundle_items i` on `i.exam_bundle_id = g.exam_bundle_id` where `g.user_id = ?`, usable, `i.exam_set_id IN (?)`, and `(i.removed_at IS NULL OR i.added_at <= g.starts_at)`.

Models: `ExamBundle` (scope `published`, relations `items`, `currentItems`, `grants`, `isTrial()`), `ExamBundleItem` (scope `current`, no timestamps), `ExamBundleGrant` (scope `active()`, relations `user`, `bundle`, `paymentTransaction`); enums `BundleStatus`, `GrantSource`; factories `ExamBundleFactory` (states `published`, `trial`), `ExamBundleItemFactory` (`removed`), `ExamBundleGrantFactory` (`expired`, `revoked`). Tests: `tests/Feature/ExamBundleSchemaTest.php`.

Service notes (backend, 2026-12-20): `BundleAccessService` implements the access rule above (`grantFor`, `ownedSetIds`), one TRIAL grant per user and bundle is enforced by the service under the user row lock (no unique index), and `PlanService` excludes `exam_attempts.bundle_grant_id IS NOT NULL` from used/open quota counts.

Not created (not required): lifetime/NULL validity, original (strike-through) price, grant price snapshot, `created_by`, revoke reason, soft delete, a grant public id.
