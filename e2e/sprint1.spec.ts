import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import path from 'path';
import { DEMO, resetThrottle, uiLogin, loggedIn } from './s3-helpers';

const shots = path.resolve(__dirname, '../docs/qa/sprint-1');
const cache: Record<string, { status: number; body: string }> = {};

/** Serve API calls from a one-time real fetch, to stay under the 60/min rate limit. */
async function cachedApi(page: Page) {
  await page.route(/localhost:8000\/api\//, async (route) => {
    const url = route.request().url();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' } });
    if (!cache[url] || cache[url].status === 429) {
      const r = await fetch(url, { headers: { Accept: 'application/json' } });
      cache[url] = { status: r.status, body: await r.text() };
    }
    await route.fulfill({
      status: cache[url].status,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-credentials': 'true' },
      body: cache[url].body,
    });
  });
}

// /?auth=login|register: the sign-in / sign-up dialog over the home page (the old /login and /register redirect there).
const PAGES = ['/', '/packages', '/packages/sample-5-tests', '/about', '/contact', '/?auth=login', '/?auth=register', '/dashboard', '/status', '/nope-404'];
const WIDTHS = [320, 375, 768, 1024, 1280, 1920];

test.describe('responsive overflow', () => {
  for (const w of WIDTHS)
    for (const p of PAGES) {
      test(`no h-overflow ${p} @${w}`, async ({ page }) => {
        await cachedApi(page);
        await page.setViewportSize({ width: w, height: 900 });
        await page.goto(p);
        await page.waitForLoadState('networkidle');
        const o = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          cw: document.documentElement.clientWidth,
          bw: document.body.scrollWidth,
        }));
        expect(o.sw, JSON.stringify(o)).toBeLessThanOrEqual(o.cw);
        expect(o.bw, JSON.stringify(o)).toBeLessThanOrEqual(o.cw);
      });
    }
});

test.describe('theme', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`default follows prefers-color-scheme=${scheme}, persists, no flash`, async ({ browser }) => {
      const ctx = await browser.newContext({ colorScheme: scheme });
      const page = await ctx.newPage();
      await cachedApi(page);
      await page.addInitScript(() => {
        const w = window as unknown as { __log: string[] };
        w.__log = [];
        const el = () => document.documentElement;
        new MutationObserver(() => w.__log.push('M:' + el().getAttribute('data-theme'))).observe(el(), {
          attributes: true,
          attributeFilter: ['data-theme'],
        });
        document.addEventListener('DOMContentLoaded', () => w.__log.push('DCL:' + el().getAttribute('data-theme')));
        requestAnimationFrame(() => w.__log.push('RAF:' + el().getAttribute('data-theme')));
      });
      await page.goto('/');
      expect(await page.locator('html').getAttribute('data-theme')).toBe(scheme);
      const log: string[] = await page.evaluate(() => (window as unknown as { __log: string[] }).__log);
      expect(log.filter((x) => /^(RAF|DCL):/.test(x) && !x.endsWith(scheme)), JSON.stringify(log)).toEqual([]);
      expect(log.find((x) => x.startsWith('M:')) ?? 'M:' + scheme, JSON.stringify(log)).toBe('M:' + scheme);
      const other = scheme === 'light' ? 'dark' : 'light';
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.getByRole('radio', { name: new RegExp(other, 'i') }).first().click();
      expect(await page.locator('html').getAttribute('data-theme')).toBe(other);
      await page.reload();
      expect(await page.locator('html').getAttribute('data-theme')).toBe(other);
      const log2: string[] = await page.evaluate(() => (window as unknown as { __log: string[] }).__log);
      expect(log2.filter((x) => /^(RAF|DCL):/.test(x) && !x.endsWith(other)), JSON.stringify(log2)).toEqual([]);
      expect(log2.filter((x) => x.startsWith('M:') && x !== 'M:' + other), JSON.stringify(log2)).toEqual([]);
      await ctx.close();
    });
  }
  test('reduced motion respected', async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await cachedApi(page);
    await page.goto('/packages');
    await page.waitForLoadState('networkidle');
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      document.querySelectorAll('*').forEach((el) => {
        const cs = getComputedStyle(el);
        const d = parseFloat(cs.transitionDuration.split(',')[0]);
        const a = parseFloat(cs.animationDuration.split(',')[0]);
        if (d > 0.011 || a > 0.011) out.push(el.tagName + '.' + (el as HTMLElement).className + ` t=${cs.transitionDuration} a=${cs.animationDuration}`);
      });
      return out.slice(0, 10);
    });
    expect(bad).toEqual([]);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).not.toBe('smooth');
    await ctx.close();
  });
});

