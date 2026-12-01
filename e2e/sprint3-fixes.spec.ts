import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import path from 'path';
import { DEMO, PW, DASH_ROUTES, authDialog, loggedIn, makeUser, markOnboarded, openAccountActions, openAuth, resetThrottle, signedInMarker, submitLogin, uiLogin } from './s3-helpers';

const shots = path.resolve(__dirname, '../docs/qa/sprint-3');
const CORS = { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-credentials': 'true', 'access-control-expose-headers': 'Retry-After, X-Request-Id' };
const SESSION = /localhost:8000\/api\/v1\/auth\/session/;

test.beforeAll(() => markOnboarded(DEMO.email));
test.beforeEach(() => resetThrottle());

async function stubSession(page: Page, status: number | 'abort') {
  await page.route(SESSION, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...CORS, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (status === 'abort') return route.abort('failed');
    return route.fulfill({ status, contentType: 'application/json', headers: { ...CORS, ...(status === 429 ? { 'retry-after': '3' } : {}) }, body: JSON.stringify({ message: 'stub', code: status === 429 ? 'rate_limited' : 'server_error' }) });
  });
}

for (const [label, status] of [['429', 429], ['500', 500], ['network failure', 'abort']] as const) {
  test(`S3-01: bootstrap /auth/session ${label} -> retry state, no redirect, recovers`, async ({ page }) => {
    await uiLogin(page, DEMO.email, DEMO.password);
    await loggedIn(page);
    await stubSession(page, status);
    await page.goto('/dashboard/orders');
    await page.waitForTimeout(2500);
    expect(page.url(), 'must stay on the guarded URL').toMatch(/\/dashboard\/orders$/);
    const retry = page.getByRole('button', { name: /try again|retry/i }).first();
    await expect(retry).toBeVisible();
    await expect(page.getByText('Sign in to continue.')).toHaveCount(0);
    await page.screenshot({ path: `${shots}/fix-bootstrap-${String(status)}-1280.png` });
    await page.unroute(SESSION);
    await retry.click();
    await expect(page.getByRole('heading', { name: 'Orders' }).first()).toBeVisible();
    await expect(page.locator('main')).toContainText('1 Month Unlimited');
    expect(page.url()).toMatch(/\/dashboard\/orders$/);
  });
}

test('S3-01: exhausted global limiter on a guarded page -> no logout/redirect, recovers', async ({ page }) => {
  await uiLogin(page, DEMO.email, DEMO.password);
  await loggedIn(page);
  const codes = await page.evaluate(async () => {
    const rs = await Promise.all(Array.from({ length: 64 }, () => fetch('http://localhost:8000/api/v1/me', { credentials: 'include', headers: { Accept: 'application/json' } }).then((r) => r.status)));
    return rs.filter((c) => c === 429).length;
  });
  expect(codes).toBeGreaterThan(0);
  await page.goto('/dashboard/orders');
  await page.waitForTimeout(3000);
  expect(page.url()).toMatch(/\/dashboard\/orders$/);
  await expect(page.getByText('Sign in to continue.')).toHaveCount(0);
  await expect(signedInMarker(page)).toBeVisible(); // still signed in (dashboard shell)
  await page.screenshot({ path: `${shots}/fix-bootstrap-global-429-1280.png` });
  resetThrottle();
  const retry = page.getByRole('button', { name: /try again|retry/i }).first();
  if (await retry.count()) await retry.click();
  else await page.reload();
  await expect(page.locator('main')).toContainText('1 Month Unlimited');
});

test('S3-06: guest pages: no console errors at all and no /me request', async ({ page }) => {
  const errs: string[] = [];
  const reqs: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('request', (r) => r.url().includes(':8000/api/') && reqs.push(r.method() + ' ' + new URL(r.url()).pathname));
  for (const r of ['/', '/packages', '/?auth=login', '/?auth=register', '/?auth=forgot', '/login', '/about', '/contact']) {
    await page.goto(r);
    await page.waitForLoadState('networkidle');
  }
  expect(errs).toEqual([]);
  expect(reqs.filter((x) => /\/api\/v1\/me$/.test(x))).toEqual([]);
  expect(reqs.some((x) => x.endsWith('/auth/session'))).toBe(true);
});

