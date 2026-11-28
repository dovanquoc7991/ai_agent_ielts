# Auth and Customer Account Spec (S3-1)

Status: ready for S3-3 (FE). Builds on `tokens.md`, `components.md`, `pages-public.md`, `UI_UX_GUIDELINES.md` 9.6/9.7 and the code in `frontend/src` as of Sprint 2 (`Button`, `fields.tsx`, `Alert`, `Card`, `DataTable`, `Menu`, `Modal`/`ConfirmDialog`, `Skeleton`, `EmptyState`, `ErrorState`, `Badge`/`StatusChip`, `Toast`, `DashboardLayout`, `Header`, `RequireAuth`, `authState.ts`).
Decisions applied: #10 (email verification required before checkout, not before browsing, toggle), #11 (checkout needs an account; guest cart merges at login), #12 (cancel own Pending order, S4), #17 (no PDF invoices), #21 (Sanctum SPA cookie mode, `/api/v1`), #2 (single currency, minor units), #5/#6 (hybrid expiry, stacking and queueing).
Scope: customer-facing only. No admin screens (Sprint 5). Order detail page and cart/checkout are Sprint 4 and only linked from here.

Copy rules from `pages-public.md` 1.2 apply: sentence case, no exclamation marks, no promises about timings the backend has not stated, never invent data.

---

## 0. Findings in the current code (what this spec changes)

1. `LoginPage` and `RegisterPage` are stubs inside `PublicLayout` (full marketing header and footer). Auth screens move to a dedicated `AuthLayout` (section 2). `/login`, `/register` stay as paths; add `/forgot-password`, `/reset-password`, `/verify-email`, `/verify-email/confirm`.
2. `Header` always renders "Log in" and "Register" and the mobile menu likewise. It needs guest, loading and signed-in states and a user menu (section 8).
3. `DashboardLayout` topbar only has Brand, optional Admin badge and the theme toggle. There is no user menu and no Log out. Add them (section 9.2). `components.md` 13 already specifies a sidebar user card at >= 1280px; it was not built.
4. `RequireAuth` already redirects with `?next=` using `pathname + search`. Keep; the validation on the receiving side is specified in section 7.
5. `DashboardSectionPage` is one stub for all five sections; replace with five pages (section 10 on).
6. Not present in the UI kit and needed here: `FormErrorSummary` (specified in `components.md` 2 but not exported), `Tabs`, `Meter` (remaining tests), `PasswordStrength`, `Avatar`, `RelativeTime`, `CopyButton`, `AuthLayout`. Section 11 defines them. StatusChip needs extra statuses (section 11.8).
7. Existing `PasswordField` already has the show/hide toggle (`aria-pressed`, labels "Show password"/"Hide password") and `autoComplete` default `current-password`. Reuse; pass `autoComplete="new-password"` for new passwords.

---

## 1. Routes

| Path | Page | Guard | Layout |
|---|---|---|---|
| `/login` | Login | guest only (signed-in users redirect to `next` or default home) | `AuthLayout` |
| `/register` | Register | guest only | `AuthLayout` |
| `/forgot-password` | Forgot password | guest only | `AuthLayout` |
| `/reset-password?token=&email=` | Reset password | none (works signed in or out) | `AuthLayout` |
| `/verify-email` | Verify email: pending notice | `RequireAuth` | `AuthLayout` |
| `/verify-email/confirm?id=&hash=&expires=&signature=` | Verify email: result | none (see open question 3) | `AuthLayout` |
| `/dashboard` | Overview | `RequireAuth` | `DashboardLayout` |
| `/dashboard/packages` | My packages | `RequireAuth` | `DashboardLayout` |
| `/dashboard/orders` | Order history | `RequireAuth` | `DashboardLayout` |
| `/dashboard/payments` | Payment history | `RequireAuth` | `DashboardLayout` |
| `/dashboard/profile` | Profile settings | `RequireAuth` | `DashboardLayout` |

All auth pages: `<Seo noindex>`. Titles: "Log in", "Create account", "Reset your password", "Choose a new password", "Verify your email". Dashboard pages: `noindex`, `canonicalPath={false}` (as the stub does today).

Default landing after login when no valid `next`: CUSTOMER `/dashboard`, ADMIN `/admin` (UI convenience only, the server enforces authorization). Until Sprint 5 ships `/admin`, ADMIN also lands on `/dashboard` (FE: if `/admin` route not registered, fall back).

---

## 2. Auth page layout (`AuthLayout`, `AuthCard`)

`AuthLayout` replaces `PublicLayout` for auth routes: minimal chrome so the form is the only goal.
- Top bar (56px, no scroll effect): `Brand` left (links to `/`), `ThemeToggle variant="cycle"` right. No nav links, no footer. Skip link first ("Skip to main content" targets `#main`; reuse the existing one from `RootLayout`).
- Below the form (inside `main`): a quiet line with legal links "Terms" / "Privacy" (`--fs-sm`, `--text-muted`, 44px targets) so the registration terms are reachable on every auth screen.
- `<main id="main" tabIndex={-1}>`; `useRouteFocus` moves focus to the `h1` of the page on navigation between auth screens (the `h1` gets `tabIndex={-1}`).

### 2.1 Layout per breakpoint

Mobile (< 640px, design width 375): single column, no side art.
```
375px
+-----------------------------------+
| [Brand]                    [theme]|  56px bar
+-----------------------------------+
|  Log in                      h1   |  --fs-h2 on mobile
|  Welcome back. Enter your details.|  --text-muted
|                                   |
|  [ Alert (when error)           ] |
|  Email                            |
|  [______________________________] |  44px
|  Password                         |
|  [____________________] [eye]     |
|  Forgot password?          (link) |  right aligned, 44px target
|  [        Log in (full)         ] |
|  --------------------------------|
|  New here? Create an account      |
|  Terms  Privacy                   |
+-----------------------------------+
```
Padding `--gutter` (16px), form block max-width 100%, vertical start 24px under the bar, no card chrome (transparent, no border) to save space.

Tablet (640-1023, design width 768): single column, centered `AuthCard`.
```
768px
+-------------------------------------------------+
| [Brand]                                  [theme]|
+-------------------------------------------------+
|                                                 |
|            +-------------------------+          |
|            | Log in                  |          |
|            | Welcome back...         |          |
|            | Email [_______________] |          |
|            | Password [__________][o]|          |
|            | Forgot password?        |          |
|            | [      Log in         ] |          |
|            | New here? Create account|          |
|            +-------------------------+          |
|                Terms  Privacy                   |
+-------------------------------------------------+
```
`AuthCard`: `Card variant="default" padding="lg"` (24px), max-width `--auth-card-w` (420px), `--shadow-md` light, 1px ring in dark (token behaviour), margin-top 48px.

Desktop (>= 1024, design width 1280): split.
```
1280px
+------------------------------+----------------------------------+
| aurora panel (5/12)          |  [Brand? no]              [theme]|
|  Brand (white)               |                                  |
|                              |        +--------------------+    |
|   Ruler/band-scale art       |        | Log in             |    |
|   (decorative, aria-hidden)  |        | ...                |    |
|                              |        +--------------------+    |
|  One line value statement    |          Terms  Privacy          |
+------------------------------+----------------------------------+
```
- Left panel 5/12 width, `--grad-aurora` background, full height (`100dvh`), `position: sticky`. White text only. Contains: Brand (white variant), reuse `BandScaleArt` from `features/home` at reduced size (decorative, `aria-hidden`), and one line from settings: `site_tagline` (hide the line if empty; never invent a value statement). The panel is `aria-hidden` for the art only; the tagline is real text.
- Right column: form card centered vertically (min-height `calc(100dvh - 56px)`), the top bar here contains only ThemeToggle right (Brand lives in the panel).
- Panel is purely decorative: nothing in it is required to complete the task. It is removed (not just hidden) below 1024px.

Landscape phone / short viewports: layout never vertically centers when the form is taller than the viewport (use `margin-block: auto` in a flex column with `min-height`, not `height`).

### 2.2 `AuthCard` anatomy
`h1` (`--fs-h2`), optional subtitle `p` (`--text-muted`), optional `Alert`/`FormErrorSummary` slot, `<form noValidate>`, secondary link row. Form fields use a 16px vertical gap (`--space-4`); submit `Button size="lg" fullWidth` (52px).

