import { test, expect } from '@playwright/test';
import {
  DEMO,
  PW,
  authDialog,
  collectErrors,
  completeOnboarding,
  loggedIn,
  logSize,
  mailLink,
  makeUser,
  markOnboarded,
  openAuth,
  resetThrottle,
  submitLogin,
  uiLogin,
  uiRegister,
  killSessions,
  setStatus,
  openAccountActions,
} from './s3-helpers';

// Sign in / sign up / forgot password are steps of the auth dialog (`?auth=`); see s3-helpers.authDialog.
test.beforeAll(() => markOnboarded(DEMO.email));
test.beforeEach(() => resetThrottle());

test('register -> onboarding in the same dialog -> dashboard -> link from log mail -> verified', async ({ page }) => {
  const errs = collectErrors(page);
  const email = `reg${Date.now()}@example.test`;
  const off = logSize();
  await uiRegister(page, email);
  // Non-dismissible survey: no close button, Escape does nothing.
  await expect(authDialog(page).getByRole('button', { name: 'Close' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(authDialog(page).getByRole('heading', { level: 2, name: 'About you' })).toBeVisible();
  await expect(authDialog(page).getByLabel(/Full name/)).toHaveValue('Reggie Tester');
  await completeOnboarding(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await loggedIn(page);
  const onboarded = await page.evaluate(async () => (await fetch('http://localhost:8000/api/v1/me', { credentials: 'include', headers: { Accept: 'application/json' } })).json());
  expect(onboarded.data.onboarding_completed).toBe(true);
  expect(onboarded.data.avatar_emoji).toBe('fox');
  expect(onboarded.data.learning_goals).toMatchObject({ target_band: 7, exam_date: null, study_purpose: 'study_abroad', current_level: 'band_5_6' });
  const link = await mailLink('verify-email', off);
  // open the emailed link in the same (logged-in) browser
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Email verified' })).toBeVisible();
  const me = await page.evaluate(async () => (await fetch('http://localhost:8000/api/v1/me', { credentials: 'include', headers: { Accept: 'application/json' } })).json());
  expect(me.data.email_verified).toBe(true);
  // reusing the link is idempotent
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Email verified' })).toBeVisible();
  // tampered link
  await page.goto(link.replace(/signature=[a-f0-9]{4}/, 'signature=0000'));
  await expect(page.getByRole('heading', { name: /invalid or has expired/ })).toBeVisible();
  expect(errs).toEqual([]);
});

test('register: validation errors map to fields, duplicate email, weak password, back arrow keeps the email', async ({ page }) => {
  makeUser('dupe@example.test');
  await openAuth(page, 'register');
  const dlg = authDialog(page);
  // step 1: an empty email stays on the email step
  await dlg.getByRole('button', { name: 'Sign Up', exact: true }).click();
  await expect(dlg.getByLabel(/^Email/)).toHaveAttribute('aria-invalid', 'true');
  await expect(dlg.getByLabel(/Full name/)).toHaveCount(0);
  await dlg.getByLabel(/^Email/).fill('dupe@example.test');
  await dlg.getByRole('button', { name: 'Sign Up', exact: true }).click();
  await expect(dlg.getByLabel(/Full name/)).toBeFocused();
  await expect(dlg.getByLabel(/^Email/)).toHaveValue('dupe@example.test');
  // back arrow to step 1 keeps the email
  await dlg.getByRole('button', { name: 'Back' }).click();
  await expect(dlg.getByLabel(/Full name/)).toHaveCount(0);
  await expect(dlg.getByLabel(/^Email/)).toHaveValue('dupe@example.test');
  await dlg.getByRole('button', { name: 'Sign Up', exact: true }).click();
  await dlg.getByRole('button', { name: 'Create account' }).click();
  await expect(dlg.getByLabel(/Full name/)).toHaveAttribute('aria-invalid', 'true');
  await dlg.getByLabel(/Full name/).fill('Dup Licate');
  await dlg.getByLabel(/^Password/).fill('weakpass');
  await dlg.getByLabel(/Confirm password/).fill('weakpass');
  await dlg.getByText('I agree to the Terms of Service and Privacy Policy').click();
  await dlg.getByRole('button', { name: 'Create account' }).click();
  await expect(dlg.getByLabel(/^Password/)).toHaveAttribute('aria-invalid', 'true');
  await dlg.getByLabel(/^Password/).fill(PW);
  await dlg.getByLabel(/Confirm password/).fill(PW);
  await dlg.getByRole('button', { name: 'Create account' }).click();
  await expect(dlg.getByLabel(/^Email/)).toHaveAttribute('aria-invalid', 'true'); // server 422 errors.email mapped to the field
  await expect(page).toHaveURL(/[?&]auth=register/);
});

test('login + logout; wrong credentials give one generic message and highlight no field', async ({ page }) => {
  const errs = collectErrors(page);
  await uiLogin(page, DEMO.email, 'WrongPassword1!x');
  const dlg = authDialog(page);
  const alert = dlg.getByRole('alert').filter({ hasText: 'Email or password is incorrect.' });
  await expect(alert).toBeVisible();
  await expect(dlg.getByLabel('Email')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(dlg.getByLabel(/^Password/)).not.toHaveAttribute('aria-invalid', 'true');
  const wrongPwText = await alert.innerText();
  await expect(dlg.getByLabel(/^Password/)).toHaveValue('WrongPassword1!x'); // password kept
  await dlg.getByLabel('Email').fill('nobody@example.test');
  await dlg.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(alert).toBeVisible();
  expect(await alert.innerText()).toBe(wrongPwText);
  await submitLogin(page, DEMO.email, DEMO.password);
  await expect(page).toHaveURL(/\/dashboard$/);
  await loggedIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: /account menu/i }).first().click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page.getByRole('link', { name: 'Sign Up' }).first()).toBeVisible();
  await expect(page.getByText('You have been logged out.')).toBeVisible();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/\?auth=login&next=%2Fdashboard/);
  await expect(authDialog(page)).toBeVisible();
  expect(errs).toEqual([]);
});

test('429 lock: message, countdown not announced per tick, submit aria-disabled, relocks', async ({ page }) => {
  makeUser('lock@example.test');
  await openAuth(page, 'login');
  const dlg = authDialog(page);
  await dlg.getByLabel('Email').fill('lock@example.test');
  await dlg.getByLabel(/^Password/).fill('BadBadBad123');
  for (let i = 0; i < 6; i++) {
    await dlg.getByRole('button', { name: 'Sign In', exact: true }).click();
    await page.waitForTimeout(500);
  }
  const lock = dlg.getByRole('alert').filter({ hasText: /Too many attempts/ });
  await expect(lock).toBeVisible();
  await expect(lock).toContainText(/Try again in/);
  const clock = lock.locator('.auth-alert__clock');
  await expect(clock).toHaveAttribute('aria-hidden', 'true');
  const t1 = await clock.innerText();
  await page.waitForTimeout(2200);
  const t2 = await clock.innerText();
  expect(t1).not.toBe(t2); // ticking
  // role=alert is the container; ticking node is aria-hidden so it never announces
  await expect(dlg.getByRole('button', { name: 'Sign In', exact: true })).toHaveAttribute('aria-disabled', 'true');
  // correct password is also refused during lock (server says 429)
  await dlg.getByLabel(/^Password/).fill(PW);
  await dlg.getByRole('button', { name: 'Sign In', exact: true }).click({ force: true });
  await expect(page).toHaveURL(/[?&]auth=login/);
  // lock survives switching to the forgot-password step and back (back arrow)
  await dlg.getByRole('button', { name: 'Forgot password?' }).click();
  await expect(page).toHaveURL(/[?&]auth=forgot/);
  await dlg.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/[?&]auth=login/);
  await expect(dlg.getByRole('button', { name: 'Sign In', exact: true })).toHaveAttribute('aria-disabled', 'true'); // lock persisted
  await page.screenshot({ path: __dirname + '/../docs/qa/sprint-3/login-lock-after-back-1280.png' });
  expect.soft(await dlg.getByRole('alert').filter({ hasText: /Too many attempts/ }).count(), 'BUG-S3-04: locked button without any explanation after back-navigation').toBeGreaterThan(0);
});

