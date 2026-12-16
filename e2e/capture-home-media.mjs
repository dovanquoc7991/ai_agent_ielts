// Records the short clips shown on the guest home page (frontend/public/home/).
// Needs the local dev servers, ffmpeg, and a signed-in, onboarded TEST account saved as Playwright storage state:
//   STATE=/path/to/state.json OUT=/path/to/frames node capture-home-media.mjs [library|practice]
// The practice group also needs MEANINGS=/path/to/json ({"word": "meaning"} of the built-in "Education" deck).
// ONLY=scene,scene records just those again. The API allows 60 requests a minute: pause between runs.
// The library group answers the local sample listening test and uses one of the account's monthly skill tests.
// Then: node capture-home-media.mjs build   (cuts the scenes together and writes the media files).
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.env.BASE_URL || 'http://localhost:5173'
const OUT = process.env.OUT
const MEDIA = path.resolve(import.meta.dirname, '../frontend/public/home')
if (!OUT) throw new Error('Set OUT to a scratch folder for the frames.')
const which = process.argv[2] || 'library'

/** Cuts the scenes of one video together with cross-fades; scenes are folders of timed JPEG frames. */
function build(name, scenes) {
  const FADE = 0.45
  const inputs = []
  const lengths = scenes.map(([scene, transition]) => {
    const dir = path.join(OUT, scene)
    const frames = JSON.parse(fs.readFileSync(path.join(dir, 'frames.json')))
    const list = frames.map((f, i) => `file '${f.file}'\nduration ${((frames[i + 1]?.at ?? f.at + 300) - f.at) / 1000}`)
    list.push(`file '${frames.at(-1).file}'`)
    fs.writeFileSync(path.join(dir, 'list.txt'), list.join('\n'))
    inputs.push('-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'))
    return { length: (frames.at(-1).at - frames[0].at) / 1000 + 0.3, transition }
  })
  const filters = lengths.map((_, i) => `[${i}:v]fps=30,scale=1280:800:flags=lanczos,format=yuv420p,settb=AVTB[v${i}]`)
  let last = 'v0'
  let at = 0
  for (let i = 1; i < lengths.length; i++) {
    at += lengths[i - 1].length - FADE
    filters.push(`[${last}][v${i}]xfade=transition=${lengths[i].transition || 'fade'}:duration=${FADE}:offset=${at.toFixed(3)}[x${i}]`)
    last = `x${i}`
  }
  fs.mkdirSync(MEDIA, { recursive: true })
  const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args])
  const master = path.join(OUT, `${name}.mkv`)
  ff([...inputs, '-filter_complex', filters.join(';'), '-map', `[${last}]`, '-c:v', 'ffv1', master])
  ff(['-i', master, '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '27', '-preset', 'slow', '-movflags', '+faststart', path.join(MEDIA, `${name}.mp4`)])
  ff(['-i', master, '-an', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-crf', '38', '-b:v', '0', '-row-mt', '1', path.join(MEDIA, `${name}.webm`)])
  ff(['-ss', '1', '-i', master, '-frames:v', '1', '-q:v', '4', path.join(MEDIA, `${name}-poster.jpg`)])
}

if (which === 'build') {
  const only = process.argv[3]
  if (only !== 'practice') build('library', [['lib-list'], ['lib-detail', 'smoothleft'], ['lib-exam', 'smoothleft'], ['lib-result', 'fade']])
  if (only !== 'library') build('practice', [['pr-hub'], ['pr-quiz', 'smoothleft'], ['pr-match', 'smoothleft'], ['pr-quests', 'fade']])
  process.exit(0)
}

// Hides everything that is not the feature itself: notices, upgrade prompts, side panels, floating buttons.
const HIDE = `.verify-banner, .cookie-notice, .sidebar-upgrade, .dash__rail, .zalo, .zalo-btn, .toast, .toaster, .dash__hearts, .infobar, .quota-banner, .xs-quota, .minifooter { display: none !important }
  ::-webkit-scrollbar { display: none }`
const CURSOR = `(() => { const add = () => {
  const s = document.createElement('style'); s.textContent = ${JSON.stringify(HIDE)}; document.head.append(s)
  const c = document.createElement('div')
  c.style.cssText = 'position:fixed;left:-50px;top:-50px;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(99,62,235,.35);border:2px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.35);z-index:2147483647;pointer-events:none;transition:transform .12s'
  document.documentElement.append(c)
  // Plan allowance rows carry no class of their own.
  new MutationObserver(() => {
    for (const dt of document.querySelectorAll('dt')) if (dt.textContent === 'This month') dt.parentElement.style.display = 'none'
  }).observe(document.body, { childList: true, subtree: true })
  addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px' }, true)
  addEventListener('mousedown', () => { c.style.transform = 'scale(.7)' }, true)
  addEventListener('mouseup', () => { c.style.transform = '' }, true)
}; document.readyState === 'loading' ? addEventListener('DOMContentLoaded', add) : add() })()`

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 1.5, storageState: process.env.STATE, colorScheme: 'light' })
await context.addInitScript(CURSOR)
const page = await context.newPage()
const wait = (ms) => page.waitForTimeout(ms)

// ONLY=scene,scene records just those again.
const skip = (name) => process.env.ONLY && !process.env.ONLY.split(',').includes(name)

/** Records frames while `action` runs. */
async function scene(name, action) {
  if (skip(name)) return
  const dir = path.join(OUT, name)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  const frames = []
  let on = true
  const loop = (async () => {
    while (on) {
      const at = Date.now()
      const file = path.join(dir, `${String(frames.length).padStart(4, '0')}.jpg`)
      try {
        await page.screenshot({ path: file, type: 'jpeg', quality: 92 })
        frames.push({ file, at })
      } catch {
        await new Promise((r) => setTimeout(r, 50))
      }
    }
  })()
  await action()
  on = false
  await loop
  fs.writeFileSync(path.join(dir, 'frames.json'), JSON.stringify(frames))
  console.log(name, frames.length, 'frames', page.url(), (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 260))
}
const move = async (locator) => {
  const box = await locator.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 14 })
}
const tap = async (locator) => {
  await locator.scrollIntoViewIfNeeded()
  await move(locator)
  await wait(250)
  await locator.click()
}
const glide = async (dy, steps = 24) => {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy / steps)
    await wait(30)
  }
}
const open = async (url) => {
  await page.goto(BASE + url)
  await wait(5000)
}