test('S3-02: account menus are keyboard operable (public header; dashboard "Account actions" at 1280 and in the 375 drawer)', async ({ page }) => {
  await uiLogin(page, DEMO.email, DEMO.password);
  await loggedIn(page);
  for (const [route, w] of [['/', 1280], ['/dashboard', 1280], ['/dashboard', 375]] as const) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.goto(route);
    // The dashboard shell has no header account menu: its menu is the sidebar kebab (inside the drawer below 1024px).
    const onDashboard = route.startsWith('/dashboard');
    if (onDashboard && w < 1024) {
      await page.getByRole('button', { name: 'Open navigation' }).click();
      await expect(page.getByRole('dialog', { name: 'Dashboard navigation' })).toBeVisible();
    }
    const trig = onDashboard
      ? page.getByRole('button', { name: 'Account actions' })
      : page.getByRole('button', { name: /account menu/i }).first();
    await expect(trig).toBeVisible();
    const active = () => page.evaluate(() => (document.activeElement?.textContent || '').trim());
    const inMenu = () => page.evaluate(() => !!document.activeElement?.closest('[role="menu"]'));
    // Enter opens + focuses first item
    await trig.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem').first()).toBeVisible();
    await expect.poll(inMenu, { message: `${route}@${w} Enter focuses inside the menu` }).toBe(true);
    const first = await active();
    await page.keyboard.press('ArrowDown');
    expect(await active()).not.toBe(first);
    await page.keyboard.press('End');
    expect(await active()).toMatch(/Log out/);
    await page.keyboard.press('Home');
    expect(await active()).toBe(first);
    await page.keyboard.press('ArrowUp'); // wraps to last
    expect(await active()).toMatch(/Log out/);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menuitem')).toHaveCount(0);
    await expect(trig).toBeFocused();
    await expect(trig).toHaveAttribute('aria-expanded', 'false');
    // Space opens
    await page.keyboard.press('Space');
    await expect(page.getByRole('menuitem').first()).toBeVisible();
    await page.keyboard.press('Escape');
    // ArrowDown opens + focuses first, ArrowUp opens + focuses last
    await page.keyboard.press('ArrowDown');
    await expect.poll(inMenu).toBe(true);
    expect(await active()).toBe(first);
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowUp');
    await expect.poll(inMenu).toBe(true);
    expect(await active()).toMatch(/Log out/);
    // typeahead
    await page.keyboard.press('p');
    expect(await active()).toMatch(/Profile/);
    // Tab closes the menu
    await page.keyboard.press('Tab');
    await expect(page.getByRole('menuitem')).toHaveCount(0);
    // activate with Enter: Profile
    await trig.focus();
    await page.keyboard.press('Enter');
    await expect.poll(inMenu).toBe(true);
    await page.waitForTimeout(700); // typeahead buffer from the previous 'p' expires after 500 ms
    await page.keyboard.press('p');
    expect(await active()).toMatch(/Profile/);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/dashboard\/profile/);
  }
});

test('S3-03: axe serious/critical = 0 on dashboard pages (both themes, 1280 / 800 / 375) and mobile /packages', async ({ page }) => {
  test.setTimeout(400_000);
  const found: string[] = [];
  const run = async (tag: string, r: string) => {
    await page.goto(r);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
    for (const v of res.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical'))
      found.push(`${tag} ${r}: ${v.id} (${v.impact}) ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
  };
  await uiLogin(page, DEMO.email, DEMO.password);
  await loggedIn(page);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const w of [1280, 800, 375]) {
      await page.setViewportSize({ width: w, height: 900 });
      for (const r of DASH_ROUTES) {
        resetThrottle();
        await run(`${scheme}@${w}`, r);
      }
      resetThrottle();
      await run(`${scheme}@${w}`, '/packages'); // signed-in
    }
  }
  // guest mobile /packages (Filters button)
  await page.context().clearCookies();
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 375, height: 900 });
    resetThrottle();
    await run(`guest-${scheme}@375`, '/packages');
    await run(`guest-${scheme}@375`, '/packages/sample-5-tests');
  }
  expect(found).toEqual([]);
});

test('S3-04: lock alert is restored on the sign-in step after switching to forgot password and back', async ({ page }) => {
  makeUser('lock2@example.test');
  await openAuth(page, 'login');
  const dlg = authDialog(page);
  await dlg.getByLabel('Email').fill('lock2@example.test');
  await dlg.getByLabel(/^Password/).fill('BadBadBad123');
  for (let i = 0; i < 6; i++) {
    await dlg.getByRole('button', { name: 'Sign In', exact: true }).click({ force: true });
    await page.waitForTimeout(500);
  }
  await expect(dlg.getByRole('alert').filter({ hasText: /Too many attempts/ })).toBeVisible();
  await dlg.getByRole('button', { name: 'Forgot password?' }).click();
  await expect(page).toHaveURL(/[?&]auth=forgot/);
  await dlg.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/[?&]auth=login/);
  await expect(dlg.getByRole('alert').filter({ hasText: /Too many attempts/ })).toBeVisible();
  await expect(dlg.getByRole('button', { name: 'Sign In', exact: true })).toHaveAttribute('aria-disabled', 'true');
  // also after a full reload (module state is lost, server still locks): submit shows the alert again
  await page.reload();
  await submitLogin(page, 'lock2@example.test', PW);
  await expect(dlg.getByRole('alert').filter({ hasText: /Too many attempts/ })).toBeVisible();
  await page.screenshot({ path: `${shots}/fix-lock-restored-1280.png` });
});

test('S3-05: logout from /dashboard lands on / with toast; a later /dashboard visit opens sign-in with next', async ({ page }) => {
  for (const w of [1280, 375]) {
    await page.setViewportSize({ width: w, height: 800 });
    await uiLogin(page, DEMO.email, DEMO.password);
    await loggedIn(page);
    await page.goto('/dashboard/orders');
    await openAccountActions(page);
    await page.getByRole('menuitem', { name: 'Log out' }).click();
    await expect(page).toHaveURL('http://localhost:5173/');
    await expect(page.getByText('You have been logged out.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign Up' }).first().or(page.getByRole('button', { name: 'Open menu' }))).toBeVisible();
    // session cookie really gone
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/\?auth=login&next=%2Fdashboard/);
    await expect(authDialog(page)).toBeVisible();
  }
});