test('forgot -> reset end to end; identical UI for unknown email; link single use', async ({ page }) => {
  makeUser('resetme@example.test');
  await openAuth(page, 'forgot');
  const dlg = authDialog(page);
  await dlg.getByLabel('Email').fill('nobody-at-all@example.test');
  await dlg.getByRole('button', { name: 'Send reset link' }).click();
  await expect(dlg.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  const unknownText = await dlg.innerText();
  await openAuth(page, 'forgot');
  const off = logSize();
  await dlg.getByLabel('Email').fill('resetme@example.test');
  await dlg.getByRole('button', { name: 'Send reset link' }).click();
  await expect(dlg.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  const knownText = await dlg.innerText();
  expect(knownText.replace('resetme@example.test', 'X')).toBe(unknownText.replace('nobody-at-all@example.test', 'X'));
  const link = await mailLink('reset-password', off);
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  await page.getByLabel(/^New password/).fill('weak');
  await page.getByLabel('Confirm new password').fill('weak');
  await page.getByRole('button', { name: /reset|save|change|set/i }).first().click();
  await expect(page.getByLabel(/^New password/)).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel(/^New password/).fill('BrandNewPassw0rd');
  await page.getByLabel('Confirm new password').fill('BrandNewPassw0rd');
  await page.getByRole('button', { name: /reset|save|change|set/i }).first().click();
  // The sign-in dialog opens over the home page with the notice.
  await expect(page).toHaveURL(/\/\?auth=login/);
  await expect(authDialog(page).getByText('Your password has been reset')).toBeVisible();
  await submitLogin(page, 'resetme@example.test', PW);
  await expect(authDialog(page).getByRole('alert').filter({ hasText: 'Email or password is incorrect.' })).toBeVisible();
  await uiLogin(page, 'resetme@example.test', 'BrandNewPassw0rd');
  await expect(page).toHaveURL(/\/dashboard/);
  // single use
  await page.context().clearCookies();
  await page.goto(link);
  await page.getByLabel(/^New password/).fill('YetAnotherPassw0rd');
  await page.getByLabel('Confirm new password').fill('YetAnotherPassw0rd');
  await page.getByRole('button', { name: /reset|save|change|set/i }).first().click();
  await expect(page.getByText(/invalid or has expired/i).first()).toBeVisible();
  // reset page without params
  await page.goto('/reset-password');
  await expect(page.getByRole('heading', { name: /invalid or has expired/ })).toBeVisible();
});

test('guard redirects and open-redirect protection', async ({ page }) => {
  await page.goto('/dashboard/orders?x=1');
  await expect(page).toHaveURL(/\/\?auth=login&next=%2Fdashboard%2Forders%3Fx%3D1/);
  await submitLogin(page, DEMO.email, DEMO.password);
  await expect(page).toHaveURL(/\/dashboard\/orders\?x=1$/);
  // signed-in user visiting /login (old URL) or ?auth=login is bounced without the dialog
  await page.goto('/login');
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/about?auth=login');
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(authDialog(page)).toHaveCount(0);
  await page.context().clearCookies();
  for (const bad of ['//evil.com', '/\\evil.com', 'javascript:alert(1)', 'https://evil.com', '/%5Cevil.com', '/login', '/?auth=login', 'http://localhost:5173.evil.com/']) {
    await page.goto('about:blank');
    await page.context().clearCookies();
    resetThrottle();
    await uiLogin(page, DEMO.email, DEMO.password, bad);
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20000 });
    const u = new URL(page.url());
    expect(u.origin).toBe('http://localhost:5173');
    expect(u.pathname).toBe('/dashboard');
  }
});