test.describe('header & a11y behaviour', () => {
  test('mobile menu keyboard', async ({ page }) => {
    await cachedApi(page);
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/');
    const burger = page.getByRole('button', { name: 'Open menu' });
    await burger.focus();
    await page.keyboard.press('Enter');
    const dlg = page.getByRole('dialog', { name: 'Menu' });
    await expect(dlg).toBeVisible();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => !!document.activeElement!.closest('header'));
      expect(inside, `tab ${i}`).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => !!document.activeElement!.closest('header'))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeFocused();
  });
  test('skip link and focus on #main after navigation', async ({ page }) => {
    await cachedApi(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: /skip to/i });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Contact' }).click();
    await expect(page).toHaveURL(/\/contact/);
    await expect(page.locator('#main')).toBeFocused();
  });
});

test.describe('packages page', () => {
  test('real API data, no hard-coded; detail; console clean', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/packages');
    await expect(page.getByText('Starter 5 Tests').first()).toBeVisible();
    await expect(page.getByText('Sample Draft Package')).toHaveCount(0);
    await expect(page.getByText('Sample Inactive Package')).toHaveCount(0);
    await page.screenshot({ path: path.join(shots, 'packages-live-1280.png'), fullPage: true });
    await page.getByText('Starter 5 Tests').first().click();
    await expect(page).toHaveURL(/sample-5-tests/);
    await expect(page.getByRole('heading', { name: /Starter 5 Tests/ })).toBeVisible();
    expect(errors).toEqual([]);
  });
  test('loading state then error state with request id + retry', async ({ page }) => {
    let n = 0;
    await page.route(/api\/v1\/packages(\?|$)/, async (route) => {
      n++;
      await new Promise((r) => setTimeout(r, 700));
      if (n <= 20 && !(globalThis as any).__ok)
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-credentials': 'true' },
          body: JSON.stringify({ message: 'Server error.', code: 'server_error', request_id: 'REQ-QA-123' }),
        });
      return route.continue();
    });
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/packages');
    await expect(page.locator('#main').getByText(/Loading packages/)).toBeVisible({ timeout: 2000 });
    const alert = page.locator('#main');
    await expect(alert).toContainText('REQ-QA-123', { timeout: 20000 });
    await expect(alert).toContainText('REQ-QA-123');
    await page.screenshot({ path: path.join(shots, 'packages-error-375.png') });
    (globalThis as any).__ok = true;
    await page.getByRole('button', { name: /retry|try again/i }).click();
    await expect(page.getByText('Starter 5 Tests').first()).toBeVisible({ timeout: 20000 });
  });
  test('network failure -> offline error state', async ({ page }) => {
    await page.route(/api\/v1\/packages/, (r) => r.abort('connectionrefused'));
    await page.goto('/packages');
    await expect(page.getByRole('button', { name: /retry|try again/i })).toBeVisible({ timeout: 25000 });
  });
  test('unknown slug -> not found', async ({ page }) => {
    await page.goto('/packages/does-not-exist');
    await expect(page.getByText(/not found|doesn.t exist|404/i).first()).toBeVisible();
  });
});