---

## 3. Shared form behavior (all auth and profile forms)

Stack: `react-hook-form` + `zod` (approved). Components: `TextField`, `PasswordField`, `Checkbox`, `Button`, `Alert`, `FormErrorSummary`.

1. `noValidate` on every form. Validate on blur, then on change after the first error (`mode: 'onTouched'`, `reValidateMode: 'onChange'`).
2. Submit while invalid: do not call the API; focus the first invalid field (not the summary) when there is exactly one error; with 2+ errors render `FormErrorSummary` (`role="alert"`, `tabIndex={-1}`, title "Please fix the following", links to fields) and move focus to it. This matches `components.md` 2.
3. Submitting: submit button `loading` (spinner, `aria-busy`, ignores clicks), all inputs `readOnly` (not `disabled`, so focus and SR position are kept), links stay active. Never clear inputs on error, including passwords.
4. Server 422: map `errors.<field>[0]` to the matching field `error` (first message only, shown inline). Unknown field keys (not rendered) go into the form-level `Alert`. After mapping, focus the first field with an error; if 2+, summary.
5. Form-level errors (credentials, 429, 5xx, network) render as `Alert tone="error"` at the top of the form, `role="alert"` (so it is announced when inserted), `tabIndex={-1}`, and receive focus. Only one form-level alert at a time; it is replaced, not stacked.
6. Success states that replace the form (forgot, verify) set focus to the new `h1`/panel heading (`tabIndex={-1}`) and the panel is `role="status"`.
7. Trim email and name on submit (`.trim()`), lowercase email only for sending, never alter the password.
8. Double-submit protection: disable re-submit while pending; a second Enter key press is ignored.
9. Network error (fetch rejects, no response): form-level Alert "We couldn't reach the server. Check your connection and try again." Offline: same message (the global offline banner is out of scope).
10. 419 (`csrf_token_mismatch`): FE silently calls `GET /sanctum/csrf-cookie` and retries the request once; if it fails again show the generic error (5xx copy).
11. Request id: on 5xx, the Alert has a muted line "Reference: {request_id}" (`--font-mono`, `--fs-xs`) when the envelope carries one.

### 3.1 Error mapping (single source of truth)

| Situation | Where | Copy |
|---|---|---|
| 422 any field | inline under field | server message for that field (first) |
| 422 on login with credentials failure (or 401 with `code: unauthenticated`, or any non-field credential error) | form-level Alert, NO field highlighted | "Email or password is incorrect." |
| 429 `rate_limited` | form-level Alert + submit locked (see 3.2) | "Too many attempts. Try again in {time}." |
| 5xx `server_error` | form-level Alert | "Something went wrong on our side. Please try again." + reference line |
| network failure | form-level Alert | "We couldn't reach the server. Check your connection and try again." |
| 403 `forbidden` on auth endpoints (suspended user) | form-level Alert | "This account can't be used right now. Contact support." and link to `/contact` |
| 401 on a protected API call while signed in (session expired) | Modal (section 7.3) | see there |

No user enumeration rules (hard requirements):
- Login: the same message and the same visual result for unknown email, wrong password and suspended-credentials-match-failure. Never say "no account with this email" or "wrong password". Field `aria-invalid` is NOT set for credential errors. Do not show different timing/animation. If the backend returns `errors.email` with a credential message, the FE must discard the text and use the fixed copy above.
- Forgot password: always the neutral success panel (section 5) when the API answers 2xx. The panel never states whether the address exists. Only a malformed email (422 format) and 429 show an error.
- Register: duplicate email necessarily reveals existence (see open question 2). Default copy: "An account with this email already exists. Log in or reset your password." with links. Throttling (429) limits probing.
- Resend verification and reset flows never echo the address as "found".

### 3.2 Throttle (429) handling

- Read `Retry-After` (seconds, exposed via CORS per contract). Compute `until = now + seconds`.
- Alert copy: "Too many attempts. Try again in {m} minutes." when >= 60s (round up: "about 2 minutes"), "{n} seconds" below 60s. Example: "Too many attempts. Try again in 42 seconds."
- If `Retry-After` is missing: "Too many attempts. Please wait a few minutes and try again."
- Submit button becomes `disabled` (`aria-disabled` with its label unchanged) until `until`, with a visible mm:ss countdown inside the Alert body, a `<time>`-like text that is `aria-hidden` (do not announce every tick). At zero: Alert is replaced with an `Alert tone="success"` `role="status"`: "You can try again now." and the button re-enables. The countdown continues if the user navigates between auth screens only for the same action key (`login`, `register`, `forgot`, `resend`); store `until` in module state, not in storage.
- Login also locks per email by BE; the FE cannot and must not reveal which.
- 429 on resend verification / forgot: same pattern, but the inline cooldown button label is used (section 6.2) instead of an Alert.

---

## 4. Login (`/login`)

Goals: sign in fast, safely return the user where they were going.

Fields
| Field | Component | Props |
|---|---|---|
| Email | `TextField type="email"` | `name="email"` `autoComplete="username"` `inputMode="email"` `autoCapitalize="none"` `spellCheck={false}` `autoFocus` only on desktop (>= 1024) when no error banner |
| Password | `PasswordField` | `name="password"` `autoComplete="current-password"` |
| Remember me | none in Phase 1 (not in the requirements; session lifetime is a BE setting) | |

Elements: `h1` "Log in", subtitle "Welcome back. Enter your details to continue." Under the password field, right-aligned `Button variant="link"` "Forgot password?" (to `/forgot-password`, carries `?email=` is NOT sent; do not pass the email in a URL). Submit "Log in". Below: "New here?" + link "Create an account" (to `/register`, keeps `next`).

Validation (zod): email required "Enter your email address." and format "Enter a valid email address."; password required "Enter your password." No min-length rule on login (never reveal rules to attackers; also supports old passwords).

