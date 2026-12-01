import { test, expect, type Page } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import { admin, uniq, PW } from './s6-lib';
import { authDialog, completeOnboarding, logSize, mailLink, resetThrottle, uiLogin, loggedIn, collectErrors } from './s3-helpers';

test.setTimeout(240000);
const shots = path.resolve(__dirname, '../docs/qa/sprint-6');
fs.mkdirSync(shots, { recursive: true });

async function buyNowFromPackages(page: Page, name: RegExp) {
  await page.goto('/packages');
  const card = page.locator('article').filter({ hasText: name }).first();
  await expect(card).toBeVisible({ timeout: 30000 });
  await card.getByRole('button', { name: /buy now/i }).click();
}

test('CORE: guest Buy now -> register -> Buy now -> verify -> coupon -> manual checkout -> admin confirm -> My Packages', async ({ page, browser }) => {
  resetThrottle();
  const errs = collectErrors(page);
  const a = await admin();
  const code = ('UI' + uniq('c')).toUpperCase().slice(0, 12);
  expect((await a.post('/api/v1/admin/coupons', { code, discount_type: 'PERCENT', discount_value: 25, usage_limit_per_user: 1 })).status).toBe(201);
  const setPriv = await a.patch('/api/v1/admin/settings', { settings: { payment_manual_instructions: 'Transfer to QA bank and quote the order number.', payment_manual_instruction_fields: [{ label: 'IBAN', value: 'QA00 1234' }] } });
  expect(setPriv.status).toBe(200);

  // 1. guest Buy now opens the sign-in dialog over the catalog, keeping the package in next
  await buyNowFromPackages(page, /20 Tests Pack/);
  await page.waitForURL(/\/packages\?(.*&)?auth=login/, { timeout: 30000 });
  expect(new URL(page.url()).searchParams.get('next')).toMatch(/^\/checkout\?package=/);
  const authDlg = authDialog(page);
  await expect(authDlg).toBeVisible();
  await page.screenshot({ path: path.join(shots, 'core-1-guest-buy-now.png'), fullPage: true });

  // 2. register (unverified) in the same dialog ("Sign Up" switches the step and keeps next), then onboarding
  const email = `${uniq('core')}@example.test`;
  const off = logSize();
  await authDlg.getByRole('button', { name: 'Sign Up', exact: true }).click();
  await expect(page).toHaveURL(/[?&]auth=register/);
  // step 1: email only, then the full form
  await authDlg.getByLabel(/^Email/).fill(email);
  await authDlg.getByRole('button', { name: 'Sign Up', exact: true }).click();
  await authDlg.getByLabel(/Full name/).fill('Core Flow');
  await authDlg.getByLabel(/^Password/).fill(PW);
  await authDlg.getByLabel(/Confirm password/).fill(PW);
  await authDlg.getByLabel(/I agree to the Terms/).check();
  await authDlg.getByRole('button', { name: 'Create account' }).click();
  await completeOnboarding(page);
  // Onboarding lands on next: checkout for that package.
  await page.waitForURL(/\/checkout/, { timeout: 30000 });
  await loggedIn(page);
  await page.screenshot({ path: path.join(shots, 'core-2-registered.png') });

  // 3. signed in, Buy now goes straight to checkout with exactly that package
  await buyNowFromPackages(page, /20 Tests Pack/);
  await page.waitForURL(/\/checkout$/, { timeout: 30000 });
  await expect(page.getByText('20 Tests Pack').first()).toBeVisible();

  // 4. unverified checkout is blocked, then verify via the mail link
  const link = await mailLink('verify-email', off);
  await page.screenshot({ path: path.join(shots, 'core-3-unverified-checkout.png') });
  await page.goto(link);
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/verified|confirmed/i).first()).toBeVisible({ timeout: 20000 });

  // 5. coupon + checkout (the server cart still holds the package)
  await page.goto('/checkout');
  await expect(page.getByRole('heading', { name: /checkout/i }).first()).toBeVisible();
  await expect(page.getByText('20 Tests Pack').first()).toBeVisible();
  await page.getByRole('textbox', { name: 'Coupon code' }).fill(code.toLowerCase());
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByText(/25% off/i).first()).toBeVisible({ timeout: 15000 });
  await page.screenshot({ path: path.join(shots, 'core-4-coupon.png'), fullPage: true });
  await page.getByRole('radio', { name: /bank transfer/i }).check();
  await page.getByRole('checkbox', { name: /terms|agree/i }).check();
  await page.screenshot({ path: path.join(shots, 'core-5-checkout.png'), fullPage: true });
  await page.getByRole('button', { name: /place order/i }).click();
  await page.waitForURL(/\/orders\/[^/]+\/confirmation/, { timeout: 30000 });
  await expect(page.getByText('QA00 1234').first()).toBeVisible();
  await expect(page.getByText(/ORD-[A-Z0-9]{8}/).first()).toBeVisible();
  await expect(page.getByText(/pending|awaiting/i).first()).toBeVisible();
  const number = (await page.locator('body').innerText()).match(/ORD-[A-Z0-9]{8}/)![0];
  await page.screenshot({ path: path.join(shots, 'core-6-confirmation.png'), fullPage: true });

  // 6. still no entitlement
  await page.goto('/dashboard/packages');
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('20 Tests Pack')).toHaveCount(0);

  // 7. admin logs in through the UI and verifies the payment
  const actx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const ap = await actx.newPage();
  const aerrs = collectErrors(ap);
  await uiLogin(ap, 'qa-admin@example.test', 'QaAdminPass#2026x', '/admin/orders');
  await ap.waitForURL(/\/admin\/orders/, { timeout: 30000 });
  await ap.getByRole('link', { name: new RegExp(number) }).first().click();
  await expect(ap.getByRole('button', { name: 'Verify payment' })).toBeVisible({ timeout: 20000 });
  await ap.screenshot({ path: path.join(shots, 'core-7-admin-order.png'), fullPage: true });
  await ap.getByRole('button', { name: 'Verify payment' }).click();
  const dlg = ap.getByRole('dialog');
  const cb = dlg.getByRole('checkbox');
  if (await cb.count()) await cb.first().check();
  await dlg.getByRole('button', { name: /verify|confirm/i }).last().click();
  await expect(ap.getByText(/confirmed|paid/i).first()).toBeVisible({ timeout: 20000 });
  await ap.screenshot({ path: path.join(shots, 'core-8-admin-confirmed.png'), fullPage: true });

  // 8. customer sees paid + entitlement
  await page.goto('/dashboard/orders');
  await expect(page.getByText(number).first()).toBeVisible();
  await expect(page.getByText(/paid/i).first()).toBeVisible();
  await page.goto('/dashboard/packages');
  await expect(page.getByText('20 Tests Pack').first()).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(/20/).first()).toBeVisible();
  await page.screenshot({ path: path.join(shots, 'core-9-my-packages.png'), fullPage: true });
  await page.goto('/dashboard');
  await page.screenshot({ path: path.join(shots, 'core-10-overview.png'), fullPage: true });
  expect(errs, errs.join('\n')).toEqual([]);
  expect(aerrs, aerrs.join('\n')).toEqual([]);
  await actx.close();
});

