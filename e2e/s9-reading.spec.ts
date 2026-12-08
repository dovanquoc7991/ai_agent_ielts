import { test, expect, type Page } from '@playwright/test';
import { loggedIn as apiLoggedIn, uniq, PW } from './s6-lib';
import { collectErrors, makeUser, resetThrottle, tinker, uiLogin } from './s3-helpers';

/**
 * Sprint 9 student exam UI: Reading Skill Test and Part Test (catalog skill switch, detail, split-pane player, result).
 * Needs the running QA stack (frontend on :5173, API on :8000) and the QA temp database (see s3-helpers), and the
 * backend support for skill=READING sets. Seeding goes through the admin API and tinker.
 *
 * NOT RUN when it was written: it needs the QA stack and the Sprint 9 backend, which were not available to the
 * frontend author. Selectors follow the roles and names of the Vitest tests (ReadingPlayer.test.tsx).
 */
test.describe.configure({ mode: 'serial' });
test.setTimeout(180000);

let adminEmail: string;
let studentEmail: string;
const skillTestTitle = uniq('QA Reading Skill Test ');
const partTestTitle = uniq('QA Reading Part Test ');

/** About 400 words, several paragraphs: long enough that the passage pane scrolls at 900px height. */
const paragraph = (n: number) => `<p>Paragraph ${n}. ${'The old harbour town grew slowly around its market and its tide mill. '.repeat(6)}</p>`;
const BODY = Array.from({ length: 14 }, (_, i) => paragraph(i + 1)).join('');

function grantEntitlement(email: string) {
  tinker(
    `$u=App\\Models\\User::where("email","${email}")->first(); ` +
      `App\\Models\\UserEntitlement::factory()->create(["user_id"=>$u->id,"package_id"=>App\\Models\\Package::query()->value("id"),"tests_total"=>20,"tests_used"=>0,"expires_at"=>now()->addDays(20)]); echo "ok";`,
  );
}

async function seedSet(adm: Awaited<ReturnType<typeof apiLoggedIn>>, kind: 'SKILL_TEST' | 'PART_TEST', title: string) {
  const passage = await adm.post('/api/v1/admin/passages', {
    skill: 'READING',
    module: 'ACADEMIC',
    title: uniq('QA passage '),
    body: BODY,
    status: 'READY',
    source: 'QA seed',
    confirm_original: true,
  });
  expect(passage.status, passage.text).toBe(201);
  const tfng = await adm.post('/api/v1/admin/question-groups', {
    skill: 'READING',
    module: 'ACADEMIC',
    question_type: 'TRUE_FALSE_NOT_GIVEN',
    passage_id: passage.body.data.id,
    title: uniq('QA tfng '),
    instruction: 'Do the following statements agree with the passage?',
    payload: {},
    status: 'READY',
    source: 'QA seed',
    confirm_original: true,
    questions: [
      { payload: { statement: 'The town began as a market.' }, answers: [{ value: 'TRUE' }], marks: 1, explanation: { en: 'The first paragraph says so.' } },
      { payload: { statement: 'The harbour never froze.' }, answers: [{ value: 'NOT_GIVEN' }], marks: 1 },
    ],
  });
  expect(tfng.status, tfng.text).toBe(201);
  const headings = await adm.post('/api/v1/admin/question-groups', {
    skill: 'READING',
    module: 'ACADEMIC',
    question_type: 'MATCHING_HEADINGS',
    passage_id: passage.body.data.id,
    title: uniq('QA headings '),
    instruction: 'Choose the correct heading for each paragraph.',
    payload: { options: [{ label: 'i', text: 'The first settlers' }, { label: 'ii', text: 'A change of climate' }, { label: 'iii', text: 'Lessons for today' }], options_reusable: false, items_heading: 'Paragraphs', options_heading: 'List of Headings' },
    status: 'READY',
    source: 'QA seed',
    confirm_original: true,
    questions: [
      { payload: { prompt: 'Paragraph A' }, answers: [{ value: 'i' }], marks: 1 },
      { payload: { prompt: 'Paragraph B' }, answers: [{ value: 'ii' }], marks: 1 },
    ],
  });
  expect(headings.status, headings.text).toBe(201);
  const set = await adm.post('/api/v1/admin/exam-sets', { title, kind, skill: 'READING', module: 'ACADEMIC' });
  expect(set.status, set.text).toBe(201);
  const setId = set.body.data.id;
  let version = (set.body.data.versions ?? [])[0]?.version;
  if (!version) {
    const v = await adm.post(`/api/v1/admin/exam-sets/${setId}/versions`);
    expect(v.status, v.text).toBe(201);
    version = v.body.data.version;
  }
  const patch = await adm.patch(`/api/v1/admin/exam-sets/${setId}/versions/${version}`, {
    allowed_modes: [kind],
    // The Skill Test keeps the mode default on purpose (section timer = exam.section_seconds.READING, 3600 s), so the
    // spec covers that default; the Part Test sets an explicit timer.
    ...(kind === 'PART_TEST' ? { config: { PART_TEST: { timer: { seconds: 3600 } } } } : {}),
    sections: [
      {
        skill: 'READING',
        title: 'Reading',
        parts: [{ label: 'Passage 1', passage_id: passage.body.data.id, items: [{ question_group_id: tfng.body.data.id }, { question_group_id: headings.body.data.id }] }],
      },
    ],
  });
  expect(patch.status, patch.text).toBe(200);
  const pub = await adm.post(`/api/v1/admin/exam-sets/${setId}/versions/${version}/publish`);
  expect(pub.status, pub.text).toBe(200);
}

