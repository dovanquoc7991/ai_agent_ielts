import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import path from 'path';

const shots = path.resolve(__dirname, '../docs/qa/sprint-2');
const cache: Record<string, { status: number; body: string }> = {};
const ORIGIN = 'http://localhost:5173';
const cors = { 'access-control-allow-origin': ORIGIN, 'access-control-allow-credentials': 'true', 'access-control-expose-headers': 'Retry-After' };
const preflight = { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

/** Serve GETs from a one-time real fetch each (60/min API limiter). Non-GET falls through. */
async function cachedApi(page: Page) {
  await page.route(/localhost:8000\/api\//, async (route) => {
    const url = route.request().url();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: preflight });
    if (route.request().method() !== 'GET') return route.fallback();
    for (let i = 0; i < 3 && (!cache[url] || cache[url].status === 429); i++) {
      const r = await fetch(url, { headers: { Accept: 'application/json' } });
      cache[url] = { status: r.status, body: await r.text() };
      if (r.status === 429) await new Promise((res) => setTimeout(res, 20000));
    }
    await route.fulfill({ status: cache[url].status, contentType: 'application/json', headers: cors, body: cache[url].body });
  });
}
async function api(p: string) {
  const url = `http://localhost:8000/api/v1${p}`;
  if (!cache[url]) {
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    cache[url] = { status: r.status, body: await r.text() };
  }
  return JSON.parse(cache[url].body);
}
const money = (a: number) => (a / 100).toFixed(2);

// Sign in / sign up are dialog steps over the home page now (`?auth=`; the old /login and /register redirect there).
const PUBLIC = ['/', '/packages', '/packages/sample-20-tests', '/about', '/contact', '/terms', '/privacy', '/refund-policy', '/?auth=login', '/?auth=register', '/nope-404'];
const WIDTHS = [320, 375, 768, 1024, 1280, 1920];
const slug = (p: string) => (p === '/' ? 'home' : p.startsWith('/?auth=') ? `auth-${p.slice(7)}` : p.slice(1).replace(/\//g, '-'));

test('home: no featured section, FAQ accordion keyboard, no invented content', async ({ page }) => {
  await cachedApi(page);
  const errs: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  // The featured-packages section was removed from the overview page.
  await expect(page.locator('#featured')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: '4 steps to master IELTS with us' })).toBeVisible();
  const faqs = await api('/faqs?scope=home');
  const btn = page.getByRole('button', { name: faqs.data[0].question });
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  await btn.focus();
  await page.keyboard.press('Enter');
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Space');
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  const text = await page.locator('main').innerText();
  expect(text).not.toMatch(/\d+\s*[,+]?\d*\s*\+?\s*(students|learners|reviews)|testimonial|trusted by|band 8|guarantee/i);
  expect(await page.locator('main svg').count()).toBeGreaterThan(0);
  expect(errs).toEqual([]);
});

test('every package: displayed values equal API JSON', async ({ page }) => {
  await cachedApi(page);
  const all = (await api('/packages?per_page=50')).data as any[];
  expect(all.length).toBe(7);
  for (const p of all) {
    await page.goto(`/packages/${p.slug}`);
    await page.waitForLoadState('networkidle');
    const t = (await page.locator('main').innerText()).replace(/,/g, '');
    expect(t).toContain(p.name);
    expect(t).toContain(money(p.price.amount).replace(/\.00$/, ''));
    if (p.discount_percent) expect(t).toContain(`${p.discount_percent}%`);
  }
});

