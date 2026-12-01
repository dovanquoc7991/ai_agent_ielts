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

/**
 * Creates (or recreates) a user in the TEMP db. Accounts are onboarded by default, like every account
 * that existed before ADR-014; pass `onboarded: false` to get the required onboarding survey.
 */
export function makeUser(
  email: string,
  o: { name?: string; password?: string; verified?: boolean; status?: string; role?: string; onboarded?: boolean } = {},
) {
  const { name = 'Test User', password = PW, verified = true, status = 'ACTIVE', role = 'CUSTOMER', onboarded = true } = o;
  tinker(
    `DB::table("users")->where("email","${email}")->delete(); $u=new App\\Models\\User(["name"=>"${name}","email"=>"${email}","password"=>"${password}"]); ` +
      `$u->forceFill(["role"=>"${role}","status"=>"${status}","email_verified_at"=>${verified ? 'now()' : 'null'},"onboarding_completed_at"=>${onboarded ? 'now()' : 'null'}])->save(); echo $u->id;`,
  );
}

/**
 * Marks an existing account as onboarded. The demo customer is created by DemoCustomerSeeder after the
 * onboarding backfill migration, so on a fresh `migrate --seed` it starts with the survey; specs that
 * sign in as DEMO and expect the dashboard call this first.
 */
export function markOnboarded(email: string) {
  tinker(`DB::table("users")->where("email","${email}")->whereNull("onboarding_completed_at")->update(["onboarding_completed_at"=>now()]); echo "ok";`);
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

/**
 * Sign in, sign up and forgot password are steps of one dialog opened with `?auth=login|register|forgot`
 * over any page (the old /login, /register and /forgot-password URLs open it over the home page).
 * After sign-up the same dialog continues with the onboarding survey. Scope queries to it: the page
 * underneath can have its own email field (home contact form).
 */
export const authDialog = (page: Page) => page.locator('dialog.auth-dialog');

/** Opens the auth dialog at `kind` over `path` (default: the home page), optionally with `next`. */
export async function openAuth(page: Page, kind: 'login' | 'register' | 'forgot', o: { next?: string; path?: string } = {}) {
  const params = new URLSearchParams({ auth: kind });
  if (o.next !== undefined) params.set('next', o.next);
  await page.goto(`${o.path ?? '/'}?${params.toString()}`);
  await expect(authDialog(page)).toBeVisible();
}

/** Fills and submits the sign-in step of the dialog that is already open. */
export async function submitLogin(page: Page, email: string, password: string) {
  const dlg = authDialog(page);
  await dlg.getByLabel('Email').fill(email);
  await dlg.getByLabel(/^Password/).fill(password);
  await dlg.getByRole('button', { name: 'Sign In', exact: true }).click();
}

export async function uiLogin(page: Page, email: string, password: string, next?: string) {
  await openAuth(page, 'login', { next });
  await submitLogin(page, email, password);
}

/** Sign up through both register steps; the dialog then shows onboarding step 1 ("About you"). */
export async function uiRegister(page: Page, email: string, o: { name?: string; password?: string; next?: string } = {}) {
  const { name = 'Reggie Tester', password = PW } = o;
  await openAuth(page, 'register', { next: o.next });
  const dlg = authDialog(page);
  await dlg.getByLabel(/^Email/).fill(email);
  await dlg.getByRole('button', { name: 'Sign Up', exact: true }).click();
  await dlg.getByLabel(/Full name/).fill(name);
  await dlg.getByLabel(/^Password/).fill(password);
  await dlg.getByLabel(/Confirm password/).fill(password);
  await dlg.getByText('I agree to the Terms of Service and Privacy Policy').click();
  await dlg.getByRole('button', { name: 'Create account' }).click();
  await expect(dlg.getByRole('heading', { level: 2, name: 'About you' })).toBeVisible({ timeout: 15000 });
}

/**
 * Completes the four-step onboarding survey in the open dialog (required for new customer accounts,
 * ADR-014) and waits for the dialog to close. Defaults are valid answers; `examDate: null` ticks
 * "Not booked yet".
 */
export async function completeOnboarding(
  page: Page,
  o: { dateOfBirth?: string; gender?: string | null; avatar?: string; purpose?: string; level?: string; band?: string; examDate?: string | null } = {},
) {
  const { dateOfBirth = '2000-05-17', gender = 'Female', avatar = 'Fox', purpose = 'Study abroad', level = 'About 5.5-6.5', band = '7.0', examDate = null } = o;
  const dlg = authDialog(page);
  const step = (name: string) => expect(dlg.getByRole('heading', { level: 2, name })).toBeVisible();
  const next = (label = 'Continue') => dlg.getByRole('button', { name: label, exact: true }).click();
  await step('About you');
  await dlg.getByLabel(/Date of birth/).fill(dateOfBirth);
  if (gender) await dlg.getByRole('radio', { name: gender, exact: true }).check();
  await next();
  await step('Pick your avatar');
  await dlg.getByRole('radio', { name: avatar, exact: true }).check();
  await next();
  await step('Why IELTS?');
  await dlg.getByRole('radio', { name: purpose, exact: true }).check();
  await dlg.getByRole('radio', { name: level, exact: true }).check();
  await next();
  await step('Your target');
  await dlg.getByRole('radio', { name: band, exact: true }).check();
  if (examDate) await dlg.getByLabel(/Planned exam date/).fill(examDate);
  else await dlg.getByRole('checkbox', { name: 'Not booked yet' }).check();
  await next('Finish');
  await expect(dlg).toHaveCount(0, { timeout: 15000 });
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

/** Auth screens: the dialog steps (over the home page) and the remaining auth pages. */
export const AUTH_ROUTES = ['/?auth=login', '/?auth=register', '/?auth=forgot', '/reset-password?token=abc&email=a%40b.test', '/verify-email'];
export const DASH_ROUTES = ['/dashboard', '/dashboard/packages', '/dashboard/orders', '/dashboard/payments', '/dashboard/profile'];
export const WIDTHS = [320, 375, 768, 1024, 1280, 1920];