test.beforeAll(async () => {
  resetThrottle();
  adminEmail = `${uniq('s9adm')}@example.test`;
  studentEmail = `${uniq('s9stu')}@example.test`;
  makeUser(adminEmail, { role: 'ADMIN', name: 'QA Admin S9' });
  makeUser(studentEmail, { name: 'QA Student S9' });
  grantEntitlement(studentEmail);
  const adm = await apiLoggedIn(adminEmail, PW);
  await seedSet(adm, 'SKILL_TEST', skillTestTitle);
  await seedSet(adm, 'PART_TEST', partTestTitle);
});

async function openReadingExam(page: Page, title: string) {
  await page.goto('/dashboard/exams?skill=READING');
  await page.getByRole('link', { name: new RegExp(title) }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible({ timeout: 20000 });
}

async function startExam(page: Page) {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page).toHaveURL(/\/exam\/attempts\//, { timeout: 20000 });
  await expect(page.getByRole('navigation', { name: 'Questions' })).toBeVisible({ timeout: 20000 });
}

const submit = async (page: Page) => {
  await page.getByRole('button', { name: 'Review' }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Submit', exact: true }).click();
};

test('catalog skill switch lists Reading sets and the detail page has no audio wording', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await uiLogin(page, studentEmail, PW);
  await page.goto('/dashboard/exams');
  await page.getByRole('tab', { name: 'Reading' }).click();
  await expect(page.getByRole('heading', { name: skillTestTitle })).toBeVisible({ timeout: 20000 });
  await page.getByRole('link', { name: new RegExp(skillTestTitle) }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: skillTestTitle })).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByText(/audio|recording|headphones/i)).toHaveCount(0);
});

