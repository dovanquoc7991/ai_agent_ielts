# ADR-006: Payment Providers (Manual and Test)

Status: Accepted (user-approved 2026-11-28, decision #9; migrated 2026-11-29)

## Decision
- No real payment gateway in Phase 1.
- A `PaymentProvider` interface (`app/Services/Payments`) with `manual` (bank transfer; admin confirms) and `test` (clearly labelled; blocked when `APP_ENV=production`).
- Entitlements are granted only after trusted server-side confirmation, inside one database transaction with row locks (`PaymentConfirmationService`).
- Webhooks are HMAC-signed with a timestamp window and deduplicated by a unique (provider, event_id) ledger.
- Test-provider payments never count as revenue. Never invent credentials.

## Consequences
A real gateway requires owner credentials and a new ADR. Known risk: the test-provider guard checks only `APP_ENV=production` (SEC-02 in `.claude/context/knowledge/KNOWN_ISSUES.md`).
