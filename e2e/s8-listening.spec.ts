import { test, expect, type Page } from '@playwright/test';
import { loggedIn as apiLoggedIn, uniq, PW } from './s6-lib';
import { collectErrors, makeUser, resetThrottle, tinker, uiLogin } from './s3-helpers';

/**
 * Sprint 8 student exam UI: Listening Skill Test and Part Test (catalog, detail, player, result).
 * Needs the running QA stack (frontend on :5173, API on :8000) and the QA temp database (see s3-helpers).
 * Seeding goes through the admin API and tinker so the browser steps stay short.
 *
 * NOT RUN when it was written: the audio is a synthetic MP3 (the backend sniffs the content, which may reject it),
 * and real playback cannot be asserted in headless Chromium, so the tests check the grant request and the UI state.
 */
test.describe.configure({ mode: 'serial' });
test.setTimeout(180000);

let adminEmail: string;
let entitledEmail: string;
let deniedEmail: string;
const skillTestTitle = uniq('QA Listening Skill Test ');
const partTestTitle = uniq('QA Listening Part Test ');

/** About 0.5 s of MPEG-1 Layer III frames (128 kbps, 44.1 kHz). */
function fakeMp3(): Buffer {
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0x64]);
  return Buffer.concat(Array.from({ length: 20 }, () => frame));
}

/** Gives a customer a package that covers every feature (no feature rows) with plenty of tests. */
function grantEntitlement(email: string) {
  tinker(
    `$u=App\\Models\\User::where("email","${email}")->first(); ` +
      `App\\Models\\UserEntitlement::factory()->create(["user_id"=>$u->id,"package_id"=>App\\Models\\Package::query()->value("id"),"tests_total"=>20,"tests_used"=>0,"expires_at"=>now()->addDays(20)]); echo "ok";`,
  );
}

async function seedSet(adm: Awaited<ReturnType<typeof apiLoggedIn>>, kind: 'SKILL_TEST' | 'PART_TEST', title: string, audioId: string) {
  const passage = await adm.post('/api/v1/admin/passages', {
    skill: 'LISTENING',
    module: 'ACADEMIC',
    title: uniq('QA audio '),
    audio_asset_id: audioId,
    status: 'READY',
    source: 'QA seed',
    confirm_original: true,
  });
  expect(passage.status, passage.text).toBe(201);
  const group = await adm.post('/api/v1/admin/question-groups', {
    skill: 'LISTENING',
    module: 'ACADEMIC',
    question_type: 'MULTIPLE_CHOICE_SINGLE',
    passage_id: passage.body.data.id,
    title: uniq('QA group '),
    instruction: 'Choose the correct answer.',
    payload: {},
    status: 'READY',
    source: 'QA seed',
    confirm_original: true,
    questions: [
      { payload: { prompt: 'Where do they meet?', options: [{ label: 'A', text: 'Library' }, { label: 'B', text: 'Cafe' }] }, answers: [{ value: 'A' }], marks: 1, explanation: { en: 'They say the library.' } },
      { payload: { prompt: 'When do they meet?', options: [{ label: 'A', text: 'Monday' }, { label: 'B', text: 'Friday' }] }, answers: [{ value: 'B' }], marks: 1 },
    ],
  });
  expect(group.status, group.text).toBe(201);
  const set = await adm.post('/api/v1/admin/exam-sets', { title, kind, skill: 'LISTENING', module: 'ACADEMIC' });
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
    // Explicit timer (1800 s) for both modes so the attempt never expires during the run: with no timer.seconds the
    // deadline of a single-skill Listening attempt is derived from the audio length (120 s here).
    config: { [kind]: { timer: { seconds: 1800 } } },
    sections: [{ skill: 'LISTENING', title: 'Listening', parts: [{ label: 'Part 1', passage_id: passage.body.data.id, items: [{ question_group_id: group.body.data.id }] }] }],
  });
  expect(patch.status, patch.text).toBe(200);
  const pub = await adm.post(`/api/v1/admin/exam-sets/${setId}/versions/${version}/publish`);
  expect(pub.status, pub.text).toBe(200);
}