test('customer cannot reach admin routes (UI + API)', async ({ page }) => {
  await uiLogin(page, DEMO.email, DEMO.password);
  await loggedIn(page);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: /don.t have access/i })).toBeVisible(); // Sprint 5: admin routes exist; customers get the access-denied page
  await expect(page.getByRole('link', { name: /^Admin$/ })).toHaveCount(0);
  const r = await page.evaluate(async () => {
    const x = await fetch('http://localhost:8000/api/v1/admin/ping', { credentials: 'include', headers: { Accept: 'application/json' } });
    return [x.status, await x.json()];
  });
  expect(r[0]).toBe(403);
});

test('session expired dialog when the session is invalidated server-side', async ({ page }) => {
  makeUser('expire@example.test');
  await uiLogin(page, 'expire@example.test', PW);
  await loggedIn(page);
  expect(Number(killSessions('expire@example.test'))).toBeGreaterThan(0);
  // client-side navigation to an authenticated page (Orders is no longer a sidebar tab)
  await openAccountActions(page);
  await page.getByRole('menuitem', { name: 'Profile' }).click();
  const dlg = page.getByRole('alertdialog', { name: /session expired/i });
  await expect(dlg).toBeVisible({ timeout: 15000 });
  await dlg.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/\?auth=login&next=/);
  await expect(authDialog(page).getByText('Your session expired. Sign in again to continue.')).toBeVisible();
});