for (const viewport of [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'tablet', width: 820, height: 1180 },
]) {
  test(`Skill Test (${viewport.name}): timed by the Reading section default, answer, survive a refresh, submit, read the result with explanations`, async ({ page }) => {
    const errs = collectErrors(page);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/');
    await uiLogin(page, studentEmail, PW);
    await openReadingExam(page, skillTestTitle);
    await startExam(page);

    // The page itself never scrolls and nothing overflows sideways.
    const noPageScroll = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth);
    expect(noPageScroll).toBe(true);
    await expect(page.locator('header.hdr')).toHaveCount(0);

    // SKILL_TEST enforces the section timer; with no timer.seconds a Reading set gets exam.section_seconds.READING (3600 s).
    const timer = page.getByRole('button', { name: /Time remaining: (1:00:00|59:\d\d)/ });
    await expect(timer).toBeVisible();

    if (viewport.width >= 1024) {
      await expect(page.getByRole('region', { name: /Reading passage 1/ })).toBeVisible();
      await expect(page.getByRole('separator', { name: 'Resize the passage and question panes' })).toBeVisible();
    } else {
      // 820px is wide enough for two 360px panes; below 732px the tabs take over (covered by the Vitest tests).
      await expect(page.getByRole('region', { name: /Reading passage 1/ })).toBeVisible();
    }

    // The passage scrolls on its own; the questions pane does not move.
    const passagePane = page.locator('#xp-passage');
    await passagePane.evaluate((el) => (el.scrollTop = 600));
    expect(await passagePane.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await page.locator('#xp-questions').evaluate((el) => el.scrollTop)).toBe(0);

    await page.getByRole('radio', { name: 'TRUE', exact: true }).first().check();
    await page.getByRole('button', { name: 'i. The first settlers' }).click();
    await page.getByRole('button', { name: /^Question 3/ }).first().click();
    await expect(page.getByRole('img', { name: 'Saved', exact: true })).toBeVisible({ timeout: 15000 });

    await page.reload();
    await expect(page.getByRole('radio', { name: 'TRUE', exact: true }).first()).toBeChecked({ timeout: 20000 });
    await expect(page.getByRole('button', { name: /^Question 3: i\./ })).toBeVisible();
    // The countdown is still shown after the reload (it is derived from the server deadline).
    await expect(timer).toBeVisible();

    await submit(page);
    await expect(page.getByRole('heading', { name: 'Your answers were submitted' })).toBeVisible({ timeout: 20000 });
    await page.getByRole('link', { name: 'View result' }).click();
    await expect(page.getByText('Raw score')).toBeVisible({ timeout: 20000 });
    // Feedback after submit with explanations (SKILL_TEST default).
    await expect(page.getByText('The first paragraph says so.')).toBeVisible();
    expect(errs.filter((e) => !/favicon/i.test(e))).toEqual([]);
  });
}

test('divider: keyboard resize on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await uiLogin(page, studentEmail, PW);
  await openReadingExam(page, skillTestTitle);
  await startExam(page);
  const divider = page.getByRole('separator', { name: 'Resize the passage and question panes' });
  await expect(divider).toHaveAttribute('aria-valuenow', '50');
  await divider.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(divider).toHaveAttribute('aria-valuenow', '45');
  await page.keyboard.press('Home');
  const min = Number(await divider.getAttribute('aria-valuemin'));
  await expect(divider).toHaveAttribute('aria-valuenow', String(min));
  // Each pane stays at least 360px wide.
  const widths = await page.evaluate(() => [document.getElementById('xp-passage')?.getBoundingClientRect().width ?? 0, document.getElementById('xp-questions')?.getBoundingClientRect().width ?? 0]);
  expect(Math.min(...widths)).toBeGreaterThanOrEqual(359);
});

test('narrow screen: Passage / Questions tabs, no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/');
  await uiLogin(page, studentEmail, PW);
  await openReadingExam(page, skillTestTitle);
  await startExam(page).catch(async () => {
    // On a phone the footer navigator is a button that opens a sheet, so the navigation landmark may be hidden.
    await expect(page).toHaveURL(/\/exam\/attempts\//);
  });
  await expect(page.getByRole('tablist', { name: 'Passage and questions' })).toBeVisible({ timeout: 20000 });
  await page.getByRole('tab', { name: 'Questions' }).click();
  await expect(page.getByRole('radio', { name: 'TRUE', exact: true }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('tab', { name: 'Passage' }).click();
  await expect(page.getByRole('region', { name: /Reading passage 1/ })).toBeVisible();
});

test('Part Test: no explanations in the result, and no audio start screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await uiLogin(page, studentEmail, PW);
  await openReadingExam(page, partTestTitle);
  await startExam(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('radio', { name: 'False', exact: true }).first().check();
  await submit(page);
  await page.getByRole('link', { name: 'View result' }).click();
  await expect(page.getByText('Raw score')).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('Correct answer')).toHaveCount(0);
  await expect(page.getByText('The first paragraph says so.')).toHaveCount(0);
});