test.beforeAll(async () => {
  resetThrottle();
  adminEmail = `${uniq('s8adm')}@example.test`;
  entitledEmail = `${uniq('s8ent')}@example.test`;
  deniedEmail = `${uniq('s8den')}@example.test`;
  makeUser(adminEmail, { role: 'ADMIN', name: 'QA Admin S8' });
  makeUser(entitledEmail, { name: 'QA Student S8' });
  makeUser(deniedEmail, { name: 'QA No Package S8' });
  grantEntitlement(entitledEmail);

  const adm = await apiLoggedIn(adminEmail, PW);
  const upload = await adm.ctx.fetch('/api/v1/admin/media', {
    method: 'POST',
    headers: { 'X-XSRF-TOKEN': await adm.xsrf() },
    multipart: {
      kind: 'AUDIO',
      source: 'QA seed',
      confirm_original: '1',
      // A realistic length: with no timer.seconds the deadline is derived from the audio length (both sets set one).
      duration_ms: '120000',
      file: { name: 'qa.mp3', mimeType: 'audio/mpeg', buffer: fakeMp3() },
    },
  });
  expect(upload.status(), await upload.text()).toBe(201);
  const audioId = (await upload.json()).data.id as string;
  await seedSet(adm, 'SKILL_TEST', skillTestTitle, audioId);
  await seedSet(adm, 'PART_TEST', partTestTitle, audioId);
});

async function openExam(page: Page, title: string) {
  await page.goto('/dashboard/exams');
  await page.getByRole('link', { name: new RegExp(title) }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible({ timeout: 20000 });
}

/** The audio start overlay covers the page until Play is pressed (this is also the user gesture that starts the recording). */
async function startAudio(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: 'Play', exact: true }).click();
}

