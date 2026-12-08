import { test, expect } from '@playwright/test';
import { loggedIn as apiLoggedIn, uniq, PW } from './s6-lib';
import { collectErrors, makeUser, resetThrottle, uiLogin } from './s3-helpers';

/**
 * Sprint 7 admin UI: Question Bank + Exam sets (composer, validate, publish, preview).
 * Needs the running QA stack (frontend on :5173, API on :8000). Seeding goes through the admin API so the
 * browser steps stay short; the UI steps are what this spec verifies.
 */
test.describe.configure({ mode: 'serial' });
test.setTimeout(180000);

let adminEmail: string;
let customerEmail: string;
let setId: string;
let versionNumber: number;
const title = uniq('QA group ');
const passageTitle = uniq('QA passage ');

test.beforeAll(async () => {
  resetThrottle();
  adminEmail = `${uniq('s7adm')}@example.test`;
  customerEmail = `${uniq('s7cus')}@example.test`;
  makeUser(adminEmail, { role: 'ADMIN', name: 'QA Admin S7' });
  makeUser(customerEmail, { name: 'QA Customer S7' });

  const adm = await apiLoggedIn(adminEmail, PW);
  // Publishing needs (ExamPublishService): a Reading part bound to a READY passage with text and the
  // originality confirmation, and groups that are READY, confirmed, keyed and bound to that same passage.
  const passage = await adm.post('/api/v1/admin/passages', {
    skill: 'READING',
    module: 'ACADEMIC',
    title: passageTitle,
    body: '<p>QA passage text.</p>',
    status: 'READY',
    source: 'QA seed',
    confirm_original: true,
  });
  expect(passage.status, passage.text).toBe(201);
  const group = await adm.post('/api/v1/admin/question-groups', {
    skill: 'READING',
    module: 'ACADEMIC',
    question_type: 'MULTIPLE_CHOICE_SINGLE',
    passage_id: passage.body.data.id,
    title,
    instruction: 'Choose the correct answer.',
    payload: {},
    status: 'READY',
    source: 'QA seed',
    confirm_original: true,
    questions: [{ payload: { prompt: 'Which?', options: [{ label: 'A', text: 'One' }, { label: 'B', text: 'Two' }] }, answers: [{ value: 'A' }], marks: 1 }],
  });
  expect(group.status, group.text).toBe(201);
  const set = await adm.post('/api/v1/admin/exam-sets', { title: uniq('QA set '), kind: 'SKILL_TEST', skill: 'READING', module: 'ACADEMIC' });
  expect(set.status, set.text).toBe(201);
  setId = set.body.data.id;
  versionNumber = (set.body.data.versions ?? [])[0]?.version;
  if (!versionNumber) {
    const v = await adm.post(`/api/v1/admin/exam-sets/${setId}/versions`);
    expect(v.status, v.text).toBe(201);
    versionNumber = v.body.data.version;
  }
  const patch = await adm.patch(`/api/v1/admin/exam-sets/${setId}/versions/${versionNumber}`, {
    allowed_modes: ['SKILL_TEST'],
    sections: [
      { skill: 'READING', title: 'Reading', parts: [{ label: 'Part 1', passage_id: passage.body.data.id, items: [{ question_group_id: group.body.data.id }] }] },
    ],
  });
  expect(patch.status, patch.text).toBe(200);
});

test('admin: bank list, composer, validate, preview (keys off by default, on demand) and publish', async ({ page }) => {
  const errs = collectErrors(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await uiLogin(page, adminEmail, PW);

  await page.goto('/admin/question-bank?tab=groups');
  await expect(page.getByRole('link', { name: title })).toBeVisible({ timeout: 20000 });

  await page.goto(`/admin/exam-sets/${setId}`);
  await page.getByRole('link', { name: `Version ${versionNumber}`, exact: true }).click();
  await expect(page.getByRole('link', { name: title })).toBeVisible({ timeout: 20000 });

  await page.getByRole('button', { name: 'Validate' }).click();
  await expect(page.getByText('No problems found')).toBeVisible();

  await page.getByRole('link', { name: 'Preview', exact: true }).click();
  await expect(page.getByText('Preview - no attempt is created')).toBeVisible();
  await expect(page.getByText('Which?')).toBeVisible();
  await expect(page.getByText('Answer:')).toHaveCount(0);
  await page.getByRole('checkbox', { name: /Show answer keys/ }).check();
  await expect(page.getByText('Answer:')).toBeVisible();

  // The preview toggles use replaced history entries, so do not rely on Back counts: open the version page
  // (where Publish lives) explicitly.
  await page.goto(`/admin/exam-sets/${setId}/versions/${versionNumber}`);

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('This version is Published and read-only')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create new draft version' })).toBeVisible();
  expect(errs.filter((e) => !/favicon/.test(e))).toEqual([]);
});

test('customer cannot open the question bank or exam sets (403 page, UI is not a security control)', async ({ page }) => {
  resetThrottle();
  await page.goto('/');
  await uiLogin(page, customerEmail, PW);
  for (const path of ['/admin/question-bank', '/admin/exam-sets']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: "You don't have access to this page" })).toBeVisible({ timeout: 20000 });
  }
});