test('suspended user: blocked at login and on an existing session', async ({ page }) => {
  makeUser('susp@example.test');
  await uiLogin(page, 'susp@example.test', PW);
  await loggedIn(page);
  setStatus('susp@example.test', 'SUSPENDED');
  await page.goto('/dashboard/orders');
  // neither the dashboard shell (kebab / drawer button) nor the public account menu is shown
  await expect(page.getByRole('button', { name: 'Account actions' })).toHaveCount(0, { timeout: 15000 });
  await expect(page.getByRole('button', { name: /account menu/i })).toHaveCount(0);
  await page.context().clearCookies();
  await uiLogin(page, 'susp@example.test', PW);
  await expect(authDialog(page).getByRole('alert').filter({ hasText: /can't be used right now/ })).toBeVisible();
});

test('auth dialog: opens over the current page, closes back to it; old URLs open it over home', async ({ page }) => {
  await page.goto('/packages?type=MONTHLY');
  await page.getByRole('link', { name: 'Sign In' }).filter({ visible: true }).first().click();
  const dlg = authDialog(page);
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole('heading', { level: 2, name: 'Sign In' })).toBeVisible();
  await expect(page).toHaveURL(/\/packages\?type=MONTHLY&auth=login$/);
  await dlg.getByRole('button', { name: 'Close' }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page).toHaveURL(/\/packages\?type=MONTHLY$/);
  // Escape closes a dismissible step too
  await page.goto('/about?auth=register');
  await expect(dlg).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
  await expect(page).toHaveURL(/\/about$/);
  // old URLs keep next
  await page.goto('/register?next=%2Fpackages');
  await expect(page).toHaveURL(/\/\?auth=register&next=%2Fpackages$/);
  await page.goto('/forgot-password');
  await expect(page).toHaveURL(/\/\?auth=forgot$/);
  await expect(dlg.getByRole('heading', { level: 2, name: 'Reset your password' })).toBeVisible();
});

test('onboarding: required on reload for a new customer, back keeps answers, lands on next after sign-up', async ({ page }) => {
  const email = `onb${Date.now()}@example.test`;
  await uiRegister(page, email, { next: '/packages' });
  const dlg = authDialog(page);
  await dlg.getByLabel(/Date of birth/).fill('2000-05-17');
  await dlg.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(dlg.getByRole('heading', { level: 2, name: 'Pick your avatar' })).toBeVisible();
  // a reload brings the survey back from step 1 on any page
  await page.goto('/about');
  await expect(dlg.getByRole('heading', { level: 2, name: 'About you' })).toBeVisible();
  await expect(dlg.getByRole('button', { name: 'Close' })).toHaveCount(0);
  // an API call that needs onboarding is refused with 403 onboarding_required
  const r = await page.evaluate(async () => {
    const x = await fetch('http://localhost:8000/api/v1/account/overview', { credentials: 'include', headers: { Accept: 'application/json' } });
    return [x.status, (await x.json()).code];
  });
  expect(r).toEqual([403, 'onboarding_required']);
  // back keeps answers
  await dlg.getByLabel(/Date of birth/).fill('1999-01-02');
  await dlg.getByRole('button', { name: 'Continue', exact: true }).click();
  await dlg.getByRole('button', { name: 'Back' }).click();
  await expect(dlg.getByLabel(/Date of birth/)).toHaveValue('1999-01-02');
  await completeOnboarding(page, { dateOfBirth: '1999-01-02', gender: null, examDate: null });
  await expect(page).toHaveURL(/\/dashboard$/); // opened without ?auth after the reload: the default landing

  // right after sign-up the survey lands on next
  await page.context().clearCookies();
  await uiRegister(page, `onb-next${Date.now()}@example.test`, { next: '/packages' });
  await completeOnboarding(page);
  await expect(page).toHaveURL(/\/packages$/);
});