test('Skill Test: acknowledge play-once, timed, answer, survive a refresh (no replay), submit and read the result with explanations', async ({ page }) => {
  const errs = collectErrors(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await uiLogin(page, entitledEmail, PW);

  await openExam(page, skillTestTitle);
  // SKILL_TEST defaults to audio.replay=false: Start stays disabled until the play-once rule is acknowledged.
  const start = page.getByRole('button', { name: 'Start', exact: true });
  await expect(start).toBeDisabled();
  await page.getByRole('checkbox', { name: /plays once/ }).check();
  await start.click();
  await expect(page).toHaveURL(/\/exam\/attempts\//, { timeout: 20000 });

  // Full-viewport shell: the exam has its own header and footer, and the site chrome (header.hdr from layouts/Header.tsx,
  // footer.ftr from layouts/Footer.tsx) is not in the DOM.
  await expect(page.getByRole('navigation', { name: 'Questions' })).toBeVisible({ timeout: 20000 });
  await expect(page.locator('header.xp-header')).toHaveCount(1);
  await expect(page.locator('header.hdr')).toHaveCount(0);
  await expect(page.locator('footer.ftr')).toHaveCount(0);

  // The audio start overlay states the play-once rule, and there is no Pause control (audio.pausable=false).
  await expect(page.getByText(/You will not be permitted to pause or rewind/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0);

  // Audio comes from a grant, never from a URL in the content.
  const grant = page.waitForRequest((r) => /\/media\/[^/]+\/grant$/.test(r.url()) && r.method() === 'POST');
  await startAudio(page);
  await grant;

  // The section timer is enforced: a server deadline drives the countdown (explicit 1800 s for this set).
  await expect(page.getByRole('button', { name: /Time remaining: (30:00|29:\d\d)/ })).toBeVisible();

  await page.getByRole('radio', { name: 'A. Library' }).check();
  await expect(page.getByRole('img', { name: 'Saved', exact: true })).toBeVisible({ timeout: 15000 });

  // Refresh mid-attempt: the answer and the position come back, the timer keeps counting from the server deadline.
  await page.reload();
  await expect(page.getByRole('radio', { name: 'A. Library' })).toBeChecked({ timeout: 20000 });
  await expect(page.getByRole('button', { name: /Time remaining: (30:00|29:\d\d)/ })).toBeVisible();
  // The overlay is shown again after a reload, but the audio was already granted once: the server refuses a second
  // grant (409 audio_already_played) and the player shows the calm notice instead of playing again.
  const regrant = page.waitForResponse((r) => /\/media\/[^/]+\/grant$/.test(r.url()) && r.request().method() === 'POST');
  await startAudio(page);
  expect((await regrant).status()).toBe(409);
  await expect(page.getByText(/already played in this attempt and cannot be played again/)).toBeVisible();

  await page.getByRole('button', { name: 'Review' }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your answers were submitted' })).toBeVisible({ timeout: 20000 });

  // Feedback after submit with explanations (SKILL_TEST default).
  await page.getByRole('link', { name: 'View result' }).click();
  await expect(page.getByText('Raw score')).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(/practice estimate/)).toBeVisible();
  await expect(page.getByText('They say the library.')).toBeVisible();
  expect(errs.filter((e) => !/favicon|audio|media|grant|409|Conflict|NotSupported|NotAllowed/i.test(e))).toEqual([]);
});

test('Part Test: no explanations in the result, and the audio plays once', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await uiLogin(page, entitledEmail, PW);

  await openExam(page, partTestTitle);
  const start = page.getByRole('button', { name: 'Start', exact: true });
  await page.getByRole('checkbox', { name: /plays once/ }).check();
  await start.click();
  await expect(page.getByRole('navigation', { name: 'Questions' })).toBeVisible({ timeout: 20000 });
  // The audio start overlay says it: the recording cannot be paused or rewound.
  await expect(page.getByText(/You will not be permitted to pause or rewind/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0);
  await startAudio(page);

  await page.getByRole('radio', { name: 'A. Library' }).check();
  await page.getByRole('button', { name: 'Review' }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Submit', exact: true }).click();
  await page.getByRole('link', { name: 'View result' }).click();
  await expect(page.getByText('Raw score')).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('Correct answer')).toHaveCount(0);
  await expect(page.getByText(/Explanation:/)).toHaveCount(0);
  await expect(page.getByText('Transcript')).toHaveCount(0);
});

test('a student without a package sees the blocked state and cannot start', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await uiLogin(page, deniedEmail, PW);
  await openExam(page, partTestTitle);
  await expect(page.getByText('A package is required')).toBeVisible();
  await expect(page.getByRole('link', { name: 'View packages' })).toHaveAttribute('href', '/packages');
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toHaveCount(0);
});

test('keyboard only: start, answer and move between questions without a mouse', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await uiLogin(page, entitledEmail, PW);
  await openExam(page, skillTestTitle);
  // The play-once acknowledgement (SKILL_TEST: audio.replay=false) is ticked with Space, then Start with Enter.
  const ack = page.getByRole('checkbox', { name: /plays once/ });
  await ack.focus();
  await page.keyboard.press('Space');
  await expect(ack).toBeChecked();
  const start = page.getByRole('button', { name: 'Start', exact: true });
  await start.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation', { name: 'Questions' })).toBeVisible({ timeout: 20000 });

  // The audio start overlay holds the focus on Play; Enter starts the recording.
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Play', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The skip link moves focus into the questions.
  await page.getByRole('link', { name: 'Skip to questions' }).focus();
  await page.keyboard.press('Enter');

  const radio = page.getByRole('radio', { name: 'B. Cafe' });
  await radio.focus();
  await page.keyboard.press('Space');
  await expect(radio).toBeChecked();

  await page.getByRole('button', { name: 'Next' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('radio', { name: 'B. Friday' })).toBeVisible();
  await page.getByRole('button', { name: 'Previous' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('radio', { name: 'B. Cafe' })).toBeChecked();
});