test.describe('packages list', () => {
  test('filters, URL sync, search, history', async ({ page }) => {
    await cachedApi(page);
    await page.goto('/packages?type=MONTHLY&per_page=2&bogus=1&page=abc&sort=zzz');
    await page.waitForLoadState('networkidle');
    const u = new URL(page.url());
    expect(u.searchParams.has('per_page')).toBe(false);
    expect(u.searchParams.has('bogus')).toBe(false);
    expect(u.searchParams.get('page')).toBeNull();
    expect(u.searchParams.get('sort')).toBeNull();
    const monthly = (await api('/packages?type=MONTHLY&sort=display_order')).data as any[];
    for (const m of monthly) await expect(page.locator('main')).toContainText(m.name);
    await expect(page.locator('main')).not.toContainText('Starter 5 Tests');
    await page.reload();
    await page.waitForLoadState('networkidle');
    expect(new URL(page.url()).searchParams.get('type')).toBe('MONTHLY');
    await page.goto('/packages');
    await page.waitForLoadState('networkidle');
    await page.getByRole('searchbox').first().fill('Starter');
    await page.waitForTimeout(1000);
    await page.waitForLoadState('networkidle');
    expect(new URL(page.url()).searchParams.get('q')).toBe('Starter');
    await expect(page.locator('main')).toContainText('Starter 5 Tests');
    await page.goBack();
    await page.waitForTimeout(500);
    await page.goForward();
    await page.waitForTimeout(500);
    expect(new URL(page.url()).searchParams.get('q')).toBe('Starter');
  });
  test('sort orders', async ({ page }) => {
    await cachedApi(page);
    const all = (await api('/packages?per_page=50')).data as any[];
    for (const [s, cmp] of [
      ['price_asc', (a: any, b: any) => a.price.amount - b.price.amount],
      ['price_desc', (a: any, b: any) => b.price.amount - a.price.amount],
    ] as const) {
      await page.goto(`/packages?sort=${s}`);
      await page.waitForLoadState('networkidle');
      const exp = [...all].sort(cmp as any);
      const text = await page.locator('main').innerText();
      const idx = exp.map((p) => text.indexOf(p.name)).filter((i) => i >= 0);
      expect(idx.length, s).toBeGreaterThan(2);
      expect(idx, s).toEqual([...idx].sort((a, b) => a - b));
    }
    for (const s of ['popularity', 'newest']) {
      await page.goto(`/packages?sort=${s}`);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('main')).toContainText('Starter 5 Tests');
    }
  });
  test('empty state and error state', async ({ page }) => {
    await cachedApi(page);
    await page.goto('/packages?q=zzzzqqqq');
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(/no packages|nothing|no results|no match/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(shots, 'packages-empty.png') });
  });
  test('error state when API blocked', async ({ page }) => {
    await page.route(/localhost:8000\/api\//, (r) => r.abort());
    await page.goto('/packages');
    await expect(page.getByText(/try again|couldn.t|could not|unable|something went wrong/i).first()).toBeVisible({ timeout: 30000 });
    await page.screenshot({ path: path.join(shots, 'packages-error.png') });
  });
  test('mobile filter sheet', async ({ page }) => {
    await cachedApi(page);
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/packages');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: /filter/i }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.screenshot({ path: path.join(shots, 'packages-sheet-375.png') });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
  });
  test('out-of-range page sanitized', async ({ page }) => {
    await cachedApi(page);
    await page.goto('/packages?page=99');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    expect(new URL(page.url()).searchParams.get('page')).toBeNull();
  });
});

test.describe('detail', () => {
  test('Buy now is live (no cart): a guest gets the sign-in dialog with next=/checkout?package=<slug>, related', async ({ page }) => {
    await cachedApi(page);
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/packages/sample-20-tests');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('button', { name: 'Add to cart' })).toHaveCount(0);
    await expect(page.locator('main')).toContainText(/related|other packages|you may also|similar/i);
    await page.screenshot({ path: path.join(shots, 'detail-375-viewport.png') });
    const buy = page.getByRole('button', { name: 'Buy now' }).first();
    await expect(buy).not.toHaveAttribute('aria-disabled', 'true');
    await buy.click();
    await page.waitForURL(/\/packages\/sample-20-tests\?auth=login&next=/);
    expect(new URL(page.url()).searchParams.get('next')).toBe('/checkout?package=sample-20-tests');
    await expect(page.locator('dialog.auth-dialog')).toBeVisible();
  });
  for (const s of ['no-such-slug', 'sample-draft', 'sample-inactive'])
    test(`in-page 404 ${s}`, async ({ page }) => {
      await cachedApi(page);
      await page.goto(`/packages/${s}`);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('main')).toContainText(/not found|isn.t available|no longer/i);
      await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
    });
});

