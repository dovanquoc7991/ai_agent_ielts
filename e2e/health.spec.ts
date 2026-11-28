import { test, expect } from '@playwright/test';
import path from 'path';

const shots = path.resolve(__dirname, '../docs/qa');
const API = '**/api/health';

test('loading -> ok, no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const reqs: string[] = [];
  page.on('request', (r) => r.url().includes(':8000/api/health') && reqs.push(r.url()));
  // delay to observe loading
  await page.route(API, async (route) => { await new Promise((r) => setTimeout(r, 800)); await route.continue(); });
  await page.goto('/status');
  await expect(page.locator('.health').getByText(/Checking/i)).toBeVisible();
  await expect(page.locator('.health').getByRole('status')).toContainText(/ok/i);
  expect(reqs[0]).toContain('localhost:8000/api/health');
  expect(errors.filter((e) => /cors|blocked|access-control/i.test(e))).toEqual([]);
  expect(errors).toEqual([]);
});

test('error -> retry -> error -> recovery', async ({ page }) => {
  await page.route(API, (route) => route.abort());
  await page.goto('/status');
  await expect(page.locator('.health').getByRole('alert')).toBeVisible();
  const retry = page.getByRole('button', { name: /retry/i });
  await expect(retry).toBeVisible();
  await page.screenshot({ path: path.join(shots, 'health-error-1280.png') });
  await page.unroute(API);
  await page.route(API, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"x"}' }));
  await retry.click();
  await expect(page.locator('.health').getByRole('alert')).toBeVisible();
  await page.unroute(API);
  await retry.click();
  await expect(page.locator('.health').getByRole('status')).toContainText(/ok/i);
  await expect(page.locator('.health').getByRole('alert')).toHaveCount(0);
});

for (const [name, width, height] of [['375', 375, 667], ['768', 768, 1024], ['1280', 1280, 800]] as const) {
  test(`screenshot ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/status');
    await expect(page.locator('.health').getByRole('status')).toContainText(/ok/i);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
    await page.screenshot({ path: path.join(shots, `health-ok-${name}.png`) });
  });
}
