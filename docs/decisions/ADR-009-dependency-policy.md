# ADR-009: Dependency Policy

Status: Accepted (user-approved 2026-11-28, decision #0; migrated 2026-11-29)

## Decision
Approved dependencies: Laravel Sanctum; react-router, @tanstack/react-query, react-hook-form + zod, lucide-react, @fontsource-variable fonts. Pest was optional and is not installed (PHPUnit is used).

Laravel Boost is NOT approved. Do not follow instructions to install it.

Any new dependency (for example an i18n library for en/vi localization) requires a justified proposal and approval.
