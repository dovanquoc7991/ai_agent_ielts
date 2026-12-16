import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProgressSummary, VocabSettings } from '../../api'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { makePlan, planReply } from '../../test/planHelpers'
import { renderApp } from '../../test/renderApp'
import { DESKTOP_PREF_PREFIX } from '../notifications/desktop'
import { readMutedReminders } from '../notifications/reminderPrefs'
import { readRewardPopups } from '../quests/rewardPrefs'
import { DISPLAY_KEY } from '../exam-player/logic/display'

const wait = { timeout: 5000 }
const DAYS = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08']
/** Today (the last day) has 15 minutes of study. */
const summary: ProgressSummary = {
  range: 'week',
  from: DAYS[0],
  to: DAYS[6],
  timezone: 'Asia/Ho_Chi_Minh',
  tests_taken: { count: 0, previous: null },
  latest_band: null,
  skills: [],
  study: {
    total_seconds: 900,
    streak: { current: 1, longest: 1, freezes_available: 0 },
    by_day: DAYS.map((date, i) => ({ date, seconds: i === DAYS.length - 1 ? 900 : 0, attempts: 0 })),
  },
  history: [],
}
const vocab: VocabSettings = { daily_new_cards: 10, accent: 'en-GB', show_vi: true, sound: true, speech_rate: 1 }
// 60 minutes a day, 5 days a week (weekly 300, monthly 1285).
const goals = { target_band: 6.5, exam_date: null, study_purpose: null, current_level: null, daily_study_minutes: 60, weekly_study_minutes: 300, monthly_study_minutes: 1285 }
let vocabStore: VocabSettings = vocab
const learner = (over: Record<string, unknown> = {}) => makeUser({ learning_goals: goals, ...over })

class FakeNotification {
  static permission: NotificationPermission = 'granted'
  static requestPermission = vi.fn(async () => FakeNotification.permission)
}

function server(extra: Record<string, ServerReply> = {}, user = learner()) {
  return mockServer({
    'GET /api/v1/me': { body: { data: user } },
    'GET /api/v1/me/plan': planReply(makePlan('FREE', { FULL_MOCK: { used: 1 } })),
    'GET /api/v1/progress/summary': { body: { data: summary } },
    'GET /api/v1/attempts': { body: listOf([]) },
    // Stateful: a refetch after a save returns what was saved.
    'GET /api/v1/vocabulary/settings': () => ({ body: { data: vocabStore } }),
    'PUT /api/v1/vocabulary/settings': (_url, init) => {
      vocabStore = JSON.parse(String(init?.body)) as VocabSettings
      return { body: { data: vocabStore } }
    },
    // PATCH /me answers with the user as changed.
    'PATCH /api/v1/me': (_url, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      const { locale, phone, ...goalFields } = body
      const account = { ...(locale !== undefined ? { locale } : {}), ...(phone !== undefined ? { phone } : {}) }
      return { body: { data: { ...user, ...account, learning_goals: { ...user.learning_goals, ...goalFields } } } }
    },
    ...extra,
  })
}
/** Holds the first request of `method` until `release()`; the others pass straight through. */
function holdFirst(method: string) {
  const base = globalThis.fetch
  let release!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  let seen = 0
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if ((init?.method ?? 'GET').toUpperCase() === method) {
      seen += 1
      if (seen === 1) await gate
    }
    return base(input, init)
  })
  return { release, sent: () => seen }
}
const failure = { status: 500, body: { message: 'Server error', code: 'server_error' } }
const page = () => screen.findByRole('heading', { level: 1, name: 'Settings' }, wait)
const section = (name: string) => screen.getByRole('region', { name })
const group = (scope: HTMLElement, name: string) => within(scope).getByRole('radiogroup', { name })
const rail = () => document.querySelector<HTMLElement>('.dash__rail')!
/** The rail can mount after the page heading under load: wait for it. */
async function findRail() {
  await waitFor(() => expect(document.querySelector('.dash__rail')).not.toBeNull(), wait)
  return rail()
}