test('about, legal content', async ({ page }) => {
  await cachedApi(page);
  await page.goto('/about');
  await page.waitForLoadState('networkidle');
  const t = await page.locator('main').innerText();
  expect(t).toMatch(/what we do not offer/i);
  expect(t).not.toMatch(/we teach|our teachers|live classes|tutor(ing)? (you|service)/i);
  for (const p of ['/terms', '/privacy', '/refund-policy']) {
    await page.goto(p);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('main')).toContainText(/draft for review/i);
    await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  }
});

test.describe('contact form', () => {
  const fill = async (page: Page) => {
    await page.getByLabel(/full name/i).first().fill('Qa Tester');
    await page.getByLabel(/email address/i).first().fill('qa@example.com');
    await page.getByLabel(/^message/i).first().fill('This is a long enough message.');
  };
  test('client validation', async ({ page }) => {
    await cachedApi(page);
    await page.goto('/contact');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: /send/i }).click();
    await page.waitForTimeout(500);
    const n = await page.locator('[role=alert], .field__error, [id$="-error"]').count();
    expect(n).toBeGreaterThanOrEqual(3);
    await page.screenshot({ path: path.join(shots, 'contact-validation.png') });
  });
  test('success + double submit', async ({ page }) => {
    await cachedApi(page);
    let posts = 0;
    let body = '';
    await page.route(/\/api\/v1\/contact/, async (r) => {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: preflight });
      posts++;
      body = r.request().postData() ?? '';
      await new Promise((x) => setTimeout(x, 800));
      await r.fulfill({ status: 201, contentType: 'application/json', headers: cors, body: '{"message":"Thank you. Your message has been received."}' });
    });
    await page.goto('/contact');
    await page.waitForLoadState('networkidle');
    await fill(page);
    await page.getByRole('button', { name: /send/i }).dblclick();
    await page.waitForTimeout(2000);
    expect(posts).toBe(1);
    expect(body).not.toMatch(/"website":"[^"]/);
    await expect(page.getByText(/thank you|received|sent/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(shots, 'contact-success.png') });
  });
  for (const [code, payload, re] of [
    [422, '{"message":"x","code":"validation_failed","errors":{"email":["Server says bad email."]}}', /Server says bad email/],
    [429, '{"message":"Too many requests.","code":"rate_limited"}', /too many|later|try again/i],
  ] as const)
    test(`server ${code}`, async ({ page }) => {
      await cachedApi(page);
      await page.route(/\/api\/v1\/contact/, (r) =>
        r.request().method() === 'OPTIONS'
          ? r.fulfill({ status: 204, headers: preflight })
          : r.fulfill({ status: code, contentType: 'application/json', headers: { ...cors, 'retry-after': '120' }, body: payload }),
      );
      await page.goto('/contact');
      await page.waitForLoadState('networkidle');
      await fill(page);
      await page.getByRole('button', { name: /send/i }).click();
      await expect(page.getByText(re).first()).toBeVisible();
    });
  test('honeypot hidden and empty', async ({ page }) => {
    await cachedApi(page);
    await page.goto('/contact');
    await page.waitForLoadState('networkidle');
    const hp = page.locator('input[name=website]');
    await expect(hp).toHaveCount(1);
    await expect(hp).toHaveValue('');
    expect(await hp.evaluate((e) => e.closest('[aria-hidden=true]') !== null && e.tabIndex === -1 && e.getBoundingClientRect().right <= 0)).toBe(true);
  });
});

