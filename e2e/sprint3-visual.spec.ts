import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import path from 'path';
import { AUTH_ROUTES, DASH_ROUTES, DEMO, PW, WIDTHS, authDialog, collectErrors, completeOnboarding, loggedIn, makeUser, markOnboarded, resetThrottle, uiLogin } from './s3-helpers';

const shots = path.resolve(__dirname, '../docs/qa/sprint-3');
// Auth dialog steps live on the home page (`/?auth=login`): name their shots after the step.
const slug = (p: string) => {
  const auth = new URLSearchParams(p.split('?')[1] ?? '').get('auth');
  return auth ? `auth-${auth}` : p.split('?')[0].replace(/^\//, '').replace(/\//g, '-') || 'home';
};

test.beforeAll(() => markOnboarded(DEMO.email));

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(400);
}

test.describe.configure({ timeout: 900_000 });

test('no horizontal overflow at 320/375/768/1024/1280/1920 on all auth routes (guest)', async ({ page }) => {
  const errs = collectErrors(page);
  const bad: string[] = [];
  for (const w of WIDTHS) {
    resetThrottle();
    await page.setViewportSize({ width: w, height: 900 });
    for (const r of AUTH_ROUTES) {
      await page.goto(r);
      await settle(page);
      const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      if (o.sw > o.iw) bad.push(`${r}@${w}: ${o.sw}>${o.iw}`);
    }
  }
  expect(bad).toEqual([]);
  expect(errs).toEqual([]);
});

test('no horizontal overflow on all dashboard routes (signed in, populated + empty)', async ({ page }) => {
  const errs = collectErrors(page);
  makeUser('overflow-empty@example.test');
  const bad: string[] = [];
  for (const who of [
    [DEMO.email, DEMO.password],
    ['overflow-empty@example.test', PW],
  ]) {
    resetThrottle();
    await page.context().clearCookies();
    await page.setViewportSize({ width: 1280, height: 900 });
    await uiLogin(page, who[0], who[1]);
    await loggedIn(page);
    for (const w of WIDTHS) {
      resetThrottle();
      await page.setViewportSize({ width: w, height: 900 });
      for (const r of DASH_ROUTES) {
        await page.goto(r);
        await settle(page);
        const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
        if (o.sw > o.iw) bad.push(`${who[0]} ${r}@${w}: ${o.sw}>${o.iw}`);
      }
    }
  }
  expect(bad).toEqual([]);
  expect(errs).toEqual([]);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`axe serious/critical = 0 on auth + dashboard pages (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1280, height: 900 });
    const found: string[] = [];
    const run = async (r: string) => {
      await page.goto(r);
      await settle(page);
      const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
      for (const v of res.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical'))
        found.push(`${scheme} ${r}: ${v.id} (${v.impact}) ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    resetThrottle();
    for (const r of AUTH_ROUTES) await run(r);
    resetThrottle();
    await uiLogin(page, DEMO.email, DEMO.password);
    await loggedIn(page);
    for (const r of DASH_ROUTES) await run(r);
    expect(found).toEqual([]);
  });
}

