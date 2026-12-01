import { test, expect } from '@playwright/test';
import { DEMO, PW, collectErrors, loggedIn, logSize, mailLink, makeUser, resetThrottle, uiLogin, killSessions, setStatus, openAccountActions } from './s3-helpers';

test.beforeEach(() => resetThrottle());

test('register -> pending verify page -> link from log mail -> verified', async ({ page }) => {
  const errs = collectErrors(page);
  const email = `reg${Date.now()}@example.test`;
  const off = logSize();
  await page.goto('/register');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Sign Up' }).click();
  await page.getByLabel('Full name').fill('Reggie Tester');
  await page.getByLabel(/^Password/).fill(PW);
  await page.getByLabel('Confirm password').fill(PW);
  await page.getByText('I agree to the Terms of Service and Privacy Policy').click();
  await page.getByRole('button', { name: 'Sign Up' }).click();
  await expect(page).toHaveURL(/\/verify-email/);
  await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible();
  await expect(page.getByText(email).first()).toBeVisible();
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

test('register: validation errors map to fields, duplicate email, weak password', async ({ page }) => {
  makeUser('dupe@example.test');
  await page.goto('/register');
  // step 1: an empty email stays on the email step
  await page.getByRole('button', { name: 'Sign Up' }).click();
  await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Full name')).toHaveCount(0);
  await page.getByLabel('Email').fill('dupe@example.test');
  await page.getByRole('button', { name: 'Sign Up' }).click();
  await expect(page.getByLabel('Full name')).toBeFocused();
  await expect(page.getByLabel('Email')).toHaveValue('dupe@example.test');
  await page.getByRole('button', { name: 'Sign Up' }).click();
  await expect(page.getByLabel('Full name')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Full name').fill('Dup Licate');
  await page.getByLabel(/^Password/).fill('weakpass');
  await page.getByLabel('Confirm password').fill('weakpass');
  await page.getByText('I agree to the Terms of Service and Privacy Policy').click();
  await page.getByRole('button', { name: 'Sign Up' }).click();
  await expect(page.getByLabel(/^Password/)).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel(/^Password/).fill(PW);
  await page.getByLabel('Confirm password').fill(PW);
  await page.getByRole('button', { name: 'Sign Up' }).click();
  await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true'); // server 422 errors.email mapped to the field
  await expect(page).toHaveURL(/\/register/);
});

test('login + logout; wrong credentials give one generic message and highlight no field', async ({ page }) => {
  const errs = collectErrors(page);
  await uiLogin(page, DEMO.email, 'WrongPassword1!x');
  const alert = page.getByRole('alert').filter({ hasText: 'Email or password is incorrect.' });
  await expect(alert).toBeVisible();
  await expect(page.getByLabel('Email')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel(/^Password/)).not.toHaveAttribute('aria-invalid', 'true');
  const wrongPwText = await alert.innerText();
  await expect(page.getByLabel(/^Password/)).toHaveValue('WrongPassword1!x'); // password kept
  await page.getByLabel('Email').fill('nobody@example.test');
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(alert).toBeVisible();
  expect(await alert.innerText()).toBe(wrongPwText);
  await page.getByLabel('Email').fill(DEMO.email);
  await page.getByLabel(/^Password/).fill(DEMO.password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await loggedIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: /account menu/i }).first().click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page.getByRole('link', { name: 'Sign Up' }).first()).toBeVisible();
  await expect(page.getByText('You have been logged out.')).toBeVisible();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
  expect(errs).toEqual([]);
});

test('429 lock: message, countdown not announced per tick, submit aria-disabled, relocks', async ({ page }) => {
  makeUser('lock@example.test');
  await page.goto('/login');
  await page.getByLabel('Email').fill('lock@example.test');
  await page.getByLabel(/^Password/).fill('BadBadBad123');
  for (let i = 0; i < 6; i++) {
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await page.waitForTimeout(500);
  }
  const lock = page.getByRole('alert').filter({ hasText: /Too many attempts/ });
  await expect(lock).toBeVisible();
  await expect(lock).toContainText(/Try again in/);
  const clock = lock.locator('.auth-alert__clock');
  await expect(clock).toHaveAttribute('aria-hidden', 'true');
  const t1 = await clock.innerText();
  await page.waitForTimeout(2200);
  const t2 = await clock.innerText();
  expect(t1).not.toBe(t2); // ticking
  // role=alert is the container; ticking node is aria-hidden so it never announces
  await expect(page.getByRole('button', { name: 'Sign In', exact: true })).toHaveAttribute('aria-disabled', 'true');
  // correct password is also refused during lock (server says 429)
  await page.getByLabel(/^Password/).fill(PW);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click({ force: true });
  await expect(page).toHaveURL(/\/login/);
  // lock survives navigation to forgot-password and back
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page).toHaveURL(/forgot-password/);
  await page.goBack();
  await expect(page).toHaveURL(/login/);
  await expect(page.getByRole('button', { name: 'Sign In', exact: true })).toHaveAttribute('aria-disabled', 'true'); // lock persisted
  await page.screenshot({ path: __dirname + '/../docs/qa/sprint-3/login-lock-after-back-1280.png' });
  expect.soft(await page.getByRole('alert').filter({ hasText: /Too many attempts/ }).count(), 'BUG-S3-04: locked button without any explanation after back-navigation').toBeGreaterThan(0);
});

test('forgot -> reset end to end; identical UI for unknown email; link single use', async ({ page }) => {
  makeUser('resetme@example.test');
  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill('nobody-at-all@example.test');
  await page.getByRole('button', { name: /send|reset/i }).first().click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  const unknownText = await page.locator('main').innerText();
  await page.goto('/forgot-password');
  const off = logSize();
  await page.getByLabel('Email').fill('resetme@example.test');
  await page.getByRole('button', { name: /send|reset/i }).first().click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  const knownText = await page.locator('main').innerText();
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
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText('Your password has been reset')).toBeVisible();
  await uiLogin(page, 'resetme@example.test', PW);
  await expect(page.getByRole('alert').filter({ hasText: 'Email or password is incorrect.' })).toBeVisible();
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
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Forders%3Fx%3D1/);
  await page.getByLabel('Email').fill(DEMO.email);
  await page.getByLabel(/^Password/).fill(DEMO.password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/orders\?x=1$/);
  // signed-in user visiting /login is bounced
  await page.goto('/login');
  await expect(page).toHaveURL(/\/dashboard/);
  await page.context().clearCookies();
  for (const bad of ['//evil.com', '/\\evil.com', 'javascript:alert(1)', 'https://evil.com', '/%5Cevil.com', '/login', 'http://localhost:5173.evil.com/']) {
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
  await expect(page).toHaveURL(/\/login/);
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
  await expect(page.getByRole('alert').filter({ hasText: /can't be used right now/ })).toBeVisible();
});
