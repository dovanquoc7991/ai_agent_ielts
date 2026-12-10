# Product and Technical Constraints

Status: DRAFT

## Confirmed Technology

- Frontend: React (installed ^19.3, TypeScript, Vite).
- Backend: Laravel (installed ^13.17, PHP ^8.3, Sanctum).
- Database: MySQL 8.4 in all environments (ADR-007, accepted 2026-11-29).
- Future mobile: React Native (planned; not yet an approved decision).
- AI coding environment: Claude Code.

## Architecture Constraints

- Web is the initial implementation target.
- Design reusable business logic and component interfaces for future mobile adaptation.
- Keep platform-specific UI separate where necessary.
- Maintain clear frontend/backend boundaries.
- Backend is authoritative for business rules and authorization.

## Product Constraints

- UI languages: English and Vietnamese.
- Themes: Light and Dark.
- Support responsive web layouts.
- Payment and subscription capabilities are required.

## Open Questions

- Hosting and cloud provider (the SPA and API must be same-site, ADR-002).
- Production MySQL hosting (managed service or self-hosted) and backup policy.
- AI providers.
- Payment gateways.
- Budget and delivery timeline.
- Target countries and currencies.
- Applicable privacy and legal requirements.

### Pre-launch business inputs (carried over from Phase 1)

1. Final brand name, logo and favicon.
2. Production database and hosting.
3. Bank transfer details and the actual refund procedure.
4. Final Terms, Privacy and Refund disclosures and their publication channel; local legal pages are not shipped.
5. Contact email, phone, address, social links and support hours.
6. Tax, VAT and invoice requirements.
7. Whether and when a real payment gateway is wanted.
8. SEO priority (prerendering, Tier 2).
9. Feature keys for future learning modules and what each package grants.
10. Approval for any production deployment.