test.describe('seo', () => {
  const head = (page: Page) =>
    page.evaluate(() => ({
      title: document.title,
      desc: document.querySelector('meta[name=description]')?.getAttribute('content') ?? null,
      canon: document.querySelector('link[rel=canonical]')?.getAttribute('href') ?? null,
      robots: document.querySelector('meta[name=robots]')?.getAttribute('content') ?? null,
      ld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent ?? ''),
      canonCount: document.querySelectorAll('link[rel=canonical]').length,
    }));
  test('titles, canonical, robots, JSON-LD, no stale tags', async ({ page }) => {
    await cachedApi(page);
    const seen = new Map<string, string>();
    const results: Record<string, Awaited<ReturnType<typeof head>>> = {};
    // The auth dialog URLs are the home page with a dialog open (same title and canonical as '/').
    for (const p of PUBLIC.filter((x) => !x.includes('auth='))) {
      await page.goto(p);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(300);
      const h = await head(page);
      results[p] = h;
      expect(h.canonCount).toBeLessThanOrEqual(1);
      for (const l of h.ld) JSON.parse(l);
      expect(seen.has(h.title), `dup title ${p} vs ${seen.get(h.title)}`).toBe(false);
      seen.set(h.title, p);
      if (!/login|register|nope|terms|privacy|refund/.test(p)) {
        expect(h.desc, p).toBeTruthy();
        expect(h.canon, p).toContain('http');
        expect(h.robots ?? '').not.toMatch(/noindex/);
      }
    }
    console.log(JSON.stringify(results, null, 1));
    const d = (await api('/packages/sample-20-tests')).data;
    const prod = results['/packages/sample-20-tests'].ld.map((s) => JSON.parse(s)).flat().find((x: any) => x['@type'] === 'Product');
    expect(prod, 'Product JSON-LD').toBeTruthy();
    const offer = Array.isArray(prod.offers) ? prod.offers[0] : prod.offers;
    expect(String(offer.price)).toBe(money(d.price.amount));
    expect(offer.priceCurrency).toBe(d.price.currency);
    expect(results['/'].ld.length).toBeGreaterThan(0);
    // stale head after client-side navigation
    await page.goto('/packages/sample-20-tests');
    await page.waitForLoadState('networkidle');
    await page.getByRole('link', { name: /^about/i }).first().click();
    await page.waitForURL('**/about');
    await page.waitForTimeout(300);
    const a = await head(page);
    expect(a.canon).toContain('/about');
    expect(a.ld.join('')).not.toContain('Product');
    await page.goto('/terms');
    await page.waitForLoadState('networkidle');
    await page.getByRole('link', { name: /^about/i }).first().click();
    await page.waitForURL('**/about');
    await page.waitForTimeout(300);
    expect((await head(page)).robots ?? '').not.toMatch(/noindex/);
  });
});

test('reduced motion: nothing left hidden', async ({ page }) => {
  await cachedApi(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const hidden = await page.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => getComputedStyle(e).opacity === '0').length);
  expect(hidden).toBe(0);
  const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && Number(a.effect?.getTiming().duration) > 50).length);
  console.log('running animations under reduced motion:', running);
});

for (const w of WIDTHS)
  for (const p of PUBLIC)
    test(`no h-overflow ${p} @${w}`, async ({ page }) => {
      await cachedApi(page);
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto(p);
      await page.waitForLoadState('networkidle');
      const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      expect(o.sw).toBeLessThanOrEqual(o.cw);
    });

for (const theme of ['light', 'dark'] as const)
  for (const p of PUBLIC)
    test(`axe+shots ${p} ${theme}`, async ({ page }) => {
      await cachedApi(page);
      const errs: string[] = [];
      page.on('console', (m) => m.type() === 'error' && !/404|Failed to load resource/.test(m.text()) && errs.push(m.text()));
      page.on('pageerror', (e) => errs.push(String(e)));
      await page.emulateMedia({ colorScheme: theme });
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
      for (const w of [375, 1280]) {
        await page.setViewportSize({ width: w, height: 900 });
        await page.goto(p);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(600);
        expect(await page.locator('html').getAttribute('data-theme')).toBe(theme);
        if (['/', '/packages', '/packages/sample-20-tests', '/contact'].includes(p))
          await page.screenshot({ path: path.join(shots, `${slug(p)}-${theme}-${w}.png`), fullPage: true });
        if (w === 1280) {
          const r = await new AxeBuilder({ page }).analyze();
          const bad = r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''));
          expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
        }
      }
      expect(errs).toEqual([]);
    });
