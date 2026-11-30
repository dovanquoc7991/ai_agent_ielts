import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { expect, type Page } from '@playwright/test';

/** QA helpers. All DB access goes through `php artisan tinker` against the TEMP database (guarded). */
const BACKEND = path.resolve(__dirname, '../backend');
export const QA_DIR = process.env.QA_DIR || 'C:/Users/a5150405/AppData/Local/Temp/qa_s6';
export const LOG = `${QA_DIR}/server.log`;
export const PW = 'QaPassw0rd!2026';
export const DEMO = { email: 'qa-demo@example.test', password: 'QaDemoPass#2026x' };
export const API = 'http://localhost:8000/api/v1';

export function tinker(code: string): string {
  if (!String(process.env.DB_DATABASE || '').includes('qa_s6')) throw new Error('Refusing: DB_DATABASE is not the QA temp DB');
  const out = execFileSync('php', ['artisan', 'tinker', '--execute', code], { cwd: BACKEND, encoding: 'utf8', env: process.env });
  return out.trim().split('\n').pop() || '';
}

/** Clear throttle counters in the TEMP db cache (test hygiene only). */
export function resetThrottle() {
  tinker('DB::table("cache")->delete(); DB::table("cache_locks")->delete(); echo "ok";');
}

export function makeUser(email: string, o: { name?: string; password?: string; verified?: boolean; status?: string; role?: string } = {}) {
  const { name = 'Test User', password = PW, verified = true, status = 'ACTIVE', role = 'CUSTOMER' } = o;
  tinker(
    `DB::table("users")->where("email","${email}")->delete(); $u=new App\\Models\\User(["name"=>"${name}","email"=>"${email}","password"=>"${password}"]); ` +
      `$u->forceFill(["role"=>"${role}","status"=>"${status}","email_verified_at"=>${verified ? 'now()' : 'null'}])->save(); echo $u->id;`,
  );
}

export function setStatus(email: string, status: string) {
  tinker(`DB::table("users")->where("email","${email}")->update(["status"=>"${status}"]); echo "ok";`);
}
export function killSessions(email: string) {
  return tinker(`$id=DB::table("users")->where("email","${email}")->value("id"); echo DB::table("sessions")->where("user_id",$id)->delete();`);
}
export function setVerifySetting(value: boolean) {
  tinker(
    `$s=App\\Models\\WebsiteSetting::where("key","email_verification_required_for_checkout")->first(); $s->value=${value ? 'true' : 'false'}; $s->save(); Cache::flush(); echo json_encode($s->fresh()->value);`,
  );
}
export function logSize(): number {
  return fs.existsSync(LOG) ? fs.statSync(LOG).size : 0;
}
export function logSince(offset: number): string {
  const buf = fs.readFileSync(LOG);
  return buf.subarray(offset).toString('utf8');
}
/** Waits for a mail link in the log mailer output after `offset`. */
export async function mailLink(kind: 'verify-email' | 'reset-password', offset: number): Promise<string> {
  const re = kind === 'verify-email' ? /http:\/\/localhost:5173\/verify-email\?id=\d+&hash=[a-f0-9]+&expires=\d+&signature=[a-f0-9]+/ : /http:\/\/localhost:5173\/reset-password\?token=[a-f0-9]+&email=[^\s"&)\]]+/;
  for (let i = 0; i < 40; i++) {
    const m = logSince(offset).match(re);
    if (m) return m[0];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('mail link not found in log');
}

export async function uiLogin(page: Page, email: string, password: string, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : '/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
}
/**
 * Signed in: the public header account menu, or the dashboard shell (no top header since the 3-column
 * layout). In the shell the "Account actions" kebab is visible from 1024px; below that the sidebar is
 * a closed drawer, so its "Open navigation" button is the visible signal.
 */
export function signedInMarker(page: Page) {
  return page
    .getByRole('button', { name: /account menu/i })
    .or(page.getByRole('button', { name: 'Account actions' }))
    .or(page.getByRole('button', { name: 'Open navigation' }))
    .filter({ visible: true })
    .first();
}
export async function loggedIn(page: Page) {
  await expect(signedInMarker(page)).toBeVisible({ timeout: 15000 });
}

/** The dashboard sidebar nav (also the drawer content below 1024px). */
export const dashboardNav = (page: Page) => page.getByRole('navigation', { name: 'Dashboard navigation' });

/** Opens the dashboard "Account actions" (kebab) menu, opening the drawer first below 1024px. */
export async function openAccountActions(page: Page) {
  const openNav = page.getByRole('button', { name: 'Open navigation' });
  if (await openNav.isVisible()) {
    await openNav.click();
    await expect(page.getByRole('dialog', { name: 'Dashboard navigation' })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Account actions' }).click();
  await expect(page.getByRole('menu')).toBeVisible();
}

export function collectErrors(page: Page): string[] {
  const errs: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    // Browser logs failed expected 4xx responses as console errors; those are asserted at the HTTP level.
    if (/Failed to load resource: the server responded with a status of (4\d\d)/.test(t)) return;
    errs.push(t);
  });
  page.on('pageerror', (e) => errs.push('pageerror: ' + String(e)));
  return errs;
}

export const AUTH_ROUTES = ['/login', '/register', '/forgot-password', '/reset-password?token=abc&email=a%40b.test', '/verify-email'];
export const DASH_ROUTES = ['/dashboard', '/dashboard/packages', '/dashboard/orders', '/dashboard/payments', '/dashboard/profile'];
export const WIDTHS = [320, 375, 768, 1024, 1280, 1920];
