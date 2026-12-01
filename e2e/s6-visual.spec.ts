import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import path from 'path';
import fs from 'fs';
import { admin, loggedIn as apiLogin, uniq, PW, ADMIN } from './s6-lib';
import { makeUser, resetThrottle, uiLogin, loggedIn, collectErrors } from './s3-helpers';

test.describe.configure({ mode: 'serial' });
test.setTimeout(900000);
const shots = path.resolve(__dirname, '../docs/qa/sprint-6');
fs.mkdirSync(shots, { recursive: true });
const WIDTHS = [320, 375, 768, 1024, 1280, 1920];

let custEmail = '';
let orderId = '';
let pendingOrderId = '';
let adminOrderId = '';
let packageId = 0;
let couponId = 0;
let userId = 0;

test.beforeAll(async () => {
  resetThrottle();
  custEmail = `${uniq('vis')}@example.test`;
  makeUser(custEmail, { name: 'Visual Tester' });
  const c = await apiLogin(custEmail, PW);
  const a = await admin();
  const pk = (await c.get('/api/v1/packages?per_page=50')).body.data;
  packageId = pk[0].id;
  for (const slug of ['sample-20-tests', 'sample-monthly-1', 'sample-hybrid-10-1m']) {
    await c.del('/api/v1/cart');
    await c.post('/api/v1/cart/items', { package_id: pk.find((p: any) => p.slug === slug).id });
    const o = (await c.post('/api/v1/checkout', { payment_method: 'manual', accept_terms: true })).body.data;
    if (slug !== 'sample-hybrid-10-1m') { await a.post(`/api/v1/admin/payments/${o.payment.id}/confirm`, {}); orderId = o.id; }
    else pendingOrderId = o.id;
  }
  await c.post('/api/v1/cart/items', { package_id: pk[1].id }); // leave something to check out
  adminOrderId = orderId;
  couponId = (await a.get('/api/v1/admin/coupons')).body.data[0].id;
  userId = (await a.get(`/api/v1/admin/users?q=${custEmail}`)).body.data[0].id;
  await c.post('/api/v1/contact', { name: 'V', email: 'v@example.test', subject: 'Visual subject', message: 'Visual test message long enough.' });
});

const PUBLIC = ['/', '/packages', '/packages/sample-20-tests', '/about', '/contact', '/terms', '/privacy', '/refund-policy', '/status', '/does-not-exist'];
// Sign in / sign up / forgot password are dialog steps over the home page; reset and verify are pages.
const AUTH = ['/?auth=login', '/?auth=register', '/?auth=forgot', '/reset-password?token=abc&email=a%40b.test', '/verify-email'];
const customerRoutes = () => ['/checkout', '/dashboard', '/dashboard/packages', '/dashboard/orders', `/dashboard/orders/${orderId}`, `/dashboard/orders/${pendingOrderId}`, `/orders/${pendingOrderId}/confirmation`, '/dashboard/payments', '/dashboard/profile'];
const adminRoutes = () => ['/admin', '/admin/packages', '/admin/packages/new', `/admin/packages/${packageId}`, '/admin/users', `/admin/users/${userId}`, '/admin/orders', `/admin/orders/${adminOrderId}`, '/admin/payments', '/admin/coupons', '/admin/coupons/new', `/admin/coupons/${couponId}`, '/admin/messages', '/admin/faq', '/admin/settings', '/admin/audit'];

const overflow = (page: Page) => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));
const slug = (r: string) => r.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'home';
async function settle(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(500);
}

async function sweep(page: Page, routes: string[], group: string, report: string[], opts: { tables?: boolean } = {}) {
  const errs = collectErrors(page);
  for (const r of routes) {
    for (const w of WIDTHS) {
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto(r);
      await settle(page);
      const o = await overflow(page);
      const bad = o.sw > o.cw + 1;
      if (bad) report.push(`OVERFLOW ${group} ${r} @${w}: scrollWidth ${o.sw} > ${o.cw}`);
      if (opts.tables && w <= 480) {
        const vis = await page.evaluate(() => Array.from(document.querySelectorAll('table')).filter((t) => { const s = getComputedStyle(t); const rc = t.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && rc.width > 0; }).length);
        if (vis) report.push(`TABLE-ON-MOBILE ${group} ${r} @${w}: ${vis} visible <table>`);
      }
      if (w === 375 || w === 1280) {
        for (const scheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
          await page.waitForTimeout(350);
          await page.screenshot({ path: path.join(shots, `${group}-${slug(r)}-${scheme}-${w}.png`), fullPage: true });
          const ax = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
          const sc = ax.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
          for (const v of sc) report.push(`AXE ${v.impact} ${group} ${r} ${scheme} @${w}: ${v.id} :: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' ; ')}`);
        }
      }
    }
  }
  const real = errs.filter((e) => !/Failed to load resource/.test(e));
  for (const e of real) report.push(`CONSOLE ${group}: ${e.slice(0, 200)}`);
  if (errs.length !== real.length) report.push(`INFO ${group}: ${errs.length - real.length} 4xx resource logs filtered`);
}

const REPORT = path.join(shots, 'visual-findings.txt');
const all: string[] = [];
test.afterAll(() => fs.writeFileSync(REPORT, all.join('\n') + '\n'));

test('VIS public + auth routes (guest)', async ({ page }) => {
  const rep: string[] = [];
  await sweep(page, PUBLIC, 'public', rep);
  await sweep(page, AUTH, 'auth', rep);
  all.push(...rep, `DONE public+auth: ${rep.length} findings`);
  expect(rep.filter((x) => !x.startsWith('INFO'))).toEqual([]);
});

test('VIS customer routes', async ({ page }) => {
  await uiLogin(page, custEmail, PW);
  await loggedIn(page);
  const rep: string[] = [];
  await sweep(page, customerRoutes(), 'customer', rep, { tables: true });
  all.push(...rep, `DONE customer: ${rep.length} findings`);
  expect(rep.filter((x) => !x.startsWith('INFO'))).toEqual([]);
});

test('VIS admin routes', async ({ page }) => {
  await uiLogin(page, ADMIN.email, ADMIN.password, '/admin');
  await page.waitForURL(/\/admin/, { timeout: 30000 });
  const rep: string[] = [];
  await sweep(page, adminRoutes(), 'admin', rep, { tables: true });
  all.push(...rep, `DONE admin: ${rep.length} findings`);
  expect(rep.filter((x) => !x.startsWith('INFO'))).toEqual([]);
});
void ({} as BrowserContext);