test('CORE: test provider - Complete test payment in the UI, cancel own pending order in the UI', async ({ page }) => {
  resetThrottle();
  const { makeUser } = await import('./s3-helpers');
  const email = `${uniq('tp')}@example.test`;
  makeUser(email);
  await uiLogin(page, email, PW);
  await loggedIn(page);
  await addFromPackages(page, /Starter 5 Tests/);
  await page.goto('/checkout');
  await page.getByRole('radio', { name: /test payment/i }).check();
  await page.getByRole('checkbox', { name: /terms|agree/i }).check();
  await page.getByRole('button', { name: /place order/i }).click();
  await page.waitForURL(/\/confirmation/, { timeout: 30000 });
  await expect(page.getByText(/test/i).first()).toBeVisible();
  await page.screenshot({ path: path.join(shots, 'core-11-test-provider.png'), fullPage: true });
  await page.getByRole('button', { name: /complete test payment/i }).click();
  await expect(page.getByText(/paid|confirmed/i).first()).toBeVisible({ timeout: 20000 });
  await page.goto('/dashboard/packages');
  await expect(page.getByText('Starter 5 Tests').first()).toBeVisible({ timeout: 20000 });
  // cancel
  await addFromPackages(page, /Starter 5 Tests/);
  await page.goto('/checkout');
  await page.getByRole('radio', { name: /bank transfer/i }).check();
  await page.getByRole('checkbox', { name: /terms|agree/i }).check();
  await page.getByRole('button', { name: /place order/i }).click();
  await page.waitForURL(/\/confirmation/, { timeout: 30000 });
  await page.getByRole('button', { name: /cancel order/i }).click();
  const d = page.getByRole('dialog');
  await d.getByRole('button', { name: /cancel order|yes/i }).last().click();
  await expect(page.getByText(/cancelled/i).first()).toBeVisible({ timeout: 20000 });
});