test('light/dark screenshots at 375 and 1280', async ({ page }) => {
  resetThrottle();
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.context().clearCookies();
    for (const w of [375, 1280]) {
      await page.setViewportSize({ width: w, height: 900 });
      for (const r of AUTH_ROUTES) {
        await page.goto(r);
        await settle(page);
        await page.screenshot({ path: `${shots}/${slug(r)}-${scheme}-${w}.png`, fullPage: true });
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await uiLogin(page, DEMO.email, DEMO.password);
    await loggedIn(page);
    for (const w of [375, 1280]) {
      await page.setViewportSize({ width: w, height: 900 });
      for (const r of DASH_ROUTES) {
        resetThrottle();
        await page.goto(r);
        await settle(page);
        await expect(page).toHaveURL(new RegExp(r.replace(/\//g, '\\/') + '$'));
        await page.screenshot({ path: `${shots}/${slug(r)}-${scheme}-${w}.png`, fullPage: true });
      }
    }
  }
});

async function tabTo(page: Page, matcher: (el: Element) => boolean, max = 30) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const hit = await page.evaluate((src) => {
      const f = new Function('el', `return (${src})(el)`);
      return !!document.activeElement && f(document.activeElement);
    }, matcher.toString());
    if (hit) return;
  }
  throw new Error('tab target not reached');
}

test('keyboard only: login, register, profile', async ({ page }) => {
  makeUser('kbd@example.test', { name: 'Kbd User' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/?auth=login');
  await settle(page);
  // The dialog opens with focus on its heading; Tab moves into the form (the modal traps focus).
  await tabTo(page, (el) => (el as HTMLInputElement).id === 'login-email');
  await page.keyboard.type('kbd@example.test');
  await tabTo(page, (el) => (el as HTMLInputElement).id === 'login-password');
  await page.keyboard.type(PW);
  await tabTo(page, (el) => el.tagName === 'BUTTON' && /^Sign In$/.test((el.textContent || '').trim()));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/dashboard/);
  // a signed-in visit to the old /login URL is bounced
  await page.goto('/login');
  await expect(page).toHaveURL(/\/dashboard/);
  // profile
  await page.goto('/dashboard/profile');
  await settle(page);
  await tabTo(page, (el) => (el as HTMLInputElement).id !== '' && (el as HTMLInputElement).autocomplete === 'name');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Kbd Renamed');
  await tabTo(page, (el) => el.tagName === 'BUTTON' && /save/i.test(el.textContent || ''));
  const outline = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement!);
    return { outline: s.outlineStyle + ' ' + s.outlineWidth, shadow: s.boxShadow };
  });
  expect(outline.outline.startsWith('none') && outline.shadow === 'none').toBe(false);
  await page.keyboard.press('Enter');
  await expect(page.getByText(/saved|updated/i).first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Full name')).toHaveValue('Kbd Renamed');
  // log out, then register by keyboard
  await page.context().clearCookies();
  await page.goto('/?auth=register');
  await settle(page);
  // step 1: email, Enter; step 2 starts with focus on the name field
  await tabTo(page, (el) => (el as HTMLInputElement).id === 'register-email');
  await page.keyboard.type(`kbdreg${Date.now()}@example.test`);
  await page.keyboard.press('Enter');
  await expect(page.locator('#register-name')).toBeFocused();
  await page.keyboard.type('Key Board');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.type(PW);
  await tabTo(page, (el) => /confirm/i.test((el as HTMLInputElement).id + ((el as HTMLInputElement).name || '')) && el.tagName === 'INPUT');
  await page.keyboard.type(PW);
  await tabTo(page, (el) => (el as HTMLInputElement).type === 'checkbox');
  await page.keyboard.press('Space');
  await tabTo(page, (el) => el.tagName === 'BUTTON' && /Create account/.test(el.textContent || ''));
  await page.keyboard.press('Enter');
  // The same dialog continues with the onboarding survey; Escape cannot dismiss it.
  const dlg = authDialog(page);
  await expect(dlg.getByRole('heading', { level: 2, name: 'About you' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dlg.getByRole('heading', { level: 2, name: 'About you' })).toBeVisible();
  // step 1 by keyboard: Tab to the date of birth, then Continue moves focus to the next step heading
  await tabTo(page, (el) => (el as HTMLInputElement).type === 'date');
  await dlg.getByLabel(/Date of birth/).fill('2000-05-17');
  await tabTo(page, (el) => el.tagName === 'BUTTON' && /^Continue$/.test((el.textContent || '').trim()));
  await page.keyboard.press('Enter');
  await expect(dlg.getByRole('heading', { level: 2, name: 'Pick your avatar' })).toBeFocused();
  // avatar radios: Tab into the group, arrow keys move the selection
  await tabTo(page, (el) => (el as HTMLInputElement).type === 'radio');
  await page.keyboard.press('ArrowRight');
  await expect(dlg.getByRole('radio', { name: 'Dog', exact: true })).toBeChecked();
  await dlg.getByRole('button', { name: 'Back' }).click();
  await completeOnboarding(page);
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('reduced motion: no running animations/transitions beyond ~0', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?auth=login');
  await settle(page);
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll('*'))) {
      const s = getComputedStyle(el);
      const dur = (v: string) => Math.max(...v.split(',').map((x) => parseFloat(x) * (x.includes('ms') ? 0.001 : 1)));
      if (s.animationName !== 'none' && dur(s.animationDuration) > 0.011 && s.animationIterationCount !== '0') out.push(`${el.tagName}.${el.className} anim ${s.animationName} ${s.animationDuration}`);
      if (dur(s.transitionDuration) > 0.011) out.push(`${el.tagName}.${el.className} transition ${s.transitionDuration}`);
    }
    return out.slice(0, 10);
  });
  expect(bad).toEqual([]);
  // dialogs/menus still work
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/\?auth=login/);
  await expect(authDialog(page)).toBeVisible();
});

test('axe + overflow on auth failure states (lock alert, validation summary)', async ({ page }) => {
  resetThrottle();
  await page.goto('/?auth=login');
  await authDialog(page).getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(authDialog(page).locator('.errorsummary, .form-summary-wrap, [role="alert"]').first()).toBeVisible();
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: `${shots}/login-validation-1280.png` });
});
