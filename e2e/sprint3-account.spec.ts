import { test, expect, type Browser } from '@playwright/test';
import path from 'path';
import { API, DEMO, PW, authDialog, collectErrors, loggedIn, makeUser, markOnboarded, resetThrottle, setVerifySetting, uiLogin, dashboardNav, openAccountActions } from './s3-helpers';

const shots = path.resolve(__dirname, '../docs/qa/sprint-3');
test.beforeAll(() => markOnboarded(DEMO.email));
test.beforeEach(() => resetThrottle());

async function apiGet(page: import('@playwright/test').Page, p: string) {
  return page.evaluate(async (u) => (await fetch(u, { credentials: 'include', headers: { Accept: 'application/json' } })).json(), `${API}${p}`);
}

test('header: guest vs signed-in, user menu + logout on desktop and mobile', async ({ page }) => {
  const errs = collectErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign Up' }).first()).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('button', { name: /account menu/i })).toHaveCount(0);
  await uiLogin(page, DEMO.email, DEMO.password);
  await loggedIn(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign Up' })).toHaveCount(0);
  await page.getByRole('button', { name: /Demo.{0,2}, account menu/i }).click();
  await expect(page.getByRole('menuitem', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Profile' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const stillOpen = (await page.getByRole('menuitem').count()) > 0;
  expect.soft(stillOpen, 'BUG-S3-02: Escape does not close the user menu (focus stays on the trigger after open)').toBe(false);
  if (stillOpen) await page.getByRole('button', { name: /account menu/i }).click();
  await page.getByRole('button', { name: /account menu/i }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page.getByRole('link', { name: 'Sign Up' }).first()).toBeVisible();
  // mobile
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('link', { name: 'Sign Up' }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Close menu' }).click();
  await uiLogin(page, DEMO.email, DEMO.password);
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu' }).click();
  const menu = page.getByRole('dialog', { name: 'Menu' }).or(page.locator('[aria-label="Menu"]'));
  await menu.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/\?auth=login&next=/);
  await expect(authDialog(page)).toBeVisible();
  expect(errs).toEqual([]);
});

test('dashboard empty states for a new user', async ({ page }) => {
  const errs = collectErrors(page);
  makeUser('empty@example.test', { name: 'Empty Eddie' });
  await uiLogin(page, 'empty@example.test', PW);
  await loggedIn(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Hi Empty' })).toBeVisible();
  const pkg = page.getByRole('region', { name: 'Your package' });
  await expect(pkg.getByText("You don't have an active package")).toBeVisible();
  await expect(pkg.getByRole('link', { name: 'Browse packages' })).toHaveAttribute('href', '/packages');
  // Order/payment stats and recent transactions moved off the dashboard home; their empty states are checked below.
  await expect(page.getByText('Recent transactions')).toHaveCount(0);
  for (const [route, re] of [
    ['/dashboard/packages', /no .*package|don't have/i],
    ['/dashboard/orders', /no orders|haven't|don't have|nothing/i],
    ['/dashboard/payments', /no payments|haven't|nothing/i],
  ] as const) {
    await page.goto(route);
    await expect(page.locator('main').getByText(re).first()).toBeVisible();
    expect(await page.locator('main table tbody tr').count()).toBeLessThanOrEqual(1); // single empty-state row
  }
  expect(errs).toEqual([]);
});

test('dashboard non-empty rendering equals API data; tables become cards on mobile', async ({ page }) => {
  const errs = collectErrors(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await uiLogin(page, DEMO.email, DEMO.password);
  await loggedIn(page);
  const ov = (await apiGet(page, '/account/overview')).data;
  expect(ov.total_orders).toBe(3);
  const pkg = page.getByRole('region', { name: 'Your package' });
  await expect(pkg.getByRole('heading', { level: 3, name: ov.active_package.package_name })).toBeVisible();
  // Recent transactions are no longer on the dashboard home (payments are checked on /dashboard/payments below).
  await expect(page.getByText('Recent transactions')).toHaveCount(0);
  const orders = (await apiGet(page, '/account/orders')).data;
  await page.goto('/dashboard/orders');
  await expect(page.locator('main table').first()).toBeVisible();
  for (const o of orders) await expect(page.locator('main')).toContainText(o.items[0].package_name);
  const rows = await page.locator('main table tbody tr').count();
  expect(rows).toBe(3);
  await page.screenshot({ path: `${shots}/orders-desktop-1280.png`, fullPage: true });
  await page.goto('/dashboard/payments');
  await expect(page.locator('main')).toContainText('$59.00');
  await page.goto('/dashboard/packages');
  const pk = (await apiGet(page, '/account/packages')).data;
  expect(pk.length).toBe(3);
  for (const e of pk.filter((x: any) => x.state === 'ACTIVE')) await expect(page.locator('main')).toContainText(e.package_name);
  await page.getByRole('tab', { name: /Expired/ }).or(page.getByRole('button', { name: /Expired/ })).or(page.getByRole('radio', { name: /Expired/ })).first().click();
  await expect(page.locator('main')).toContainText('1 Month Unlimited');
  await page.screenshot({ path: `${shots}/packages-desktop-1280.png`, fullPage: true });
  // mobile: tables turn into cards
  await page.setViewportSize({ width: 375, height: 800 });
  for (const r of ['/dashboard/orders', '/dashboard/payments', '/dashboard/packages']) {
    await page.goto(r);
    await page.waitForLoadState('networkidle');
    const visibleTables = await page.locator('main table:visible').count();
    expect(visibleTables, `${r} visible tables at 375`).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `${shots}${r.replace('/dashboard', '')}-mobile-375.png`.replace('/-', '/x-'), fullPage: true });
  }
  expect(errs).toEqual([]);
});

test('profile: update info persists, validation maps to fields, unsaved-changes guard', async ({ page }) => {
  const errs = collectErrors(page);
  makeUser('prof@example.test', { name: 'Prof Tester' });
  await uiLogin(page, 'prof@example.test', PW);
  await loggedIn(page);
  await page.goto('/dashboard/profile');
  const name = page.getByLabel('Full name');
  await name.fill('P');
  await page.getByRole('button', { name: /save/i }).first().click();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await name.fill('Prof Renamed');
  await page.getByLabel('Phone').fill('abc');
  await page.getByRole('button', { name: /save/i }).first().click();
  await expect(page.getByLabel('Phone')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Phone').fill('+1 555 123 4567');
  await page.getByRole('button', { name: /save/i }).first().click();
  await expect(page.getByText(/saved|updated/i).first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Full name')).toHaveValue('Prof Renamed');
  await expect(page.getByLabel('Phone')).toHaveValue('+1 555 123 4567');
  // the sidebar user panel carries the new name
  await expect(page.locator('.sidebar-user').getByText('Prof Renamed')).toBeVisible();
  // unsaved-changes guard (Orders is no longer a sidebar tab: leave through the Dashboard tab)
  await page.getByLabel('Full name').fill('Dirty Change');
  await dashboardNav(page).getByRole('link', { name: 'Dashboard' }).click();
  const dlg = page.getByRole('alertdialog', { name: 'Discard unsaved changes?' });
  await expect(dlg).toBeVisible();
  await dlg.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page).toHaveURL(/\/dashboard\/profile/);
  await expect(page.getByLabel('Full name')).toHaveValue('Dirty Change');
  await dashboardNav(page).getByRole('link', { name: 'Dashboard' }).click();
  await page.getByRole('alertdialog', { name: 'Discard unsaved changes?' }).getByRole('button', { name: 'Discard changes' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(errs).toEqual([]);
});

test('profile: Learning profile card shows and saves the onboarding answers (PATCH /me)', async ({ page }) => {
  const errs = collectErrors(page);
  makeUser('learn@example.test', { name: 'Lena Learner' });
  await uiLogin(page, 'learn@example.test', PW);
  await loggedIn(page);
  await page.goto('/dashboard/profile');
  const card = page.getByRole('region', { name: 'Learning profile' });
  await expect(card).toBeVisible();
  const save = card.getByRole('button', { name: 'Save changes' });
  await expect(save).toBeDisabled();
  await card.getByRole('radio', { name: 'Owl', exact: true }).check();
  await card.getByLabel(/Date of birth/).fill('1998-04-03');
  await card.getByRole('radio', { name: '8.0', exact: true }).check();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText('Changes saved.').first()).toBeVisible();
  const me = (await apiGet(page, '/me')).data;
  expect(me.avatar_emoji).toBe('owl');
  expect(me.date_of_birth).toBe('1998-04-03');
  expect(me.learning_goals.target_band).toBe(8);
  await page.reload();
  await expect(card.getByRole('radio', { name: 'Owl', exact: true })).toBeChecked();
  await expect(card.getByLabel(/Date of birth/)).toHaveValue('1998-04-03');
  // the avatar shows in the sidebar user panel
  await expect(page.locator('.sidebar-user img').first()).toBeVisible();
  expect(errs).toEqual([]);
});

test('profile: change password flow (wrong current, policy, success, old password dead)', async ({ page }) => {
  makeUser('pwchg@example.test');
  await uiLogin(page, 'pwchg@example.test', PW);
  await loggedIn(page);
  await page.goto('/dashboard/profile');
  const cur = page.getByLabel('Current password');
  await cur.fill('WrongCurrent1!');
  await page.getByLabel(/^New password/).fill('NewPassw0rdChanged');
  await page.getByLabel('Confirm new password').fill('NewPassw0rdChanged');
  await page.getByRole('button', { name: /change password|update password|save/i }).last().click();
  await expect(cur).toHaveAttribute('aria-invalid', 'true');
  await cur.fill(PW);
  await page.getByLabel(/^New password/).fill('short');
  await page.getByLabel('Confirm new password').fill('short');
  await page.getByRole('button', { name: /change password|update password|save/i }).last().click();
  await expect(page.getByLabel(/^New password/)).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel(/^New password/).fill('NewPassw0rdChanged');
  await page.getByLabel('Confirm new password').fill('NewPassw0rdChanged');
  await page.getByRole('button', { name: /change password|update password|save/i }).last().click();
  await expect(page.getByText(/password (has been )?(changed|updated)/i).first()).toBeVisible();
  await expect(page.getByLabel('Current password')).toHaveValue('');
  await page.context().clearCookies();
  await uiLogin(page, 'pwchg@example.test', PW);
  await expect(authDialog(page).getByRole('alert').filter({ hasText: 'Email or password is incorrect.' })).toBeVisible();
  await uiLogin(page, 'pwchg@example.test', 'NewPassw0rdChanged');
  await expect(page).toHaveURL(/\/dashboard/);
});

async function ctx(browser: Browser, email: string, pw: string) {
  const c = await browser.newContext({ baseURL: 'http://localhost:5173', viewport: { width: 1280, height: 900 } });
  const p = await c.newPage();
  await uiLogin(p, email, pw);
  await loggedIn(p);
  return { c, p };
}

test('sessions: two browser contexts, list, revoke one, other context logged out; revoke others; password change kicks others', async ({ browser }) => {
  makeUser('multi@example.test', { name: 'Multi Device' });
  const A = await ctx(browser, 'multi@example.test', PW);
  const B = await ctx(browser, 'multi@example.test', PW);
  await A.p.goto('/dashboard/profile');
  await expect(A.p.getByRole('heading', { name: 'Active sessions' })).toBeVisible();
  await expect(A.p.getByText('This device')).toHaveCount(1);
  const signOutBtns = A.p.getByRole('button', { name: /^Sign out / });
  await expect(signOutBtns.first()).toBeVisible();
  await A.p.screenshot({ path: `${shots}/profile-sessions-desktop-1280.png`, fullPage: true });
  await signOutBtns.first().click();
  const dlg = A.p.getByRole('alertdialog');
  await expect(dlg).toBeVisible();
  await dlg.getByRole('button', { name: /sign out/i }).last().click();
  await expect(A.p.getByText('No other active sessions')).toBeVisible();
  // context B is now logged out: next action triggers expired dialog / login
  await openAccountActions(B.p);
  await B.p.getByRole('menuitem', { name: 'Profile' }).click();
  await expect(B.p.getByRole('alertdialog', { name: /session expired/i })).toBeVisible({ timeout: 15000 });
  await B.c.close();
  // revoke others
  const C = await ctx(browser, 'multi@example.test', PW);
  await A.p.reload();
  await expect(A.p.getByRole('button', { name: /^Sign out / }).first()).toBeVisible();
  await A.p.getByRole('button', { name: /Sign out other devices|all other/i }).click();
  await A.p.getByRole('alertdialog').getByRole('button', { name: /sign out/i }).last().click();
  await expect(A.p.getByText('No other active sessions')).toBeVisible();
  await openAccountActions(C.p);
  await C.p.getByRole('menuitem', { name: 'Profile' }).click();
  await expect(C.p.getByRole('alertdialog', { name: /session expired/i })).toBeVisible({ timeout: 15000 });
  await C.c.close();
  // password change from A revokes D
  const D = await ctx(browser, 'multi@example.test', PW);
  await A.p.reload();
  await A.p.getByLabel('Current password').fill(PW);
  await A.p.getByLabel(/^New password/).fill('MultiNewPassw0rd1');
  await A.p.getByLabel('Confirm new password').fill('MultiNewPassw0rd1');
  await A.p.getByRole('button', { name: /change password|update password|save/i }).last().click();
  await expect(A.p.getByText(/password (has been )?(changed|updated)/i).first()).toBeVisible();
  await expect(A.p.getByRole('button', { name: 'Account actions' })).toBeVisible(); // A stays signed in
  await openAccountActions(D.p);
  await D.p.getByRole('menuitem', { name: 'Profile' }).click();
  await expect(D.p.getByRole('alertdialog', { name: /session expired/i })).toBeVisible({ timeout: 15000 });
  await A.c.close();
  await D.c.close();
});

test('unverified banner appears only when the public setting is true', async ({ page }) => {
  makeUser('unver@example.test', { verified: false, name: 'Unver Una' });
  try {
    setVerifySetting(false);
    await uiLogin(page, 'unver@example.test', PW);
    await expect(page).toHaveURL(/\/dashboard|\/verify-email/);
    await page.goto('/dashboard');
    await loggedIn(page);
    await expect(page.getByText('Verify your email to check out')).toHaveCount(0);
    setVerifySetting(true);
    await page.reload();
    await expect(page.getByText('Verify your email to check out')).toBeVisible();
    await page.screenshot({ path: `${shots}/unverified-banner-1280.png` });
    // dismissible for the session
    await page.getByRole('button', { name: /dismiss|close/i }).first().click();
    await expect(page.getByText('Verify your email to check out')).toHaveCount(0);
  } finally {
    setVerifySetting(true); // restore seeded default
  }
});

test('cookies and storage: session cookie HttpOnly + SameSite, no tokens in web storage', async ({ page, context }) => {
  await uiLogin(page, DEMO.email, DEMO.password);
  await loggedIn(page);
  const cookies = await context.cookies('http://localhost:8000');
  const sess = cookies.find((c) => c.name === 'laravel-session')!;
  expect(sess).toBeTruthy();
  expect(sess.httpOnly).toBe(true);
  expect(['Lax', 'Strict']).toContain(sess.sameSite);
  const xsrf = cookies.find((c) => c.name === 'XSRF-TOKEN')!;
  expect(xsrf.httpOnly).toBe(false); // required by the Sanctum SPA flow
  const store = await page.evaluate(() => ({ l: { ...localStorage }, s: { ...sessionStorage } }));
  const dump = JSON.stringify(store);
  expect(dump).not.toMatch(/token|bearer|eyJ|password|laravel/i);
  console.log('web storage keys:', Object.keys(store.l), Object.keys(store.s), 'cookie flags', { httpOnly: sess.httpOnly, sameSite: sess.sameSite, secure: sess.secure });
});
