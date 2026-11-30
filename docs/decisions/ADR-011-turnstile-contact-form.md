# ADR-011: Cloudflare Turnstile Robot Check on the Contact Form

Status: Accepted (user decision, 2026-11-30).

## Context
The overview page gets a "Get advice today" contact panel. It posts to the existing `POST /api/v1/contact`, as the contact page form does. The user asked for a robot check. Today the endpoint has two protections, a hidden honeypot field (`website`) and the `contact` rate limit. There is no CAPTCHA. ADR-009 requires approval for new third-party dependencies and services.

## Decision
- Use **Cloudflare Turnstile** as the robot check on both contact forms (overview panel and contact page). Both post to the same endpoint.
- **Frontend:** a small in-house `Turnstile` component loads `https://challenges.cloudflare.com/turnstile/v0/api.js` at runtime. No npm package is added. It renders the widget with `VITE_TURNSTILE_SITE_KEY` and sends the token as `turnstile_token`. If no site key is configured, the widget is not rendered.
- **Backend:**
  - When `TURNSTILE_SECRET_KEY` is configured (`config/services.php`), `turnstile_token` is required.
  - It is verified server-side against Cloudflare `siteverify` with the secret, the token and the client IP, with a short timeout and no retries.
  - A missing or invalid token returns 422.
  - A network or Cloudflare failure **fails closed**: it returns 422 and is logged without the token or personal data.
- The honeypot and rate limit stay in place.
- **Production must set both keys.** Without the secret, the server does not require a token. That mode is only for local development and automated tests (which use `Http::fake`).

## Alternatives Considered
- **In-house checkbox plus minimum fill time.** No third party, but it only stops trivial bots.
- **Google reCAPTCHA.** Widely known, but it shares more visitor data with Google and can show image puzzles.

## Consequences
- **New third-party service.** The visitor's browser loads a Cloudflare script, and the server sends the token and the client IP to Cloudflare. The privacy policy should mention this. The content security policy, once added (ISSUE-014), must allow `challenges.cloudflare.com` for scripts and frames.
- **Operations must manage two keys:** a public site key in the frontend build and a secret key on the server. Cloudflare publishes always-pass test keys for development.
- **Outage effect:** if Cloudflare is unreachable, contact messages are rejected until it recovers (fail closed).
