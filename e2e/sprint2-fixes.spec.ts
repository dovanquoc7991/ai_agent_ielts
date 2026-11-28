import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const cache: Record<string, { status: number; body: string }> = {};
const cors = { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-credentials': 'true' };

test.beforeEach(async ({ page }) => {
  await page.route(/localhost:8000\/api\//, async (route) => {
    const url = route.request().url();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*' } });
    for (let i = 0; i < 3 && (!cache[url] || cache[url].status === 429); i++) {
      const r = await fetch(url, { headers: { Accept: 'application/json' } });
      cache[url] = { status: r.status, body: await r.text() };
      if (r.status === 429) await new Promise((x) => setTimeout(x, 20000));
    }
    await route.fulfill({ status: cache[url].status, contentType: 'application/json', headers: cors, body: cache[url].body });
  });
});

for (const theme of ['light', 'dark'] as const) {
  test(`packages overflow + switch hit area (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    for (const w of [320, 375, 768, 1024, 1280, 1920]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto('/packages');
      await page.waitForLoadState('networkidle');
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      console.log(`${theme} @${w}: scrollWidth=${m.sw} innerWidth=${m.iw}`);
      expect(m.sw, `${theme}@${w}`).toBeLessThanOrEqual(m.iw);
      // switch: in aside (>=1024) or in the sheet (mobile)
      const trig = page.getByRole('button', { name: /filter/i }).first(); const sheet = w < 1024 && (await trig.isVisible().catch(() => false)); if (sheet) {
        await page.getByRole('button', { name: /filter/i }).first().click();
        await page.getByRole('dialog').waitFor();
      }
      const sw = page.getByRole('switch', { name: /recommended only/i }).first();
      await expect(sw).toBeVisible();
      const box = await sw.evaluate((el) => {
        const target = el.closest('.switch') as HTMLElement; const lab = target.querySelector('label')!.getBoundingClientRect(); console.log('label', Math.round(lab.width) + 'x' + Math.round(lab.height) + ' track ' + Math.round(el.getBoundingClientRect().height));
        const r = target.getBoundingClientRect();
        const p = (target.closest('[role=dialog], aside, .filters') ?? document.body).getBoundingClientRect();
        return { w: r.width, h: r.height, left: r.left, right: r.right, pl: p.left, pr: p.right, vw: window.innerWidth };
      });
      console.log(`  switch hit area ${Math.round(box.w)}x${Math.round(box.h)} left=${Math.round(box.left)} right=${Math.round(box.right)} container=${Math.round(box.pl)}..${Math.round(box.pr)}`);
      expect(box.h).toBeGreaterThanOrEqual(44);
      expect(box.right).toBeLessThanOrEqual(box.vw + 0.5);
      expect(box.right).toBeLessThanOrEqual(box.pr + 0.5);
      expect(box.left).toBeGreaterThanOrEqual(-0.5);
      if (sheet) await page.keyboard.press('Escape');
    }
  });
  for (const p of ['/', '/packages']) {
    test(`axe ${p} ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
      await page.goto(p);
      await page.waitForLoadState('networkidle');
      const r = await new AxeBuilder({ page }).analyze();
      expect(r.violations.filter((v) => v.id === 'aria-prohibited-attr')).toEqual([]);
      expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')).map((v) => v.id)).toEqual([]);
    });
  }
}

test('Unlimited chip accessible name read once', async ({ page }) => {
  await page.goto('/packages');
  await page.waitForLoadState('networkidle');
  const chip = page.locator('.score-chip', { hasText: 'Unlimited' }).first();
  await expect(chip).toBeVisible();
  const info = await chip.evaluate((el) => ({
    ariaLabel: el.getAttribute('aria-label'),
    html: el.innerHTML,
    text: el.textContent,
  }));
  console.log('chip:', JSON.stringify(info));
  expect(info.ariaLabel).toBeNull();
  const snap = await chip.ariaSnapshot();
  console.log('chip aria snapshot:', snap);
  // accessible text: count occurrences of "Unlimited tests" readable to AT (not aria-hidden)
  const readable = await chip.evaluate((el) => {
    let out = '';
    const walk = (n: Node) => {
      if (n.nodeType === 3) out += n.textContent;
      else if (n instanceof Element && n.getAttribute('aria-hidden') !== 'true' && getComputedStyle(n).display !== 'none') n.childNodes.forEach(walk);
    };
    walk(el);
    return out.replace(/\s+/g, ' ').trim();
  });
  console.log('AT-readable text:', readable);
  expect(readable.match(/Unlimited tests/gi)?.length).toBe(1);
});