if (which === 'library') {
  await open('/dashboard/library')
  const card = page.getByText('Insurance Claim — Listening Practice').first()
  await scene('lib-list', async () => {
    await wait(700)
    await tap(page.getByRole('main').getByText('Skill tests').first())
    await wait(800)
    await move(card)
    await wait(900)
  })
  await card.click()
  await wait(3500)
  await scene('lib-detail', async () => {
    await wait(900)
    await glide(600, 30)
    await wait(500)
    await tap(page.getByText('I understand the audio plays once'))
    await wait(700)
  })
  await page.getByRole('button', { name: /^(Start|Resume|Continue)/ }).first().click()
  await wait(5000)
  // Listening tests wait behind a "Play" gate.
  const gate = page.locator('.xp-gate button')
  if (await gate.count()) await gate.first().click()
  await wait(2000)
  await scene('lib-exam', async () => {
    await wait(700)
    // Answers of the local sample test.
    const fields = page.getByRole('textbox')
    for (const [i, word] of ['TR4592', 'Hartley', '12 March'].entries()) {
      await tap(fields.nth(i))
      await fields.nth(i).pressSequentially(word, { delay: 70 })
      await wait(200)
    }
    await glide(330)
    await tap(page.getByText('On a train').first())
    await wait(600)
  })
  // The rest is filled off camera (one answer is left out, so the result is not a perfect score).
  const fields = page.getByRole('textbox')
  for (const [i, word] of ['laptop', '850', 'Station'].entries()) await fields.nth(i + 3).fill(word)
  for (const option of ['To a station officer', 'A receipt']) await page.getByText(option).first().click()
  await wait(3000)
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await wait(2000)
  await page.getByRole('button', { name: 'Submit', exact: true }).last().click()
  await wait(2000)
  const confirm = page.locator('dialog[open]').getByRole('button', { name: /submit/i })
  if (await confirm.count()) await confirm.last().click()
  await wait(6000)
  await scene('lib-result', async () => {
    await wait(900)
    await glide(520, 40)
    await wait(1000)
  })
}
if (which === 'practice') {
  // Word to meaning of one built-in deck (JSON file given in MEANINGS), to answer the games correctly.
  const DECK = 'Education'
  const meanings = new Map(Object.entries(JSON.parse(fs.readFileSync(process.env.MEANINGS))))
  await open('/dashboard/practice/games')
  await scene('pr-hub', async () => {
    await wait(500)
    await move(page.getByRole('main').getByText('Multiple choice').first())
    await wait(400)
    await glide(420, 36)
    await wait(600)
  })

  const start = async (game) => {
    await wait(15000)
    await open(`/dashboard/practice/games/${game}`)
    await page.getByText('A deck', { exact: true }).click()
    await wait(2500)
    // The deck list may still be loading (the local API allows 60 requests a minute).
    await page.locator('select').last().selectOption({ label: DECK }, { timeout: 90000 })
    await page.getByRole('button', { name: 'Start game' }).click()
    await wait(5000)
  }

  if (!skip('pr-quiz')) await start('multiple-choice')
  await scene('pr-quiz', async () => {
    for (let round = 0; round < 2; round++) {
      await wait(600)
      const text = await page.locator('body').innerText()
      // The prompt is the word; the right option is the one carrying its meaning.
      let option = null
      for (const [word, meaning] of meanings) {
        const byMeaning = page.getByRole('button').filter({ hasText: meaning })
        if (text.includes(word) && (await byMeaning.count())) option = byMeaning.first()
      }
      if (!option) break
      await tap(option)
      await wait(350)
      await tap(page.getByRole('button', { name: 'Check' }))
      await wait(1100)
      const next = page.getByRole('button', { name: /continue|next/i })
      if (round === 0 && (await next.count())) await tap(next.first())
    }
    await wait(500)
  })

  if (!skip('pr-match')) await start('match-pairs')
  await scene('pr-match', async () => {
    await wait(600)
    const tile = (side, text) =>
      page.locator(`[aria-labelledby="gp-match-${side}"] .gp-tile`).filter({ has: page.getByText(text, { exact: true }) })
    const words = await page.locator('[aria-labelledby="gp-match-left"] .gp-tile__text').allInnerTexts()
    for (const word of words.slice(0, 3)) {
      await tap(tile('left', word))
      await wait(200)
      await tap(tile('right', meanings.get(word)))
      await wait(450)
    }
    await wait(500)
  })

  await wait(15000)
  await open('/dashboard/quests')
  await scene('pr-quests', async () => {
    await wait(800)
    await glide(520, 44)
    await wait(900)
  })
}
await context.storageState({ path: process.env.STATE })
await browser.close()