beforeEach(() => {
  vocabStore = vocab
  setXsrfCookie()
  polyfillDialog()
  setViewport(1440)
  FakeNotification.permission = 'granted'
  FakeNotification.requestPermission.mockClear()
  vi.stubGlobal('Notification', FakeNotification)
})
afterEach(async () => {
  // Unmount first and let the study-time heartbeat send its last request while the mocks are still in place; sent
  // later it would reach the real network and sign the next test out.
  cleanup()
  await new Promise((resolve) => setTimeout(resolve, 50))
  window.localStorage.clear()
  resetViewport()
  vi.unstubAllGlobals()
})

describe('Settings page', { timeout: 15_000 }, () => {
  it('opens from the sidebar Settings link, with the sections in order and a link to Profile', async () => {
    const user = userEvent.setup()
    server()
    const { router } = renderApp('/dashboard')
    const nav = await screen.findByRole('navigation', { name: 'Dashboard navigation' }, wait)
    await user.click(within(nav).getByRole('link', { name: 'Settings' }))
    await page()
    expect(router.state.location.pathname).toBe('/dashboard/settings')
    const titles = [...document.querySelectorAll('.settings-section h2')].map((h) => h.textContent)
    expect(titles).toEqual(['Study', 'How others see you', 'Appearance', 'Notifications', 'Practice', 'Vocabulary', 'Exam room', 'Cookies', 'Account'])
    expect(document.getElementById('study')).toBe(section('Study'))
    expect(screen.queryByRole('link', { name: /Profile/ })).toBeNull()
    expect(document.querySelector('.settings-page a[href="/dashboard/profile"]')).toBeNull()
  })

  it('saves a new daily goal with PATCH /me, keeping the days per week, and shows Saved', async () => {
    const user = userEvent.setup()
    const api = server()
    renderApp('/dashboard/settings')
    await page()
    const daily = group(section('Study'), 'Daily study goal')
    expect(within(daily).getByRole('radio', { name: '1h' })).toBeChecked()
    await user.click(within(daily).getByRole('radio', { name: '30 min' }))
    await waitFor(() => expect(api.count('PATCH', '/api/v1/me')).toBe(1))
    expect(api.calls.find((c) => c.method === 'PATCH')!.body).toEqual({ daily_study_minutes: 30, weekly_study_minutes: 150, monthly_study_minutes: 645 })
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(within(daily).getByRole('radio', { name: '30 min' })).toBeChecked()
  })

  it('saves the target band and the exam date, and counts the days left', async () => {
    const user = userEvent.setup()
    const api = server()
    renderApp('/dashboard/settings')
    await page()
    await user.click(within(group(section('Study'), 'Target band')).getByRole('radio', { name: '7.5' }))
    await waitFor(() => expect(api.calls.filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([{ target_band: 7.5 }]))

    const inTenDays = new Date()
    inTenDays.setDate(inTenDays.getDate() + 10)
    const iso = `${inTenDays.getFullYear()}-${String(inTenDays.getMonth() + 1).padStart(2, '0')}-${String(inTenDays.getDate()).padStart(2, '0')}`
    const date = within(section('Study')).getByLabelText('Exam date')
    await user.type(date, iso)
    await waitFor(() => expect(api.calls.filter((c) => c.method === 'PATCH').at(-1)!.body).toEqual({ exam_date: iso }))
    expect(await within(section('Study')).findByText('10 days left')).toBeInTheDocument()
  })

  it('shows the server state when an earlier goal save succeeds after a later one failed', async () => {
    const user = userEvent.setup()
    const api = server({
      // 2 hours fails; anything else is saved.
      'PATCH /api/v1/me': (_url, init) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>
        if (body.daily_study_minutes === 120) return failure
        return { body: { data: learner({ learning_goals: { ...goals, ...body } }) } }
      },
    })
    const held = holdFirst('PATCH')
    renderApp('/dashboard/settings')
    await page()
    const daily = group(section('Study'), 'Daily study goal')
    await user.click(within(daily).getByRole('radio', { name: '30 min' }))
    await waitFor(() => expect(held.sent()).toBe(1))
    await user.click(within(daily).getByRole('radio', { name: '2h' }))
    expect(await screen.findByText('Could not save the change. Try again.')).toBeInTheDocument()
    held.release()
    await waitFor(() => expect(within(daily).getByRole('radio', { name: '30 min' })).toBeChecked())
    expect(api.calls.filter((c) => c.method === 'PATCH').map((c) => (c.body as Record<string, unknown>).daily_study_minutes).sort()).toEqual([120, 30])
  })

  it('sends one request for changes made close together', async () => {
    const user = userEvent.setup()
    const api = server()
    renderApp('/dashboard/settings')
    await page()
    const daily = group(section('Study'), 'Daily study goal')
    await user.click(within(daily).getByRole('radio', { name: '15 min' }))
    await user.click(within(daily).getByRole('radio', { name: '2h' }))
    await waitFor(() => expect(api.count('PATCH', '/api/v1/me')).toBe(1))
    expect(api.calls.find((c) => c.method === 'PATCH')!.body).toEqual({ daily_study_minutes: 120, weekly_study_minutes: 600, monthly_study_minutes: 2570 })
  })

  it('shows a translated message for a rejected field', async () => {
    window.localStorage.setItem('locale', 'vi')
    const user = userEvent.setup()
    server({
      'PATCH /api/v1/me': { status: 422, body: { message: 'Invalid', code: 'validation_failed', errors: { daily_study_minutes: ['The daily study minutes field must not be greater than 720.'] } } },
    })
    renderApp('/dashboard/settings')
    await screen.findByRole('heading', { level: 1, name: 'Cài đặt' }, wait)
    await user.click(within(screen.getByRole('region', { name: 'Học tập' })).getAllByRole('radio')[0])
    expect(await screen.findByText('Nhập số phút nguyên từ 5 đến 720.')).toBeInTheDocument()
    expect(screen.queryByText(/must not be greater/)).toBeNull()
  })

  it('clears the exam date only when the emptied field is left', async () => {
    const api = server({}, learner({ learning_goals: { ...goals, exam_date: '2027-06-01' } }))
    renderApp('/dashboard/settings')
    await page()
    const date = within(section('Study')).getByLabelText('Exam date')
    // A date input reports '' while one part is being edited.
    fireEvent.change(date, { target: { value: '' } })
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(api.count('PATCH', '/api/v1/me')).toBe(0)
    fireEvent.blur(date)
    await waitFor(() => expect(api.calls.filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([{ exam_date: null }]))
  })

  it('changes the theme and the language', async () => {
    const user = userEvent.setup()
    server()
    renderApp('/dashboard/settings')
    await page()
    await user.click(within(group(section('Appearance'), 'Theme')).getByRole('radio', { name: 'Dark' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(window.localStorage.getItem('theme')).toBe('dark')

    await user.click(within(group(section('Appearance'), 'Language')).getByRole('radio', { name: 'Tiếng Việt' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Cài đặt' })).toBeInTheDocument()
    expect(window.localStorage.getItem('locale')).toBe('vi')
  })

  it('turns desktop notifications off and on with the per-user key', async () => {
    const user = userEvent.setup()
    server()
    renderApp('/dashboard/settings')
    await page()
    const notifications = section('Notifications')
    expect(within(notifications).getByText('Browser permission: allowed.')).toBeInTheDocument()
    const toggle = within(notifications).getByRole('switch', { name: 'Desktop notifications' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(window.localStorage.getItem(`${DESKTOP_PREF_PREFIX}1`)).toBe('off')
    await user.click(toggle)
    expect(window.localStorage.getItem(`${DESKTOP_PREF_PREFIX}1`)).toBe('on')
  })

  it('follows the bell panel switch and changes made in another tab', async () => {
    const user = userEvent.setup()
    server()
    renderApp('/dashboard/settings')
    await page()
    const toggle = within(section('Notifications')).getByRole('switch', { name: 'Desktop notifications' })
    await user.click(screen.getByRole('button', { name: /^Notifications/ }))
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    await user.click(within(panel).getByRole('button', { name: 'Turn off' }))
    expect(toggle).toHaveAttribute('aria-checked', 'false')

    window.localStorage.setItem(`${DESKTOP_PREF_PREFIX}1`, 'on')
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: `${DESKTOP_PREF_PREFIX}1` }))
    })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
  })

  it('asks the browser before turning desktop notifications on', async () => {
    FakeNotification.permission = 'default'
    const user = userEvent.setup()
    server()
    renderApp('/dashboard/settings')
    await page()
    const toggle = within(section('Notifications')).getByRole('switch', { name: 'Desktop notifications' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    FakeNotification.permission = 'granted'
    await user.click(toggle)
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'))
    expect(window.localStorage.getItem(`${DESKTOP_PREF_PREFIX}1`)).toBe('on')
  })

  it('saves vocabulary settings with PUT and restores the previous value when the save fails', async () => {
    const user = userEvent.setup()
    let fail = false
    const api = server({
      'PUT /api/v1/vocabulary/settings': (_url, init) => {
        if (fail) return { status: 500, body: { message: 'Server error', code: 'server_error' } }
        vocabStore = JSON.parse(String(init?.body)) as VocabSettings
        return { body: { data: vocabStore } }
      },
    })
    renderApp('/dashboard/settings')
    await page()
    const vocabulary = section('Vocabulary')
    await user.click(within(group(vocabulary, 'New words per day')).getByRole('radio', { name: '20' }))
    await waitFor(() => expect(api.count('PUT', '/api/v1/vocabulary/settings')).toBe(1))
    expect(api.calls.find((c) => c.method === 'PUT')!.body).toEqual({ ...vocab, daily_new_cards: 20 })

    fail = true
    const sound = within(vocabulary).getByRole('switch', { name: 'Pronounce words automatically' })
    await user.click(sound)
    await waitFor(() => expect(api.count('PUT', '/api/v1/vocabulary/settings')).toBe(2))
    expect(await screen.findByText('Could not save the change. Try again.')).toBeInTheDocument()
    await waitFor(() => expect(sound).toHaveAttribute('aria-checked', 'true'))
  })

  it('sends a change made while a vocabulary save is in flight on top of it', async () => {
    const user = userEvent.setup()
    const api = server()
    const held = holdFirst('PUT')
    renderApp('/dashboard/settings')
    await page()
    const vocabulary = section('Vocabulary')
    await user.click(within(group(vocabulary, 'New words per day')).getByRole('radio', { name: '20' }))
    await waitFor(() => expect(held.sent()).toBe(1))
    const sound = within(vocabulary).getByRole('switch', { name: 'Pronounce words automatically' })
    await user.click(sound)
    held.release()
    await waitFor(() => expect(api.count('PUT', '/api/v1/vocabulary/settings')).toBe(2))
    expect(api.calls.filter((c) => c.method === 'PUT').at(-1)!.body).toEqual({ ...vocab, daily_new_cards: 20, sound: false })
    // After the refetch the page still shows both choices.
    await waitFor(() => expect(api.count('GET', '/api/v1/vocabulary/settings')).toBeGreaterThan(1))
    expect(sound).toHaveAttribute('aria-checked', 'false')
    expect(within(group(vocabulary, 'New words per day')).getByRole('radio', { name: '20' })).toBeChecked()
  })

  it('keeps the vocabulary controls disabled and offers a retry when the settings cannot be loaded', async () => {
    const user = userEvent.setup()
    const api = server({ 'GET /api/v1/vocabulary/settings': failure })
    renderApp('/dashboard/settings')
    await page()
    const vocabulary = section('Vocabulary')
    expect(await within(vocabulary).findByText('Your vocabulary settings could not be loaded.')).toBeInTheDocument()
    expect(within(vocabulary).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    within(vocabulary)
      .getAllByRole('radio')
      .forEach((radio) => expect(radio).toBeDisabled())
    expect(within(vocabulary).getByRole('switch', { name: 'Pronounce words automatically' })).toBeDisabled()
    await user.click(within(vocabulary).getByRole('switch', { name: 'Pronounce words automatically' }))
    expect(api.count('PUT', '/api/v1/vocabulary/settings')).toBe(0)
  })

  it('reverts the daily goal when PATCH /me fails', async () => {
    const user = userEvent.setup()
    server({ 'PATCH /api/v1/me': { status: 500, body: { message: 'Server error', code: 'server_error' } } })
    renderApp('/dashboard/settings')
    await page()
    const daily = group(section('Study'), 'Daily study goal')
    await user.click(within(daily).getByRole('radio', { name: '2h' }))
    expect(await screen.findByText('Could not save the change. Try again.')).toBeInTheDocument()
    expect(within(daily).getByRole('radio', { name: '1h' })).toBeChecked()
  })

  it('writes the exam text size and contrast to ielts.exam.display', async () => {
    const user = userEvent.setup()
    server()
    renderApp('/dashboard/settings')
    await page()
    const exam = section('Exam room')
    await user.click(within(group(exam, 'Text size')).getByRole('radio', { name: 'Large' }))
    expect(JSON.parse(window.localStorage.getItem(DISPLAY_KEY)!)).toEqual({ contrast: 'default', textSize: 'large' })
    const contrast = group(exam, 'Contrast')
    await user.click(within(contrast).getAllByRole('radio')[1])
    expect(JSON.parse(window.localStorage.getItem(DISPLAY_KEY)!)).toEqual({ contrast: 'whiteOnBlack', textSize: 'large' })
  })

  it('shows the practice and vocabulary sections to an admin', async () => {
    server({}, learner({ role: 'ADMIN' }))
    renderApp('/dashboard/settings')
    await page()
    expect(section('Practice')).toBeInTheDocument()
    expect(section('Vocabulary')).toBeInTheDocument()
  })

  it('hides the vocabulary section until onboarding is complete', async () => {
    server({}, learner({ onboarding_completed: false }))
    renderApp('/dashboard/settings')
    // The onboarding survey opens over the page as a modal, so query the page itself.
    await waitFor(() => expect(document.getElementById('study')).not.toBeNull(), wait)
    expect(document.getElementById('exam')).not.toBeNull()
    expect(document.getElementById('vocabulary')).toBeNull()
  })
})

describe('Settings account section', { timeout: 15_000 }, () => {
  it('shows the email read-only with the support note', async () => {
    server()
    renderApp('/dashboard/settings')
    await page()
    const account = section('Account')
    expect(within(account).getByText('ann@example.test')).toBeInTheDocument()
    expect(within(account).getByText('To change your email address, contact support.')).toBeInTheDocument()
    expect(within(account).queryByRole('textbox', { name: /Email/ })).toBeNull()
  })

  it('checks the phone like the profile and saves it with PATCH /me on Save only', async () => {
    const user = userEvent.setup()
    const api = server()
    renderApp('/dashboard/settings')
    await page()
    const account = section('Account')
    expect(within(account).getByText('Not added')).toBeInTheDocument()
    await user.click(within(account).getByRole('button', { name: 'Edit phone number' }))
    const field = within(account).getByRole('textbox', { name: 'Phone' })
    await user.type(field, 'abc')
    await user.click(within(account).getByRole('button', { name: 'Save' }))
    expect(within(account).getByText('Use 6 to 32 digits, spaces or + ( ) - .')).toBeInTheDocument()
    expect(api.count('PATCH', '/api/v1/me')).toBe(0)

    await user.clear(field)
    await user.type(field, '0901 234 567')
    await user.click(within(account).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.calls.filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([{ phone: '0901 234 567' }]))
    expect(await within(account).findByText('0901 234 567')).toBeInTheDocument()
    expect(within(account).queryByRole('textbox', { name: 'Phone' })).toBeNull()
  })

  it('expands the profile password form and submits it to the password endpoint', async () => {
    const user = userEvent.setup()
    const api = server({ 'PUT /api/v1/me/password': { body: { message: 'Password updated.' } } })
    renderApp('/dashboard/settings')
    await page()
    const account = section('Account')
    const toggle = within(account).getByRole('button', { name: 'Change password' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    // Mounted but hidden while closed (typed values survive collapsing, as in the profile).
    expect(within(account).getByLabelText(/Current password/)).not.toBeVisible()
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(within(account).getByLabelText(/Current password/)).toBeVisible()
    await user.type(within(account).getByLabelText(/Current password/), 'OldPassword1')
    await user.type(within(account).getByLabelText(/^New password/), 'NewPassword12')
    await user.type(within(account).getByLabelText(/Confirm new password/), 'NewPassword12')
    await user.click(within(account).getByRole('button', { name: 'Update password' }))
    await waitFor(() => expect(api.count('PUT', '/api/v1/me/password')).toBe(1))
    expect(api.calls.find((c) => c.method === 'PUT')!.body).toEqual({
      current_password: 'OldPassword1',
      password: 'NewPassword12',
      password_confirmation: 'NewPassword12',
    })
    expect(await screen.findByText('Password updated. Other devices were signed out.')).toBeInTheDocument()
  })
})

describe('Settings rail', { timeout: 15_000 }, () => {
  it('shows Help only: no goal or usage card', async () => {
    server()
    renderApp('/dashboard/settings')
    await page()
    const help = within(await findRail()).getByRole('region', { name: 'Need help?' })
    expect(within(help).getByRole('link', { name: 'Go to Help' })).toHaveAttribute('href', '/dashboard/help')
    expect(within(rail()).queryByRole('region', { name: /goal|Usage/i })).toBeNull()
  })

  it('keeps the practice defaults on this device', async () => {
    const user = userEvent.setup()
    server()
    const view = renderApp('/dashboard/settings')
    await page()
    const practice = () => section('Practice')
    const chosen = (name: string) => within(group(practice(), name)).getByRole('radio', { checked: true }).closest('label')
    expect(chosen('Flashcard answer mode')).toHaveTextContent('Type the answer')
    expect(chosen('Spelling items per round')).toHaveTextContent('10')
    expect(chosen('Game difficulty')).toHaveTextContent('Normal')

    await user.click(within(practice()).getByRole('switch', { name: 'Right and wrong sounds' }))
    await user.click(within(group(practice(), 'Flashcard answer mode')).getByRole('radio', { name: /random/i }))
    await user.click(within(group(practice(), 'Spelling items per round')).getByRole('radio', { name: '15' }))
    await user.click(within(group(practice(), 'Game difficulty')).getByRole('radio', { name: 'Hard' }))

    view.unmount()
    renderApp('/dashboard/settings')
    await page()
    expect(within(practice()).getByRole('switch', { name: 'Right and wrong sounds' })).not.toBeChecked()
    expect(chosen('Flashcard answer mode')).toHaveTextContent(/random/i)
    expect(chosen('Spelling items per round')).toHaveTextContent('15')
    expect(chosen('Game difficulty')).toHaveTextContent('Hard')
  })

  it('shows one dock entry per card when the rail is collapsed', async () => {
    window.localStorage.setItem('dash.railCollapsed', '1')
    server()
    renderApp('/dashboard/settings')
    await page()
    expect(within(await findRail()).queryByRole('button', { name: /Usage & Limits/ })).toBeNull()
    expect(within(rail()).queryByRole('button', { name: "Today's goal" })).toBeNull()
    expect(within(rail()).getByRole('button', { name: 'Need help?' })).toBeInTheDocument()
  })
})

describe('Settings: study days, how others see you, reminders and reward pop-ups', () => {
  afterEach(() => {
    cleanup()
    window.localStorage.clear()
  })

  it('derives the weekly and monthly goals from the study days', async () => {
    const api = server()
    renderApp('/dashboard/settings')
    await page()
    const days = within(section('Study')).getByRole('radiogroup', { name: 'Study days per week' })
    expect(within(days).getByRole('radio', { name: '5' })).toBeChecked()
    await userEvent.click(within(days).getByRole('radio', { name: '3' }))
    await waitFor(() => expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ daily_study_minutes: 60, weekly_study_minutes: 180, monthly_study_minutes: 770 }), wait)
  })

  it('saves the nickname on its own', async () => {
    const api = server()
    renderApp('/dashboard/settings')
    await page()
    const display = within(section('How others see you'))
    await userEvent.click(display.getByRole('button', { name: 'Edit nickname' }))
    const input = display.getByRole('textbox', { name: 'Nickname' })
    await userEvent.clear(input)
    await userEvent.type(input, 'Tí')
    await userEvent.click(display.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ nickname: 'Tí' }), wait)
  })

  it('remembers muted reminders and switched-off reward pop-ups in this browser', async () => {
    server()
    renderApp('/dashboard/settings')
    await page()
    const notifications = within(section('Notifications'))
    await userEvent.click(notifications.getByRole('checkbox', { name: '15 min before' }))
    expect(readMutedReminders()).toEqual(['BEFORE_15'])
    await userEvent.click(notifications.getByRole('switch', { name: 'Reward pop-ups' }))
    expect(readRewardPopups()).toBe(false)
  })
})
