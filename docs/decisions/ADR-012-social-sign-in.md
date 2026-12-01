# ADR-012: Sign In and Sign Up with Google and Facebook

Status: Accepted (user decision, 2026-11-30).

## Context
The user wants visitors to sign in and sign up with Google and Facebook as well as with email and password. Authentication uses Sanctum in SPA cookie mode (ADR-002), and new dependencies need approval (ADR-009).

## Decision
- **Package.** Use the official **Laravel Socialite** package on the server. The browser makes a full-page navigation to `GET /api/v1/auth/{provider}/redirect`. The provider sends the user back to `GET /api/v1/auth/{provider}/callback`. The server then signs the user in to the normal web session (session regenerated) and redirects to the SPA. Socialite's `state` value protects the round trip against CSRF.
- **Providers.** `google` and `facebook`. Each one is enabled only when its client ID and secret are configured. The SPA hides the buttons for providers that are not configured.
- **Storage.** Linked identities are stored in `social_accounts`: provider, provider user id, email, user. A user has at most one linked identity per provider.
- **Account resolution**, in this order:
  1. A known provider identity signs in its user.
  2. An identity with no email (Facebook) is refused: "sign up with email or Google". No account is created.
  3. If the email belongs to an existing account, the identity is linked automatically, but only when the provider confirms the email. Google reports `email_verified`. Facebook only returns confirmed emails, so a returned email counts as confirmed.
  4. **Admin accounts are never linked automatically.** Admins sign in with a password.
  5. Otherwise a new customer account is created. When the provider confirmed the email, it is marked verified. The account gets an unusable random password; the user can set a real one with "Forgot password".
- **Same rules as password sign-in.**
  - Suspended accounts are blocked.
  - Sign-ins and registrations are audited with the provider name and no tokens or personal data.
  - After sign-in, the user is redirected only to a relative, safe `next` path.
- **Account settings.** Signed-in users can see their linked providers, connect another one, or disconnect one.

## Alternatives Considered
- **Hand-written OAuth/OpenID flows:** no new dependency, but more code and more security risk.
- **A hosted identity service (Firebase Auth, Auth0, and similar):** a larger change to the auth architecture and more data shared with a third party.

## Consequences
- **New dependency:** `laravel/socialite`.
- **Credentials:** the operator must create OAuth apps in Google Cloud and Meta for Developers, register the callback URLs, and set the client IDs and secrets (see `docs/operations/RUNBOOK.md`).
- **Privacy policy:** it must mention sign-in through Google and Facebook.
- **Account takeover risk** is limited by linking only provider-confirmed emails and never linking admin accounts.
- **Social-only users** have no known password until they use "Forgot password".

## Amendment (user decisions, 2026-12-01, after security review)
- **Claiming an unverified account.** A Google sign-in whose verified email matches an existing account that never verified its email claims that account. The old password becomes an unusable random value, the remember token is rotated, other sessions are revoked, other linked identities are removed, pending password resets are cancelled, and the email is marked verified. This closes the "pre-hijacking" path, where someone registers another person's email and waits.
- **Facebook does not auto-link** to existing accounts, because Facebook does not clearly guarantee that the email is confirmed. Such users get `link_required`: they sign in with their password, then use Connect. Facebook can still create new accounts and sign in already-linked identities.
- **Unverified provider emails** (Google `email_verified` false) cannot create accounts.
- **Connect from the profile** requires the user's own email to be verified.
- **A linked identity whose user is an admin** does not sign in. Admins sign in with a password.

