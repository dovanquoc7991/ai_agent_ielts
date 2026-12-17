# User Management

Status: DRAFT

## Current Implementation (verified 2026-11-29)

- Authentication: register, login, logout, email verification (signed links), forgot/reset password, session list and revoke (`/api/v1/me/sessions`), password change. Sanctum cookie sessions (ADR-002).
- Roles: `CUSTOMER` and `ADMIN`. Admins manage users (search, suspend, change role). The last active admin cannot be demoted or suspended. A suspended account is logged out by the `account.active` middleware.
- Profile: name, phone and `locale` (stored, unused). There are no learning goals, target band or learning preferences.
- Preferences: the theme is stored per browser only. No language or notification preferences exist.
- Authorization: server-side role middleware, the `admin-access` gate and owner-scoped policies.

## Authentication

Proposed capabilities:
- Registration.
- Login and logout.
- Password recovery.
- Email verification.
- Session management.
- Secure account recovery.

## User Profile

- Personal profile.
- Learning goals.
- IELTS target band.
- Learning preferences.
- Activity and progress access.

## Preferences

- UI language: English or Vietnamese.
- Theme: Light, Dark or System.
- Notification preferences.
- Learning preferences.

## Security

- Server-side authorization.
- Secure session handling.
- Account ownership checks.
- Sensitive account change verification.

## Open Questions

- Social login.
- Multi-factor authentication.
- Account deletion.
- Guest access.
- Teacher and tutor roles (an `ADMIN` role already exists).

### Phase 1 assumptions awaiting business confirmation

- B6: Rate limits (global 60/min per IP, 240/min per signed-in user; login 5 failures/min; register 5/min and 10/hour; contact 5/hour; checkout 10/min).
- B7: Password policy of 10–72 characters with upper case, lower case and a number; verification and reset links valid for 60 minutes.
- B8: Register reveals that an email exists (422), mitigated by throttling.
- B9: Admins are created only by seeding; roles change only through a re-authenticated admin endpoint.
- B10: Logo upload accepts PNG, JPEG or WebP up to 2048 KB; SVG is refused.
- B11: Contact messages notify `MAIL_SUPPORT_ADDRESS`, else the public contact email.