Flow
1. `GET /sanctum/csrf-cookie` (once per session, handled by the API client), `POST /api/v1/auth/login {email, password}`.
2. Success: refetch `me`, then navigate (replace) to validated `next` or the role default (section 7). Merge guest cart into the server cart at this point (decision #11; the merge UI is S4 but the hook point is here: `onLoginSuccess` callback list).
3. Already signed in and visiting `/login`: redirect immediately to `next`/default without rendering the form.

States
| State | UI |
|---|---|
| default | as above |
| submitting | button loading label "Log in", fields readonly |
| invalid credentials | Alert error "Email or password is incorrect." focus on alert; both fields keep values; focus then continues to Email on Shift+Tab/Tab order naturally |
| 422 field | inline per 3 |
| throttled | 3.2 |
| unverified account | NOT an error: login succeeds; unverified banner appears in the app (section 9.1) |
| server/network error | 3.1 |
| notice from navigation | `Alert tone="success"` above form when arriving from reset ("Your password has been reset. Log in with your new password."), from logout expiry ("Your session expired. Log in again to continue."), or from `RequireAuth` with `next` ("Log in to continue."; `tone="info"`, `role="status"`). Notices come via router `state`, not query string, and disappear on the next submit. |

---

## 5. Forgot password (`/forgot-password`)

Form: `h1` "Reset your password", subtitle "Enter your email and we'll send you a link to choose a new password." Field `Email` (`autoComplete="email"`, `type="email"`, `inputMode="email"`). Submit "Send reset link". Link "Back to log in".

Flow: `POST /api/v1/auth/forgot-password {email}`.
- 2xx (always, whether or not the account exists): replace the form with a `role="status"` panel (focus moves to its heading):
  - Icon mail-check (decorative), `h1` "Check your email"
  - Text: "If an account exists for {email}, we sent a link to reset your password. The link works for a limited time." (no number of minutes unless the backend supplies `expires_in_minutes`; see open question 6)
  - Secondary: `Button variant="secondary"` "Send again" disabled during a 60s cooldown with label "Send again in {n}s" (`aria-live` NOT on the countdown; announce only "You can send again now." via a polite status when the cooldown ends). Link "Use a different email" (returns to form, keeps field empty) and "Back to log in".
  - Panel also says "Didn't get it? Check your spam folder." (generic, true for any mail).
- 422: inline email error ("Enter a valid email address.").
- 429: 3.2 Alert above the form; the form stays.
- 5xx/network: 3.1.
The success panel looks identical for every address. The echoed `{email}` is exactly what the user typed (trimmed).

States: default, submitting, sent (panel), cooldown, throttled, error.

---

## 6. Verify email

Relevant setting: `email_verification_required_for_checkout` (public settings, decision #10). Browsing, dashboard and profile never require verification.

### 6.1 Pending notice (`/verify-email`, signed in)
Reached after registration, from the banner's "Learn more"/"Verify now", and from the checkout gate (S4) with `?next=`.
- `h1` "Verify your email"
- Body: "We sent a verification link to {email}. Open it to confirm your address." and, if setting is true: "You need a verified email before you can check out. You can keep browsing in the meantime." If false: "Verifying lets us reach you about your orders."
- Primary: `Button` "Resend verification email" (cooldown, 6.2). Secondary: `Button variant="secondary"` "Continue" (to validated `next` or `/dashboard`) so verification never blocks browsing. Link: "Wrong address? Update it in your profile" is hidden in Phase 1 because the email is read-only (open question 4); instead "Log out" ghost button.
- If `me.email_verified_at` is already set: redirect to `next`/default with toast "Your email is already verified."
- Polling: none. When the tab regains focus (`visibilitychange`) refetch `me`; if verified now, show the success panel (6.3) in place.

### 6.2 Resend with cooldown
- Cooldown 60s from the last successful resend (matches UI guideline 9.6). Persisted in `sessionStorage` key `verify-resend-until` (epoch ms) so a reload does not reset it; ignored if in the past.
- Button states: ready "Resend verification email"; loading (spinner, `aria-busy`); cooldown: `aria-disabled="true"`, label "Resend in {n}s" updated once per second visually, wrapper has `aria-hidden` countdown text and a separate `visually-hidden` `role="status"` that is only updated at start ("Email sent. You can resend in 60 seconds.") and at end ("You can resend now.").
- Success toast (polite): "Verification email sent." and the status text under the button: "Sent to {email} just now." (relative text updates to "a minute ago" once, no live updates).
- 429: cooldown jumps to `Retry-After` seconds and the label uses it; Alert not needed.
- 422/409 "already verified": refetch `me`, show 6.3 success state.
- 5xx/network: `Alert tone="error"` "We couldn't send the email. Please try again."; button re-enabled immediately (no cooldown on failure).
- Dev note for QA: the log mailer writes the link to the Laravel log.

### 6.3 Result page (`/verify-email/confirm?id=&hash=&expires=&signature=`)
The email link opens this SPA route; it calls `GET`/`POST /api/v1/auth/verify-email/{id}/{hash}?expires&signature` (BE confirms the exact verb) with the same parameters.
| State | UI |
|---|---|
| verifying | `h1` "Verifying your email" with a centered `Skeleton` circle/line and visually-hidden "Verifying..." (`role="status"`). No spinner text beyond that. |
| success | icon check-circle (`--success`), `h1` "Email verified", text "Thanks. Your email address is confirmed." Primary `Button` "Continue" (to `next` stored via the link's own context, else `/dashboard`; if the user came from the checkout gate in the same browser, `sessionStorage['post-verify-next']` is used), secondary "Browse packages". If the user is not signed in: primary "Log in" (to `/login?next=...`). Focus on `h1`. A toast is not used. After success, invalidate the `me` query so the banner disappears. |
| already verified | same as success with text "Your email was already verified." |
| invalid or expired | icon alert-triangle (`--warning`), `h1` "This link is invalid or has expired", text "Request a new verification email to continue." Primary "Send a new link" (if signed in: triggers resend with cooldown; if signed out: "Log in to request a new link" to `/login?next=/verify-email`). Never reveals which part (expired vs tampered) failed. |
| network/5xx | `ErrorState variant="inline"` with "Try again" |
Missing query params: render the invalid state without calling the API.

---

## 7. Register, reset password, redirect-back and session expiry

### 7.1 Register (`/register`)
`h1` "Create your account", subtitle "Create an account to buy a package and track your access." (no time promises).

Fields (order)
| Field | Component | Props |
|---|---|---|
| Full name | `TextField` | `name="name"` `autoComplete="name"` required, 2..120 chars |
| Email | `TextField type="email"` | `autoComplete="email"` required |
| Password | `PasswordField` | `autoComplete="new-password"` `hint` (see 7.4) plus `PasswordStrength` below |
| Confirm password | `PasswordField` | `name="password_confirmation"` `autoComplete="new-password"` label "Confirm password" |
| Terms | `Checkbox` | label "I agree to the Terms of Service and Privacy Policy" where both phrases are links (`target="_blank"` with sr text "(opens in new tab)"). `required`. |

Submit "Create account". Below: "Already have an account? Log in" (keeps `next`).
Validation copy: name required "Enter your full name."; email per standard; password rules 7.4; confirm "Passwords do not match." (checked on blur of confirm and on change of password if confirm is non-empty); terms "You must accept the terms to create an account."
Flow: `POST /api/v1/auth/register`; success: user is signed in (SPA session; open question 1), `me` refetched, navigate to `/verify-email` (pending notice) carrying `next` in router state. Pending notice offers "Continue" so the user gets to where they were going. Toast: none (the page is the confirmation).
States: default, submitting, 422 (email taken: inline error "An account with this email already exists. Log in or reset your password." with the two links inside the message region as real anchors), 429, 5xx.
Honeypot / CAPTCHA: none (a11y rule: no blocking CAPTCHA). BE may add a hidden honeypot like contact; if so it is `aria-hidden`, `tabIndex={-1}`.

### 7.2 Reset password (`/reset-password?token=...&email=...`)
- On mount, if `token` or `email` missing: render the invalid-link state immediately.
- Form: `h1` "Choose a new password". The email is shown as read-only text under the title ("For {email}", not an input the user must fill; sent hidden in the payload). Fields: New password (`new-password`, hint + strength), Confirm new password. Submit "Reset password".
- `POST /api/v1/auth/reset-password {token, email, password, password_confirmation}`.
- Success: navigate to `/login` with router state notice "Your password has been reset. Log in with your new password." (focus lands on that Alert via the Login page notice logic; Email field gets focus after the alert is read: do not autofocus the field). Do not auto-login.
- Invalid/expired token (422 on `token`/`email`, or `errors.token`): replace the form with the invalid state: icon alert-triangle, `h1` "This reset link is invalid or has expired", text "Request a new one to continue.", primary `Button` "Request a new link" (to `/forgot-password`), link "Back to log in". Generic for expired, used and tampered.
- Password rule errors (422 on `password`): inline on the new password field; token stays valid so the user can retry.
- 429, 5xx: 3.1.

### 7.3 Redirect back to the intended page
Producer: `RequireAuth` (exists) builds `/login?next=<encodeURIComponent(pathname+search)>`. Other producers: the checkout gate (S4), 401 modal.
Consumer `getSafeNext(raw)` (FE, `features/auth/redirect.ts`) returns a path or `null`. Accept only if ALL hold:
1. decoded string starts with a single `/` and the second character is not `/` or `\`;
2. contains no `\`, no control characters, no whitespace other than inside the query string; no `://`;
3. length <= 512;
4. its pathname is not an auth route (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email*`);
5. it parses through `new URL(raw, window.location.origin)` with `origin === window.location.origin`.
`/admin/*` is accepted only when the signed-in user is admin; otherwise ignore and use the default. Otherwise `null` and fall back to the role default.
`next` is propagated: Login to Register and Register to Login links, and into the pending verification notice via router state. After a successful action, navigation uses `replace: true` so Back does not return to the form.
Open-redirect tests for QA: `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:alert(1)`, `%2F%2Fevil.com`, very long value.

### 7.4 Password field rules and strength hint
Rules (client mirror of the server; the server remains authoritative and its 422 text wins):
- Minimum 10 characters, maximum 128. No required character classes (length over composition; avoids cognitive load, WCAG 3.3.8). Paste allowed, no `maxlength` attribute below 128, spaces allowed.
- Must not equal the email (client hint only; server decides).
- New and confirm must match.
- The server may additionally reject known-breached passwords; its message is shown inline verbatim (open question 5).
Hint text under the field (static `hint` prop, referenced by `aria-describedby`): "Use at least 10 characters. A longer phrase is stronger."
`PasswordStrength` (below the hint, rendered only after the user types the first character):
- Visual: 4-segment bar (each 4px high, gap 4px, track `--border`, filled segments use tone) + text label to the right. The bar is `aria-hidden`; the text carries meaning.
- Level logic (client heuristic, no new dependency): length < 10: "Too short" (tone error, 1 segment); length 10-11 or only one character class: "Fair" (warning, 2); length >= 12 with 2+ classes: "Good" (info, 3); length >= 16, or >= 12 with 3+ classes: "Strong" (success, 4). Classes: lowercase, uppercase, digit, other. A password equal to the email local part is capped at "Fair".
- The strength never blocks submission beyond the minimum-length rule; label is "advisory".
- Text: "Password strength: {level}". Announcement: a visually-hidden `role="status" aria-live="polite"` element updated 600ms after typing stops and only when the level changes. Never announce per keystroke.
- Rule checklist (optional, below strength on >= 640px and always in Reset/Profile): single item with icon: unmet `circle` `--text-faint`, met `check-circle` `--success`, text "At least 10 characters"; sr-only suffix ", met" / ", not met". Not live-announced.
Dark/light: all tones come from semantic tokens; text uses the tone color on `--surface` (AA verified in tokens.md 7).

---

## 8. Header states (guest vs signed-in) and mobile menu

`useAuth()` provides `{ status: 'loading'|'guest'|'authenticated', user }` (replaces `useAuthState`).

| State | `hdr__auth` area (>= 1024px) | Mobile menu footer |
|---|---|---|
| loading | reserved 160px-wide placeholder: two `Skeleton` pills (no "Log in" flash), `aria-hidden`; no layout shift | same: two skeleton buttons |
| guest | `Button ghost` "Log in" + `Button` "Register" (as today) | `Button secondary fullWidth` "Log in", `Button fullWidth` "Register" (as today) |
| authenticated | user `Menu` (below) | block: user row (Avatar + name + email, `--fs-sm`), links "Dashboard", "Orders", "Profile" (56px rows like the other mobile links), "Admin" if admin, then `Button variant="secondary" fullWidth` "Log out" |

Below 1024px the header right cluster is: ThemeToggle (cycle), user Avatar button (opens the same Menu, `aria-label="Account menu"`) when signed in, hamburger. Guests below 1024px: auth buttons are only in the mobile menu (as today). The cart icon is added in S4; leave a slot to its left.

User `Menu` (uses existing `Menu`, `MenuItem`, `MenuSeparator`; `placement="bottom-end"`):
- Trigger: `Button variant="ghost"` containing `Avatar` (32px, initials from name, two letters max, `aria-hidden`) + first name (>= 1024px only, truncated at 14ch with ellipsis, `title` not used) + chevron-down. Accessible name: "Account menu for {name}" (`aria-label`). Below 1024px: icon-only Avatar button.
- Items in order: header block (non-interactive, `role="presentation"`: name `--fs-sm` 600, email `--text-muted` `--fs-xs`, truncated), separator, "Dashboard" (`to=/dashboard`, icon layout-dashboard), "Orders" (`/dashboard/orders`, receipt), "Profile" (`/dashboard/profile`, user), "Admin" only for admin (`/admin`, shield), separator, "Log out" (`log-out` icon, not destructive-colored; it is a normal action).
- Log out: `POST /api/v1/auth/logout`; on success clear the whole TanStack Query cache, clear `me`, navigate to `/` (replace) and toast info "You have been logged out." (polite). On failure (network/5xx): toast error "Could not log out. Please try again." and stay; if the failure is 401/419 treat as already logged out (same as success).
- The same Menu (without the Dashboard item if already inside the shell) is used in the dashboard topbar (9.2).
- Active route inside the menu: `aria-current="page"` on the item matching the current dashboard page.

Avatar: `Avatar` props `name: string`, `size: 24|32|40|48` (default 32); circle, bg `--accent-soft`, text `--accent-text` 600, `font-heading`; initials uppercase; fallback "?" never rendered (name is required for registered users); decorative `aria-hidden` (an accessible name is on the parent control).

---

## 9. Email-unverified banner and dashboard shell additions

### 9.1 Banner (`VerifyEmailBanner`)
Shown when: signed in AND `email_verified_at` is null AND public setting `email_verification_required_for_checkout` is true. If the setting is false, no banner; the Profile "Account" card still shows the status (10.5).
Where: (a) `PublicLayout`: full-width band directly under the sticky header, not sticky; (b) `DashboardLayout`: first child of `<main>` above the page `h1`; (c) never on auth pages; (d) in S4, a non-dismissible variant sits above the checkout form.
Component: `Alert tone="warning"` (title "Verify your email to check out", body "We sent a link to {email}. You can keep browsing until you are ready to buy."), actions: `Button size="sm" variant="secondary"` "Resend email" (cooldown logic of 6.2 inline: label "Resend in {n}s") and `Button size="sm" variant="link"` "Open verification page" (to `/verify-email`). Dismissible (`onDismiss`) per browser session (`sessionStorage['verify-banner-dismissed']`); returns on next session until verified; the dismissed state does not apply to the checkout variant.
Responsive: mobile stacks title, body, actions (buttons full width inline-flex row wrap 8px gap); desktop single row, actions at right. `role="status"` (not alert: it is persistent info, not an interruption); do not steal focus.
Resend success inside the banner: body line changes to "Verification email sent. Check your inbox." for 5s then back; also toast "Verification email sent.".
When verified (me refetch on focus or after link): banner unmounts; no toast.

### 9.2 Dashboard topbar and sidebar additions
- Topbar right cluster (all breakpoints): ThemeToggle (cycle) then the user `Menu` (Avatar-only trigger below 1024px; avatar + first name at >= 1024px). Items inside the shell: Profile, "Back to site" (`/`, icon arrow-left), separator, Log out. (Dashboard/Orders items are omitted because the nav already has them.)
- At >= 1280px (full sidebar) add the user card at the bottom of the sidebar per `components.md` 13: Avatar 40px, name, email truncated, `Button variant="ghost" size="sm"` "Log out". The topbar Menu remains (consistent across breakpoints).
- 403 inside shell: `ErrorState variant="403"` (already specified). Auth `loading`: full-page skeleton (`RequireAuth` already returns a `Skeleton`; make it a shell-shaped skeleton: topbar bar + content card), never a flash of login.

### 9.3 Session expiry
When any authenticated API call returns 401 (code `unauthenticated`) while the user is believed signed in: open `Modal role="alertdialog"` non-dismissible: title "Your session expired", description "Log in again to continue. Your cart is saved.", primary "Log in" (navigates to `/login?next=<current path>`, with router state notice), no cancel (Esc does nothing). Only one modal at a time (dedupe); background queries are paused. If the user is on a guest-allowed page (e.g. `/packages`) the dialog is not shown: the auth state silently becomes guest and the header updates.

---

## 10. Customer dashboard pages (inside `DashboardLayout variant="customer"`)

Common page frame (all 5 pages): `<div class="stack">`; `h1` page title (`--fs-h2` inside dashboard), optional one-line `p` in `--text-muted`; content max-width `--container-wide`. Shell behaviors from `components.md` 13 and `dashboard.css` apply (bottom tab bar < 640, rail 640-1279, sidebar >= 1280). `<main id="main" tabIndex={-1}>` already receives focus on route change (`useRouteFocus`); the `h1` is read first (keep the `h1` as the first element after the banner).
Page-level rules: each data block has its own loading, error and empty state; a failing block never breaks the page. Skeletons appear after 150ms and mirror final layout. Data fetching through TanStack Query; `staleTime` 60s; refetch on window focus.
Endpoints (proposal for S3-2; mark in contract): `GET /api/v1/me/overview`, `GET /api/v1/me/entitlements?status=active|expired`, `GET /api/v1/me/orders`, `GET /api/v1/me/payments`, `GET /api/v1/me` , `PATCH /api/v1/me/profile`, `PUT /api/v1/me/password`, `GET /api/v1/me/sessions`, `DELETE /api/v1/me/sessions/{id}`, `POST /api/v1/me/sessions/revoke-others`. (The UI guidelines wrote `/api/me/...`; the contract is `/api/v1`.) Until Sprint 4 these return empty collections; the UI must be correct with empty data and with data.

### 10.1 Overview (`/dashboard`)
Goals: show account status at a glance and guide a new user to buy. Data (all from the overview endpoint; each field may be null/empty):
- `user.name`
- `active_entitlement`: `{ id, package_name, type, tests_remaining|null, tests_total|null, unlimited_tests, activated_at, expires_at|null, status }` for the entitlement in use (earliest-expiring active); `null` if none
- `active_entitlements_count`, `tests_remaining_total` (number or null when any active is unlimited; `has_unlimited` boolean)
- `next_expiry_at` (earliest `expires_at` among active, or null)
- `orders_total` (integer)
- `recent_transactions[]` (up to 5): `{ public_id, order_public_id, method, created_at, amount{amount,currency}, status }`

Layout (components: `PageHeader`, `ActivePackageCard`, `StatCard` x3, `RecentTransactions`, `EmptyState`):

Mobile 375 (single column, bottom tab bar visible):
```
Welcome back, Sam                      h1 (first name, fallback "Welcome back")
[Verify banner if applicable]
+ Active package card ----------------+
| Active package            [Active]  |
| 20 Tests Pack                        |
| ||||||||||........  14 of 20 left   |  Meter
| Expires 12 Mar 2027 (in 3 months)   |
| [View my packages]                   |
+--------------------------------------+
+ StatCard ----+ + StatCard -----------+  2 col grid (gap 12)
| Remaining    | | Next expiry         |
| tests  14    | | 12 Mar 2027         |
+--------------+ +---------------------+
+ StatCard (span 2) ------------------+
| Total orders  3                      |
+--------------------------------------+
Recent transactions            [View all]
 (card list x up to 5)
```
Tablet 768 (rail 72px): same content; stat cards in 3 columns (Remaining tests, Next expiry, Total orders); active package card full width; recent transactions as table (priority 1-2 columns: date, amount, status; id/method are priority 3 hidden below 1024 but present in cards).
Desktop 1280 (sidebar 248px, content ~ 960px):
```
| Welcome back, Sam                                              |
| [ Active package card  (8/12)      ] [ StatCard Remaining tests ]|
| [                                  ] [ StatCard Next expiry     ]|
| [                                  ] [ StatCard Total orders    ]|
| Recent transactions                                  [View all] |
| table: Transaction ID | Method | Date | Amount | Status         |
```
Grid: `grid-template-columns: repeat(12, 1fr)`, gap 24px; active card `span 8`, stat stack `span 4` (single column of three stats).

Active package card
- Heading `h2` "Active package"; card `Card variant="featured"` only when status active (gradient border); otherwise default.
- Rows: package name (`h3`, `--fs-h3`), `StatusChip kind="entitlement"` (active / expiring soon), `Meter` (11.2), expiry line `Expires {date}` + muted relative text in parentheses, e.g. "Expires 12 Mar 2027 (in 3 months)". Hybrid: if both limits exist show "Access ends when tests run out or on {date}, whichever comes first." (decision #5, text from rule, not invented). No-expiry quantity package: "No expiry".
- If `active_entitlements_count > 1`: line "+{n} more active packages" linking to `/dashboard/packages`.
- Action: `Button variant="secondary"` "View my packages"; and `Button` "Buy more" (to `/packages`) as primary only when `tests_remaining <= 20% of total` or expiring in <= 7 days (otherwise the secondary link only; avoids upsell pressure).
Stat cards (`StatCard`): "Remaining tests" (`tests_remaining_total`; unlimited shows text "Unlimited" via `format`, no Counter), "Next expiry" (date text, hint = relative; if none: "--" with hint "No active package"), "Total orders" (`orders_total`, Counter ok because it is a real field; `0` shows "0" in Overview since it is a meaningful count and not a hidden item; the Counter rule in `pages-public.md` 1.4 applies to marketing pages only).
Recent transactions: block `h2` "Recent transactions" with `Button variant="link"` "View all" (to `/dashboard/payments`) at right (hidden when empty). Table/cards: same columns as Payment history (10.4) with "Method" omitted below 1024.

Empty states (Sprint 3 reality: no orders exist)
- No active package: inside the card slot, `EmptyState size="sm" align="start"`: icon ruler, title "You don't have an active package", description "Choose a package to start practicing.", action `Button` "Browse packages" (to `/packages`).
- Stats with no data: Remaining tests "0" hint "No active package"; Next expiry "--" (aria-label "No data"); Total orders "0".
- Recent transactions empty: `EmptyState size="sm"` title "No payments yet", description "Payments for your orders will appear here." no action (per components.md copy table).
- Overall: with everything empty, the page still shows welcome line + the three blocks above so the layout is stable; the single prominent CTA is "Browse packages" in the active package slot.

States
| Block | loading | error | partial |
|---|---|---|---|
| Whole overview endpoint | skeleton for active card (card, 180px), 3 `stat` skeletons, 5 `table-row`/3 card skeletons | `ErrorState inline` title "We couldn't load your overview", [Try again] inside each block when the single endpoint fails (one retry refetches all) | If the API splits later, blocks isolate |
| Welcome | `Skeleton variant="title"` 40% width | falls back to "Welcome back" | |
Copy: welcome `h1`: "Welcome back, {first name}" (first token of name); subtitle none.

### 10.2 My packages (`/dashboard/packages`)
Data: entitlements list, each `{ id, package_name, type, type_label, source, status (ACTIVE|EXPIRED|EXHAUSTED|REVOKED|SUSPENDED|QUEUED), tests_remaining|null, tests_total|null, unlimited_tests, activated_at|null, expires_at|null, order_public_id|null }`.
Controls: `Tabs` (11.4) with two tabs: "Active" and "Expired" (counts in the label: "Active (2)", count omitted while loading). Active = ACTIVE (incl. expiring soon) and QUEUED; Expired = EXPIRED, EXHAUSTED, REVOKED, SUSPENDED (inactive history). Default tab Active; if Active is empty and Expired has items, still default Active (do not auto switch). URL sync `?tab=expired`.

Layout
- Mobile: tabs full width (2 equal segments, 44px), then a single-column list of `EntitlementCard`s.
- Tablet: 2-column grid.
- Desktop: 2-column grid in the content area (1-col would be too wide), card min-height equal per row.
`EntitlementCard` (Card default, `as="article"` `aria-labelledby`): header: `h2` package name + `StatusChip kind="entitlement"`; type label `Badge` neutral (e.g. type_label from API); `Meter` for tests (11.2); definition list (`<dl>`, two columns >= 640): "Activated" {date or "--" for queued}, "Expires" {date + relative, or "No expiry"}, "Order" (link `{order_public_id}` to `/dashboard/orders` filtered `?q=`; omit when `source` is admin grant), "Source" is NOT shown (internal). Queued card: replace Expires with "Starts when your current package ends" (decision #6). Exhausted: Meter full-empty and text "No tests left". Actions: active card "Buy more" ghost link to `/packages` (only on Active tab); expired card "Buy again" `Button variant="secondary" size="sm"` to the package detail `/packages/{slug}` only if `package_slug` is present and the package is still active in the catalogue; otherwise "Browse packages".
Empty states
- Active tab: title "You don't have an active package", description "Choose a package to start practicing.", action "Browse packages".
- Expired tab: title "No expired packages", description "Packages that have ended will appear here.", no action.
Loading: 2 `card` skeletons (height matches). Error: `ErrorState inline` replaces the list, tabs remain. Tab panel: `role="tabpanel"` `aria-labelledby`, focus not moved on tab change (keyboard users arrow between tabs; activation automatic).

### 10.3 Order history (`/dashboard/orders`)
Data per row: `public_id` (e.g. `ORD-2027-000123`), `package_name` (snapshot; for multi-item orders: first item name + ", +{n} more"), `created_at`, `total{amount,currency}`, `payment_status` (PENDING|PAID|FAILED|CANCELLED|REFUNDED), `status` (order status: PENDING|CONFIRMED|CANCELLED|REFUNDED).
Columns, exactly (`DataTable`):
| # | key | header | priority | render | align |
|---|---|---|---|---|---|
| 1 | `public_id` | "Order ID" | 1, `isPrimary` | `--font-mono`, `overflow-wrap:anywhere`; link to `/dashboard/orders/{public_id}` (route lands in S4; until then the link is rendered as plain text because no orders exist) | start |
| 2 | `package_name` | "Package" | 1 | text, 2-line clamp | start |
| 3 | `created_at` | "Date" | 2 | `<time datetime>`, `Intl.DateTimeFormat` medium date ("12 Nov 2026") | start |
| 4 | `total` | "Amount" | 1 | `formatMoney`, tabular | end |
| 5 | `payment_status` | "Payment" (mobile label "Payment status") | 1 | `StatusChip kind="payment"` | start |
| 6 | `status` | "Order status" | 2 | `StatusChip kind="order"` | start |
`caption`: "Order history". Default sort: newest first (server). Sorting UI: none in S3 (date desc fixed); `sortable` false.
Filters (above table; desktop inline row, wraps; mobile in a sheet):
- `Select` "Order status" (All, Pending, Confirmed, Cancelled, Refunded)
- `Select` "Payment status" (All, Pending, Paid, Failed, Cancelled, Refunded)
- Date range: two `TextField type="date"` "From" and "To" (native date picker; `to >= from` else error "End date must be after the start date.")
- `SearchField` "Search by order ID" (debounce 300ms), `role="search"` wrapper
- "Clear filters" `Button variant="ghost"` when any filter is active.
URL sync (replace): `status`, `payment_status`, `from`, `to`, `q`, `page`. A polite status region announces "{n} results" after filter changes (and "No results" for 0).
Mobile 375: card per row (DataTable `cards`): title row = Order ID (mono) + payment chip at right; then `<dl>`: Package, Date, Amount (right aligned), Order status chip; actions: "Details" text button bottom right (when route exists). Filters: a `Button variant="secondary"` "Filters" with count badge (e.g. "Filters (2)") opens a bottom-sheet `Modal` (size md) with the fields stacked and footer [Apply filters] [Clear]; applied filters shown as removable chips below the button (each chip a button, `aria-label="Remove filter: {label}"`). Pagination: "Load more" + "Showing {n} of {total}".
Tablet 768: table with priority 1-2 columns (all 6 here are priority 1-2, so all show); filters inline wrap 2 rows.
Desktop 1280: all columns; filters in one row (4 controls + clear).
States
| State | UI |
|---|---|
| loading | filters visible, 5 `table-row` skeletons (3 cards on mobile) |
| empty, no orders at all | `EmptyState` "No orders yet" / "When you buy a package, it will appear here." / `Button` "Explore packages" (to `/packages`). Filters hidden when the account has zero orders and no filter is active. |
| empty with filters | `EmptyState` "No orders match your filters" / "Try removing a filter or searching a different term." / "Clear filters" |
| error | `ErrorState inline` in table body, filters stay, [Try again] |
| refetching (filter change) | table `aria-busy`, previous rows dim to 60% opacity (no skeleton flash) |
Note: until Sprint 4 the only reachable state for real users is "No orders yet".

### 10.4 Payment history (`/dashboard/payments`)
Row: `public_id` (transaction id), `method` (provider key), `created_at`, `amount{amount,currency}`, `status` (PENDING|PAID|FAILED|CANCELLED|REFUNDED) and `order_public_id` (shown as secondary text under the id, mobile `<dl>` entry "Order").
Columns, exactly:
| # | key | header | priority | render | align |
|---|---|---|---|---|---|
| 1 | `public_id` | "Transaction ID" | 1, `isPrimary` | mono + `CopyButton` (11.7) with `aria-label="Copy transaction ID {id}"` | start |
| 2 | `method` | "Payment method" (mobile "Method") | 3 | label map: `manual` "Bank transfer", `test` "Test payment" with a `Badge tone="warning" size="sm"` "Test" next to it (never hide that it is a test payment, decision #9); unknown: title-cased key | start |
| 3 | `created_at` | "Date" | 2 | `<time>` medium date; hover/focus no tooltip (full timestamp in `datetime`) | start |
| 4 | `amount` | "Amount" | 1 | `formatMoney`, tabular | end |
| 5 | `status` | "Status" | 1 | `StatusChip kind="payment"` | start |
`caption`: "Payment history". Same filters pattern as 10.3 with: `Select` "Status" (payment statuses), `Select` "Payment method" (All, Bank transfer, Test payment: options come only from methods present in the user's data; hide the select if only one or none), From/To dates, `SearchField` "Search by transaction ID". URL params `status`, `method`, `from`, `to`, `q`, `page`.
Breakpoints: mobile card (title row: transaction id + copy + status chip right; `<dl>` Method, Date, Amount right-aligned, Order), tablet hides priority 3 (method) in the table, desktop all five columns.
Pending manual payment: row status chip "Pending"; under the table a muted note only if any row is pending manual: "Bank transfer payments stay pending until we confirm them." (wording owned by S4-1 payment copy; placeholder removed if S4 supplies another).
States/empty copy: no payments "No payments yet" / "Payments for your orders will appear here." (no action); filtered empty "No payments match your filters" / "Try removing a filter or searching a different term." / "Clear filters"; loading and error as 10.3.

### 10.5 Profile settings (`/dashboard/profile`)
Layout: four `Card`s stacked in one column, max-width `--container-narrow` (720px) left-aligned inside the content area; each card has `h2` heading, helper text, its own form and its own save button (guidelines 9.7). Order: Personal information, Change password, Account, Sessions. Desktop >= 1280: still single column 720px (forms read better than 2 columns); a sticky in-page `nav aria-label="Profile sections"` is NOT used (only four short cards).
Unsaved-change guard: any dirty form (RHF `formState.isDirty`) registers `useBlocker`; leaving shows `ConfirmDialog` title "Discard unsaved changes?", description "Your changes to {section} haven't been saved.", confirm "Discard changes" (destructive), cancel "Keep editing". Also `beforeunload` while dirty. Saving or resetting clears dirty.

1. Personal information (`PUT/PATCH /me/profile`)
   - Fields: Full name (`autoComplete="name"`, required, 2..120), Email (`readOnly`, `autoComplete="email"`, hint "To change your email address, contact support." Open question 4), Phone (`type="tel"`, `autoComplete="tel"`, `inputMode="tel"`, optional, hint "Optional. Include the country code."; no format enforcement beyond server rules).
   - Buttons: `Button` "Save changes" (disabled until dirty; `aria-disabled` explanation not needed), `Button variant="ghost"` "Cancel" (resets to saved values; visible only when dirty).
   - Success: toast "Changes saved." (polite), form re-baselines (dirty false), focus stays on the Save button (do not move focus). Error 422: inline; 5xx: Alert in card top `role="alert"`.
2. Change password (`PUT /me/password`)
   - Fields: Current password (`autoComplete="current-password"`), New password (`autoComplete="new-password"`, hint + strength + checklist as 7.4), Confirm new password.
   - Button "Update password".
   - Validation: new != current ("Choose a password different from your current one."), confirm match. 422 on `current_password`: inline "Your current password is incorrect." (this is fine: the user is authenticated, no enumeration issue). 429: 3.2 Alert in card.
   - Success: all three fields cleared (the never-clear rule applies to errors only), toast "Password updated.", focus stays on the button; the toast announces. If BE signs out other devices (open question 7) the toast adds "Other devices were signed out."
3. Account
   - Read-only `<dl>`: "Email" {email} with status `Badge` "Verified" (success, check) or "Not verified" (warning, alert) and, if not verified, `Button variant="secondary" size="sm"` "Resend verification email" (6.2 cooldown); "Member since" {`created_at` as "12 Nov 2026"}. 
   - Nothing else is invented (no notification toggles, no account deletion in Phase 1: open question 8). Theme preference stays in the topbar `ThemeToggle`; a helper line "Theme is set with the toggle in the top bar." is NOT shown (redundant).
4. Active sessions
   - Purpose: see and revoke logins (acceptance: sessions are revocable).
   - Data: `{ id, is_current, device_label ("Chrome on Windows", derived server-side from UA), ip_address (BE should mask the last part), last_active_at }`. Do not show a location (not available, do not invent).
   - List (`<ul role="list">`, each `<li>` is a row, not a table): left: device icon (monitor/smartphone by `device_type` if provided, else monitor), `device_label` 600, secondary line "{ip} - Last active {relative time}" (`--text-muted`, `<time>`); right: `Badge tone="success"` "This device" for current, else `Button variant="secondary" size="sm"` "Sign out" (aria-label "Sign out {device_label}"). Current device first, then by `last_active_at` desc.
   - Card footer: `Button variant="secondary"` "Sign out other devices" (disabled and hidden when there are no other sessions; replaced by muted text "No other active sessions.").
   - "Sign out" one session: `ConfirmDialog` title "Sign out this device?", description "{device_label} will need to log in again.", confirm "Sign out", cancel "Cancel". Success: row removed with 150ms fade, toast "Device signed out.", focus to the next row's button or the card heading if none.
   - "Sign out other devices": `Modal size="sm"` title "Sign out other devices?", description "You'll stay signed in here. Every other device will need to log in again.", requires the current password (`PasswordField` "Current password", `autoComplete="current-password"`; 422 inline "Your current password is incorrect."), footer [Sign out other devices] (destructive) [Cancel]. Submitting state locks the modal (`dismissible={false}`). Success: toast "Other devices signed out." and the list refetches.
   - States: loading 2 row skeletons; error `ErrorState inline`; single session: only the current row + "No other active sessions."

Mobile 375 profile: cards full width (no side padding beyond `--gutter`), buttons full width; session rows: device block on top, Sign out button below (full width 44px) to avoid cramped layout.
Tablet/desktop: Save buttons auto width, aligned to the start (left); Cancel next to it.

---

## 11. State matrix summary and new component usage

### 11.1 Page state summary
| Page | loading | empty | error | success/other |
|---|---|---|---|---|
| Login/Register/Forgot/Reset | button loading | n/a | Alerts 3.1 | notices, panels |
| Verify pending | n/a | n/a | resend alert | resend cooldown |
| Verify result | skeleton + status | n/a | ErrorState inline | success / already / invalid |
| Overview | skeleton per block | no package, no payments | ErrorState inline per block | featured card when active |
| My packages | card skeletons | per tab | ErrorState inline | tabs |
| Orders / Payments | row/card skeletons | no data, no results | ErrorState inline | filtered |
| Profile | per-card skeleton form (3 field skeletons + button) | n/a | per-card Alert | toast + re-baselined form |

### 11.2 `Meter` (remaining tests)
Props: `remaining: number | null`, `total: number | null`, `unlimited?: boolean`, `size: 'sm'|'md'` (8px / 12px bar), `label?`. Renders: text first "14 of 20 tests left" (`--fs-sm`, 600; tabular), then the bar. Bar: track `--bg-subtle` (dark `--surface-raised`), fill `--primary`; <= 20% remaining: fill `--warning` and text suffix " (running low)"; 0 remaining: no fill, text "No tests left". A "ruler" tick every 10% as 1px `--border` lines over the track (decorative). ARIA: container `role="meter"` `aria-valuemin={0}` `aria-valuemax={total}` `aria-valuenow={remaining}` `aria-valuetext="14 of 20 tests left"` and `aria-label="Remaining tests"`; the text is also in the DOM, the bar `aria-hidden`. Unlimited: no bar; text "Unlimited tests" with infinity glyph `aria-hidden`. `remaining === null && !unlimited`: nothing rendered. Fill width animates 400ms `--ease-out` on first mount only (RM: none). Contrast: warning fill on track meets 3:1 (non-text UI) in both themes per tokens.md 7.

### 11.3 `RelativeTime` (`<RelativeTime value iso />`)
Renders `<time datetime={iso}>` with absolute text (`Intl.DateTimeFormat`, `dateStyle: 'medium'`, user locale) and, when `showRelative`, a muted parenthesis using `Intl.RelativeTimeFormat(locale, { numeric: 'auto' })`: past: "3 days ago"; future: "in 24 days". Unit selection: < 1 min "now", < 1 h minutes, < 24 h hours, < 60 days days, else months (calendar-rounded). Past expiry copy: "Expired 3 days ago". Within 7 days of expiry add the entitlement chip "Expiring soon". The relative text is `aria-hidden="false"` plain text (no live updates; recalculated on refetch and every 60s only for "now"/minutes). Both absolute and relative are in the DOM so SR users hear "12 Mar 2027 (in 3 months)".

### 11.4 `Tabs`
Props: `tabs: { id, label, count? }[]`, `value`, `onChange`, `ariaLabel`. Renders `role="tablist"` (horizontal), tabs `role="tab"` `aria-selected` `aria-controls`, roving tabindex, ArrowLeft/Right move and activate, Home/End. Visual: segmented underline: 44px height, active 2px `--primary` underline and `--text`, inactive `--text-muted`; mobile fills width. Panels `role="tabpanel"` `tabIndex={0}`.

### 11.5 `FormErrorSummary`
Props: `errors: { fieldId: string; message: string }[]`, `title?` default "Please fix the following". Renders only when `errors.length > 1` after a submit attempt. `role="alert"`, `tabIndex={-1}`; each item an anchor to `#fieldId` that focuses the field (handler `focus()` + smooth scroll off under RM). Styles: `Alert tone="error"` shell. Cleared on the next successful validation.

### 11.6 `PasswordStrength` (section 7.4), `Avatar` (section 8), `VerifyEmailBanner` (9.1), `AuthLayout`/`AuthCard` (2), `EntitlementCard` (10.2), `ActivePackageCard` (10.1), `SessionList`/`SessionRow` (10.5).

### 11.7 `CopyButton`
Props: `value: string`, `label: string` (aria-label). Icon button 32px (44px hit area on coarse pointers), icon copy to check for 2s. Uses `navigator.clipboard.writeText`; on success toast is NOT used, instead a polite visually-hidden status "Copied". If clipboard unavailable: hide the button.

### 11.8 StatusChip additions (extends `components.md` 10)
Backend enums (DATABASE_DESIGN section 5) differ from the existing chip map. Required mapping, FE extends `StatusChip` tables:
- order: PENDING warning clock "Pending"; CONFIRMED success check "Confirmed" (new label; replaces "Completed" for this status); CANCELLED neutral ban "Cancelled"; REFUNDED info undo "Refunded". (Existing "processing"/"completed" keys stay for future use.)
- payment: unchanged (PENDING, PAID, FAILED, CANCELLED, REFUNDED, case-insensitive).
- entitlement: ACTIVE success "Active" (shown as "Expiring soon" warning hourglass when `expires_at` is within 7 days); EXPIRED neutral clock "Expired"; EXHAUSTED neutral minus-circle "No tests left"; REVOKED neutral ban "Revoked"; SUSPENDED warning pause "Suspended"; QUEUED (UI status for time-based packages waiting, decision #6) info calendar-clock "Queued".
Status matching is case-insensitive and unknown values fall back to a neutral chip with the title-cased label (already specified).

---

## 12. Accessibility

Focus management
| Event | Focus goes to |
|---|---|
| route change inside auth or dashboard | `h1` (via `useRouteFocus`; `main` for pages without `h1` focus support) |
| submit with 1 invalid field | that field |
| submit with 2+ invalid fields | `FormErrorSummary` |
| form-level error (credentials, 429, 5xx) | the Alert (`tabIndex={-1}`) |
| success panel replacing form (forgot, verify) | panel `h1` |
| Reset success | `/login` Alert notice |
| modal open / close | first focusable (Cancel for alertdialog) / trigger |
| session row removed | next row's button, else the card heading |
| Save profile success | stays on the Save button |
| tab change | stays on the tab |

Live regions: form-level errors use `role="alert"` (assertive, inserted when needed); inline field errors are NOT individually `role="alert"` (summary or focus handles it) but are referenced via `aria-describedby` (existing `FormField`). Success statuses (`role="status"`, polite): resend sent, cooldown finished, strength change (debounced), filter result counts, copy confirmation, theme. Countdown ticks are never announced. The toast regions already exist (`ToastProvider`).
Autocomplete and input attributes (exact)
| Field | `autoComplete` | other |
|---|---|---|
| Login email | `username` | `type=email`, `inputMode=email`, `autoCapitalize=none`, `spellCheck=false` |
| Login password | `current-password` | |
| Register name | `name` | |
| Register/Forgot email | `email` | same as login email attrs |
| New password, confirm | `new-password` | `autoCapitalize=none` |
| Current password (profile, sessions modal) | `current-password` | |
| Profile phone | `tel` | `type=tel`, `inputMode=tel` |
| Search order/transaction | `off` | `type=search` |
| Date filters | `off` | `type=date` |
Other:
- Every control has a visible `label`; placeholders are never labels. Required fields show " (required)" via `FormField`.
- Semantic structure: one `h1` per page, `h2` per card/section, `h3` inside cards. Tables: real `<table>` with `<caption class="visually-hidden">`, `<th scope="col">`; mobile cards are `<ul>`/`<li>` with `<dl>`.
- Chips and meters never rely on color alone (icon + text; meter has text value).
- Keyboard: all flows operable without a mouse; tab order = DOM order; the password toggle sits after the input; "Forgot password?" is after the password toggle and before Submit; the user menu follows `components.md` 5 keyboard model; Tabs per 11.4.
- Touch: 44px targets for every button, link row, tab, kebab and copy control (`pointer: coarse` padding rule in components.md).
- No timers that expire silently: the session-expiry modal is the warning pattern; the cooldown never removes the ability to leave the page.
- No CAPTCHA, no cognitive tests, paste allowed, password manager friendly (`username`/`current-password`/`new-password`).
- Reduced motion: Meter fill animation, skeleton shimmer, card lift, modal slide follow tokens.md 6 rules.
- Forced colors: chips keep icon + text; meter bar uses `CanvasText` fill via `forced-colors` media query (FE).
- Test hooks: roles and labels only (see `components.md` 17); QA uses the autocomplete values above.

---

## 13. Dark and light considerations

- All surfaces use semantic tokens (`--surface`, `--bg-subtle`, `--border`, `--text*`); no hex in feature CSS.
- Auth aurora panel is always dark (gradient), so its text is always `#FFFFFF`; it must not change with theme. The form side follows the theme. ThemeToggle is in the auth top bar so users can switch before login.
- `AuthCard` in dark: shadows replaced by a 1px `--border` ring (tokens do this); inputs use `--surface` with `--border-strong` (3:1 verified for surface/raised in tokens.md 7).
- Strength bar and meter fills: `--error`, `--warning`, `--info`, `--success`, `--primary` are all re-tuned for dark. Track uses `--bg-subtle` in light and `--surface-raised` in dark (so a track on a `--surface` card is visible: 1px `--border` outline added in both).
- StatusChip soft backgrounds use `--*-soft` (dark: color-mix at 16%). Do not hard-code white text on tinted chips.
- The "Test" payment badge uses warning tone in both themes.
- Autofill: `color-scheme` is set per theme, so browser autofill backgrounds follow; do not override with `-webkit-autofill` box-shadows unless a QA screenshot shows a mismatch.
- Skeleton shimmer values differ per theme (components.md 7).
- Screenshots required in QA for each page at 375/768/1280 in both themes.

---

## 14. Copy reference (single list for FE)

Auth
- Login: title "Log in"; subtitle "Welcome back. Enter your details to continue."; button "Log in"; links "Forgot password?", "New here? Create an account"; error "Email or password is incorrect."; field errors "Enter your email address." / "Enter a valid email address." / "Enter your password."
- Register: title "Create your account"; subtitle "Create an account to buy a package and track your access."; button "Create account"; terms "I agree to the Terms of Service and Privacy Policy"; duplicate "An account with this email already exists. Log in or reset your password."; link "Already have an account? Log in"
- Forgot: title "Reset your password"; subtitle "Enter your email and we'll send you a link to choose a new password."; button "Send reset link"; success title "Check your email"; success body "If an account exists for {email}, we sent a link to reset your password. The link works for a limited time."; hint "Didn't get it? Check your spam folder."; "Send again" / "Send again in {n}s"; "Back to log in"
- Reset: title "Choose a new password"; button "Reset password"; invalid title "This reset link is invalid or has expired"; invalid body "Request a new one to continue."; button "Request a new link"; success notice (on login) "Your password has been reset. Log in with your new password."
- Verify: titles "Verify your email", "Verifying your email", "Email verified", "This link is invalid or has expired"; "Resend verification email", "Resend in {n}s", "Verification email sent.", "You can resend now."; error "We couldn't send the email. Please try again."
- Throttle "Too many attempts. Try again in {time}." / "Too many attempts. Please wait a few minutes and try again." / "You can try again now."
- Network "We couldn't reach the server. Check your connection and try again."; server "Something went wrong on our side. Please try again."
- Logout toast "You have been logged out."; failure "Could not log out. Please try again."
- Session expired modal "Your session expired" / "Log in again to continue. Your cart is saved." / "Log in"
Dashboard
- Overview: "Welcome back, {first name}", "Active package", "Recent transactions", "View all", "View my packages", "Buy more", "Browse packages", "You don't have an active package" / "Choose a package to start practicing.", "No payments yet" / "Payments for your orders will appear here."
- My packages: tabs "Active", "Expired"; "No expired packages" / "Packages that have ended will appear here."; queued "Starts when your current package ends"; "Buy again"
- Orders: "No orders yet" / "When you buy a package, it will appear here." / "Explore packages"; "No orders match your filters"; labels per 10.3
- Payments: as 10.4
- Profile: "Personal information", "Change password", "Account", "Active sessions"; "Save changes", "Update password", "Sign out", "Sign out other devices", "This device", "No other active sessions."; toasts "Changes saved.", "Password updated.", "Device signed out.", "Other devices signed out."; guard "Discard unsaved changes?" / "Your changes to {section} haven't been saved." / "Discard changes" / "Keep editing"

---

## 15. Tokens

New tokens are recorded in `docs/design/tokens.md` section 11: `--auth-card-w`, `--auth-panel-w`, `--meter-h-sm`, `--meter-h-md`, `--strength-seg-h`. No new colors.

---

## 16. Open questions (need an answer from BE/product before or during S3-2/S3-3)

1. Does `POST /auth/register` sign the user in (SPA cookie) immediately? This spec assumes yes and routes to the pending verification notice.
2. Registration with an existing email reveals that the account exists. Accept (default, mitigated by throttle) or send a neutral "Check your email" flow for both cases? A neutral flow removes enumeration but costs UX and an email on every attempt.
3. Should `/verify-email/confirm` work when the user is signed out (signed URL only) or require a session? This spec supports both: signed-out success shows "Log in".
4. Email change: read-only in Phase 1 (default). If product wants it, it needs re-verification and a pending-email state.
5. Password policy: spec proposes min 10 / max 128, no composition rules, optional `uncompromised` (breach) check on the server. BE to confirm numbers; FE reads rules from constants in one place.
6. Should forgot-password and verification responses expose the link lifetime (`expires_in_minutes`) so the copy can state it? Default copy states none.
7. Does password change/reset sign out other devices? (Laravel `logoutOtherDevices`.) Toast copy depends on it.
8. Account deletion, notification preferences and marketing consent are not in the requirements or schema; not designed. Confirm they are out of Phase 1.
9. Sessions list needs the DB session driver (`SESSION_DRIVER=database`) and UA parsing on the server; confirm BE can return `device_label`, `ip_address` (masked), `last_active_at`, `is_current`.
10. Overview/entitlement/order/payment endpoint shapes in section 10 are proposals; BE to confirm names and fields (especially `package_slug` on entitlements and `QUEUED` as a status).
11. Order status label: schema has CONFIRMED where the existing chip map says "Completed". This spec uses "Confirmed"; product to confirm wording.
12. Should the unverified banner also show when `email_verification_required_for_checkout` is false? Default: no.