test('404 page', async ({ page }) => {
  await cachedApi(page);
  await page.goto('/totally/unknown');
  await expect(page.getByText(/404|not found/i).first()).toBeVisible();
  await page.screenshot({ path: path.join(shots, '404-1280.png') });
});

test('route error boundary on malformed payload', async ({ page }) => {
  await page.route(/api\/v1\/packages\/sample-5-tests/, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-credentials': 'true' }, body: JSON.stringify({ data: { slug: 'x' } }) }),
  );
  await page.goto('/packages/sample-5-tests');
  await page.waitForTimeout(1500);
  const body = (await page.locator('body').innerText()).trim();
  console.log('BOUNDARY BODY:', body.replace(/\n+/g, ' | ').slice(0, 300));
  await expect(page.locator('header')).toBeVisible();
  expect(body.length).toBeGreaterThan(40);
});

test.describe('dashboard shell', () => {
  // Phones: off-canvas drawer. Tablets and desktops: three columns, the right rail slim below 1280.
  for (const [w, kind] of [[375, 'drawer'], [1100, 'sidebar + slim rail'], [1280, 'sidebar + right rail']] as const) {
    test(`dashboard @${w} ${kind}`, async ({ page }) => {
      resetThrottle();
      await page.setViewportSize({ width: w, height: 800 });
      await uiLogin(page, DEMO.email, DEMO.password); // guard redirects guests since Sprint 3
      await loggedIn(page);
      await page.goto('/dashboard');
      await page.waitForLoadState('networkidle');
      await expect(page.locator('header')).toHaveCount(0); // no top header in the shell
      const nav = page.getByRole('navigation', { name: 'Dashboard navigation' });
      const theme = page.getByRole('button', { name: /^Theme:/ }).filter({ visible: true });
      await expect(theme).toHaveCount(1);
      if (w === 375) {
        await expect(nav).toBeHidden();
        await page.getByRole('button', { name: 'Open navigation' }).click();
        await expect(page.getByRole('dialog', { name: 'Dashboard navigation' })).toBeVisible();
      }
      await expect(nav).toBeVisible();
      const box = (await nav.boundingBox())!;
      console.log(w, JSON.stringify(box));
      await page.screenshot({ path: path.join(shots, `dashboard-${w}.png`) });
      expect(Math.round(box.x)).toBeLessThanOrEqual(16); // left edge (sidebar padding allowed)
      expect(box.width).toBeGreaterThan(180);
      if (w === 1280) await expect(page.getByRole('complementary')).toContainText(/About/);
      else await expect(page.getByRole('complementary')).toHaveCount(w === 375 ? 0 : 1);
    });
  }
});

test.describe('screenshots light/dark', () => {
  for (const scheme of ['light', 'dark'] as const)
    for (const w of [375, 1280])
      for (const [name, p] of [['home', '/'], ['packages', '/packages'], ['detail', '/packages/sample-20-tests'], ['dashboard', '/dashboard']]) {
        test(`shot ${name} ${scheme} ${w}`, async ({ browser }) => {
          const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width: w, height: 900 } });
          const page = await ctx.newPage();
          await cachedApi(page);
          await page.goto(p);
          await page.waitForLoadState('networkidle');
          await page.screenshot({ path: path.join(shots, `${name}-${scheme}-${w}.png`), fullPage: true });
          await ctx.close();
        });
      }
});

test.describe('axe', () => {
  for (const scheme of ['light', 'dark'] as const)
    for (const p of ['/', '/packages', '/packages/sample-5-tests', '/about', '/contact', '/?auth=login', '/?auth=register', '/dashboard', '/status']) {
      test(`axe ${p} ${scheme}`, async ({ browser }) => {
        const ctx = await browser.newContext({ colorScheme: scheme });
        const page = await ctx.newPage();
        await cachedApi(page);
        await page.goto(p);
        await page.waitForLoadState('networkidle');
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
        const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(bad.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' ; ')}`)).toEqual([]);
        await ctx.close();
      });
    }
});
