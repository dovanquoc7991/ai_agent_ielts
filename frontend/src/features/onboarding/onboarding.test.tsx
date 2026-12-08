import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../../api'
import { enT } from '../../i18n/translate'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { changedProfileFields, createOnboardingSchema, toPayload, valuesFromUser, type OnboardingValues } from './schema'

/**
 * Onboarding survey (ADR-014; docs/design-system/README.md "Auth dialog and onboarding wizard";
 * POST /api/v1/me/onboarding in docs/api/API_CONTRACT.md): five steps in the auth dialog, required
 * for customers who have not finished it, on every page.
 */

const SESSION = 'GET /api/v1/auth/session'
const overview = {
  body: {
    data: {
      active_packages_count: 0,
      active_package: null,
      tests_remaining: { limited: 0, has_unlimited: false },
      nearest_expiry: null,
      total_orders: 0,
      recent_transactions: [],
    },
  },
}

const newCustomer = (over: Record<string, unknown> = {}) => makeUser({ onboarding_completed: false, ...over })

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
})
afterEach(() => {
  window.localStorage.removeItem('locale')
  vi.unstubAllGlobals()
})

/** Local calendar date `years` from today (negative = past), shifted by `days`, as YYYY-MM-DD. */
function dateFromToday(years: number, days = 0): string {
  const d = new Date()
  d.setFullYear(d.getFullYear() + years)
  d.setDate(d.getDate() + days)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/** A user as the API returns it after a successful POST /me/onboarding. */
function onboardedFrom(body: Record<string, unknown>): User {
  return makeUser({
    nickname: body.nickname,
    date_of_birth: body.date_of_birth,
    gender: body.gender,
    avatar_emoji: body.avatar_emoji,
    avatar_id: body.avatar_id,
    avatar_image_url: body.avatar_image ? 'http://localhost/api/v1/me/avatar' : null,
    learning_goals: {
      target_band: body.target_band,
      exam_date: body.exam_date,
      study_purpose: body.study_purpose,
      current_level: body.current_level,
    },
    onboarding_completed: true,
  }) as unknown as User
}

/** Signed-in, not yet onboarded customer; Finish succeeds unless `onboarding` is given. */
function server(opts: { user?: Record<string, unknown>; onboarding?: ServerReply; extra?: Record<string, ServerReply> } = {}) {
  let me: unknown = newCustomer(opts.user)
  return mockServer({
    'GET /api/v1/me': () => ({ body: { data: me } }),
    'POST /api/v1/me/onboarding':
      opts.onboarding ??
      ((_u, init) => {
        const body = init?.body instanceof FormData ? Object.fromEntries(init.body.entries()) : JSON.parse(String(init?.body))
        me = onboardedFrom(body)
        return { body: { data: me } }
      }),
    'GET /api/v1/account/overview': overview,
    'POST /api/v1/auth/logout': { status: 204 },
    ...opts.extra,
  })
}

async function openWizard(path = '/about') {
  const utils = renderApp(path)
  const dialog = await screen.findByRole('dialog', { name: 'What should we call you?' })
  await within(dialog).findByLabelText(/What should we call you/)
  return { ...utils, dialog }
}

const heading = (dialog: HTMLElement, name: string) => within(dialog).findByRole('heading', { level: 2, name })

function setDate(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } })
  fireEvent.blur(input)
}

async function clickContinue(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
}

/** Fills valid answers through the step immediately before `until` (0-based). */
async function completeSteps(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, until: number) {
  await clickContinue(user, dialog)
  await heading(dialog, 'Choose your avatar')
  if (until === 0) return
  setDate(within(dialog).getByLabelText(/Date of birth/), '2000-05-17')
  await user.click(within(dialog).getByRole('radio', { name: 'Female' }))
  await user.click(within(dialog).getByRole('radio', { name: 'Portrait 3' }))
  await clickContinue(user, dialog)
  await heading(dialog, 'Why are you learning IELTS?')
  if (until === 1) return
  await user.click(within(dialog).getByRole('radio', { name: 'Study abroad' }))
  await clickContinue(user, dialog)
  await heading(dialog, 'What is your current level?')
  if (until === 2) return
  await user.click(within(dialog).getByRole('radio', { name: 'About 5.5-6.5' }))
  await clickContinue(user, dialog)
  await heading(dialog, 'Your target')
}

describe('Onboarding gate', () => {
  it('opens for a signed-in customer who has not finished it, on any page after a reload', async () => {
    server()
    const { dialog, router } = await openWizard('/about')
    // The page stays underneath; the URL is not changed.
    expect(router.state.location.pathname).toBe('/about')
    expect(router.state.location.search).toBe('')
    expect(screen.getByRole('heading', { level: 1, name: /^About/ })).toBeInTheDocument()
    expect(within(dialog).getByText('Step 1 of 5')).toBeInTheDocument()
  })

  it('opens over the dashboard too', async () => {
    server()
    await openWizard('/dashboard')
  })

  it('never opens for an admin, even with onboarding_completed false', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN', onboarding_completed: false }) } },
    })
    renderApp('/about')
    await screen.findByRole('button', { name: 'Ann, account menu' })
    await new Promise((r) => setTimeout(r, 30))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('never opens for an onboarded customer or a guest', async () => {
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } } })
    const first = renderApp('/about')
    await screen.findByRole('button', { name: 'Ann, account menu' })
    await new Promise((r) => setTimeout(r, 30))
    expect(screen.queryByRole('dialog')).toBeNull()
    first.unmount()

    mockServer({ [SESSION]: { body: { data: null } } })
    renderApp('/about')
    await screen.findByRole('link', { name: 'Sign In' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a 403 onboarding_required on an API call re-reads the user and opens the survey', async () => {
    let meCalls = 0
    const srv = mockServer({
      // The startup probe says onboarded (stale); the server knows better.
      'GET /api/v1/me': () => {
        meCalls += 1
        return { body: { data: meCalls === 1 ? makeUser() : newCustomer() } }
      },
      'GET /api/v1/account/overview': {
        status: 403,
        body: { message: 'Complete your profile to continue.', code: 'onboarding_required' },
      },
      'GET /api/v1/me/plan': {
        status: 403,
        body: { message: 'Complete your profile to continue.', code: 'onboarding_required' },
      },
    })
    renderApp('/dashboard')
    const dialog = await screen.findByRole('dialog', { name: 'What should we call you?' })
    expect(within(dialog).queryByRole('button', { name: 'Close' })).toBeNull()
    expect(srv.count('GET', '/api/v1/me')).toBeGreaterThanOrEqual(1)
  })

  it('is not dismissible: no close button, Escape and a backdrop click do nothing', async () => {
    server()
    const { dialog, router } = await openWizard('/about')
    expect(within(dialog).queryByRole('button', { name: 'Close' })).toBeNull()
    // Step 1 is the first step: no back arrow.
    expect(within(dialog).queryByRole('button', { name: 'Back' })).toBeNull()
    const user = userEvent.setup()
    await user.keyboard('{Escape}')
    await user.click(dialog) // the backdrop is the dialog element itself
    expect(screen.getByRole('dialog', { name: 'What should we call you?' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/about')
  })

  it('step 1 offers Log out, which signs out and closes the survey', async () => {
    const srv = server()
    const { dialog, router } = await openWizard('/about')
    const user = userEvent.setup()
    await user.click(within(dialog).getByRole('button', { name: 'Log out' }))
    await waitFor(() => expect(srv.count('POST', '/api/v1/auth/logout')).toBe(1))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'What should we call you?' })).toBeNull())
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(srv.count('POST', '/api/v1/me/onboarding')).toBe(0)
  })
})

describe('Onboarding steps', () => {
  it('step 1: the name is prefilled (first word of the sign-up name) and required', async () => {
    const srv = server()
    const { dialog } = await openWizard()
    const user = userEvent.setup()
    const name = within(dialog).getByLabelText(/What should we call you/)
    expect(name).toHaveValue('Ann')
    await user.clear(name)
    await clickContinue(user, dialog)
    expect(await within(dialog).findByText('Enter the name you want to be called.')).toBeInTheDocument()
    await waitFor(() => expect(name).toHaveFocus())
    expect(within(dialog).getByRole('heading', { level: 2, name: 'What should we call you?' })).toBeInTheDocument()
    expect(srv.count('POST', '/api/v1/me/onboarding')).toBe(0)
  })

  it.each([
    ['younger than 10 (one day short)', () => dateFromToday(-10, 1)],
    ['older than 100 (exactly 101 years)', () => dateFromToday(-101)],
    ['in the future', () => dateFromToday(1)],
  ])('step 2: rejects a date of birth %s', async (_label, value) => {
    server()
    const { dialog } = await openWizard()
    const user = userEvent.setup()
    await clickContinue(user, dialog)
    const dob = within(dialog).getByLabelText(/Date of birth/)
    await user.click(within(dialog).getByRole('radio', { name: 'Portrait 1' }))
    setDate(dob, value())
    await clickContinue(user, dialog)
    expect(await within(dialog).findByText('Enter a date of birth for an age between 10 and 100.')).toBeInTheDocument()
    expect(dob).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(dob).toHaveFocus())
  })

  it.each([
    ['exactly 10 years old', () => dateFromToday(-10)],
    ['one day short of 101', () => dateFromToday(-101, 1)],
  ])('step 2: accepts a date of birth %s', async (_label, value) => {
    server()
    const { dialog } = await openWizard()
    const user = userEvent.setup()
    await clickContinue(user, dialog)
    setDate(within(dialog).getByLabelText(/Date of birth/), value())
    await user.click(within(dialog).getByRole('radio', { name: 'Portrait 1' }))
    await clickContinue(user, dialog)
    expect(await heading(dialog, 'Why are you learning IELTS?')).toBeInTheDocument()
  })

  it('step 2: the date input carries the age bounds as min/max and gender is optional', async () => {
    server()
    const { dialog } = await openWizard()
    await clickContinue(userEvent.setup(), dialog)
    const dob = within(dialog).getByLabelText(/Date of birth/)
    expect(dob).toHaveAttribute('type', 'date')
    expect(dob).toHaveAttribute('max', dateFromToday(-10))
    expect(dob).toHaveAttribute('min', dateFromToday(-101, 1))
    const gender = within(dialog).getByRole('group', { name: /Gender \(optional\)/ })
    expect(gender).not.toHaveTextContent('(required)')
    expect(within(gender).getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual([
      'Male',
      'Female',
      'Other',
      'Prefer not to say',
    ])
    // No gender chosen: the avatar still lets Continue move on.
    const user = userEvent.setup()
    setDate(dob, '2000-05-17')
    await user.click(within(dialog).getByRole('radio', { name: 'Portrait 1' }))
    await clickContinue(user, dialog)
    expect(await heading(dialog, 'Why are you learning IELTS?')).toBeInTheDocument()
  })

  it('step 2: offers ten portraits and an upload option; avatar is required', async () => {
    server()
    const { dialog } = await openWizard()
    const user = userEvent.setup()
    await completeSteps(user, dialog, 0)
    expect(within(dialog).getByText('Step 2 of 5')).toBeInTheDocument()
    setDate(within(dialog).getByLabelText(/Date of birth/), '2000-05-17')
    await clickContinue(user, dialog)
    expect(await within(dialog).findByText('Choose an avatar.')).toBeInTheDocument()
    const group = within(dialog).getByRole('group', { name: /Choose an avatar/ })
    expect(within(group).getAllByRole('radio')).toHaveLength(10)
    // Required group: marked, and every radio is invalid while the error shows.
    expect(group).toHaveTextContent('(required)')
    for (const radio of within(group).getAllByRole('radio')) {
      expect(radio).toBeRequired()
      expect(radio).toHaveAttribute('aria-invalid', 'true')
    }
    await waitFor(() => expect(within(group).getAllByRole('radio')[0]).toHaveFocus())

    const preview = dialog.querySelector<HTMLElement>('.onb-avatar-preview')!
    expect(preview.querySelector('.onb-avatar-preview__name')).toHaveTextContent('Ann')
    expect(preview.querySelector('img')).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Upload a photo' })).toBeInTheDocument()
    await user.click(within(group).getByRole('radio', { name: 'Portrait 3' }))
    expect(preview.querySelector('img')).not.toBeNull()
    expect(within(dialog).queryByText('Choose an avatar.')).toBeNull()
    await clickContinue(user, dialog)
    expect(await heading(dialog, 'Why are you learning IELTS?')).toBeInTheDocument()
  })

  it('step 3: purpose is required and shown without icons', async () => {
    server()
    const { dialog } = await openWizard()
    const user = userEvent.setup()
    await completeSteps(user, dialog, 1)
    await clickContinue(user, dialog)
    expect(await within(dialog).findByText('Choose why you are taking IELTS.')).toBeInTheDocument()
    const purposeGroup = within(dialog).getByRole('group', { name: /Why are you taking IELTS/ })
    expect(purposeGroup.querySelectorAll('.choice__icon')).toHaveLength(0)
    await user.click(within(dialog).getByRole('radio', { name: 'Work' }))
    await clickContinue(user, dialog)
    expect(await heading(dialog, 'What is your current level?')).toBeInTheDocument()
  })

  it('step 4: current level is required before continuing', async () => {
    server()
    const { dialog } = await openWizard()
    const user = userEvent.setup()
    await completeSteps(user, dialog, 2)
    await clickContinue(user, dialog)
    expect(await within(dialog).findByText('Choose your current level.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('radio', { name: 'About 5.5-6.5' }))
    await clickContinue(user, dialog)
    expect(await heading(dialog, 'Your target')).toBeInTheDocument()
  })

  it('step 5: eleven band chips from 4.0 to 9.0, a band is required, and Finish is the last action', async () => {
    const srv = server()
    const { dialog } = await openWizard()
    const user = userEvent.setup()
    await completeSteps(user, dialog, 3)
    const bands = within(dialog).getByRole('group', { name: /Target band/ })
    expect(within(bands).getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual([
      '4.0', '4.5', '5.0', '5.5', '6.0', '6.5', '7.0', '7.5', '8.0', '8.5', '9.0',
    ])
    expect(within(dialog).queryByRole('button', { name: 'Continue' })).toBeNull()
    await user.click(within(dialog).getByRole('button', { name: 'Finish' }))
    expect(await within(dialog).findByText('Choose a target band.')).toBeInTheDocument()
    expect(srv.count('POST', '/api/v1/me/onboarding')).toBe(0)
  })

  it('step 5: the exam date must be today to 3 years ahead; "Not booked yet" disables and clears it', async () => {
    const srv = server()
    const { dialog } = await openWizard()
    const user = userEvent.setup()
    await completeSteps(user, dialog, 3)
    await user.click(within(dialog).getByRole('radio', { name: '7.0' }))
    const exam = within(dialog).getByLabelText(/Planned exam date/)
    expect(exam).toHaveAttribute('min', dateFromToday(0))
    expect(exam).toHaveAttribute('max', dateFromToday(3))

    setDate(exam, dateFromToday(0, -1))
    await user.click(within(dialog).getByRole('button', { name: 'Finish' }))
    expect(await within(dialog).findByText('Choose a date between today and 3 years from now.')).toBeInTheDocument()
    setDate(exam, dateFromToday(3, 1))
    await user.click(within(dialog).getByRole('button', { name: 'Finish' }))
    expect(await within(dialog).findByText('Choose a date between today and 3 years from now.')).toBeInTheDocument()
    expect(srv.count('POST', '/api/v1/me/onboarding')).toBe(0)

    await user.click(within(dialog).getByRole('checkbox', { name: 'Not booked yet' }))
    expect(exam).toBeDisabled()
    expect(exam).toHaveValue('')
    expect(within(dialog).queryByText('Choose a date between today and 3 years from now.')).toBeNull()
  })

  it('Back returns to the previous step with every value kept; focus moves to the step heading', async () => {
    server()
    const { dialog } = await openWizard()
    const user = userEvent.setup()
    const name = within(dialog).getByLabelText(/What should we call you/)
    await user.clear(name)
    await user.type(name, 'Ann Marie Lee')
    await completeSteps(user, dialog, 3)
    await user.click(within(dialog).getByRole('radio', { name: '6.5' }))

    await user.click(within(dialog).getByRole('button', { name: 'Back' }))
    const level = await heading(dialog, 'What is your current level?')
    await waitFor(() => expect(level).toHaveFocus())
    expect(within(dialog).getByRole('radio', { name: 'About 5.5-6.5' })).toBeChecked()

    await user.click(within(dialog).getByRole('button', { name: 'Back' }))
    await heading(dialog, 'Why are you learning IELTS?')
    expect(within(dialog).getByRole('radio', { name: 'Study abroad' })).toBeChecked()

    await user.click(within(dialog).getByRole('button', { name: 'Back' }))
    await heading(dialog, 'Choose your avatar')
    expect(within(dialog).getByRole('radio', { name: 'Portrait 3' })).toBeChecked()

    await user.click(within(dialog).getByRole('button', { name: 'Back' }))
    await heading(dialog, 'What should we call you?')
    expect(within(dialog).getByLabelText(/What should we call you/)).toHaveValue('Ann Marie Lee')
    await clickContinue(user, dialog)
    await heading(dialog, 'Choose your avatar')
    expect(within(dialog).getByLabelText(/Date of birth/)).toHaveValue('2000-05-17')
    expect(within(dialog).getByRole('radio', { name: 'Female' })).toBeChecked()
    await clickContinue(user, dialog)
    await heading(dialog, 'Why are you learning IELTS?')
    await clickContinue(user, dialog)
    await heading(dialog, 'What is your current level?')
    await clickContinue(user, dialog)
    await heading(dialog, 'Your target')
    expect(within(dialog).getByRole('radio', { name: '6.5' })).toBeChecked()
  })

  it('announces each onboarding step in a polite live region', async () => {
    server()
    const { dialog } = await openWizard()
    const user = userEvent.setup()
    await completeSteps(user, dialog, 0)
    const live = dialog.querySelector('[aria-live="polite"]')
    await waitFor(() => expect(live).toHaveTextContent('Step 2 of 5: Choose your avatar'))
  })
})

describe('Onboarding Finish', () => {
  it('posts the exact payload (target_band as a number, exam date) and lands on /dashboard', async () => {
    const srv = server()
    const { dialog, router } = await openWizard('/about')
    const user = userEvent.setup()
    const name = within(dialog).getByLabelText(/What should we call you/)
    await user.clear(name)
    await user.type(name, '  Ann Marie Lee ')
    await completeSteps(user, dialog, 3)
    await user.click(within(dialog).getByRole('radio', { name: '7.5' }))
    const examDate = dateFromToday(0, 30)
    setDate(within(dialog).getByLabelText(/Planned exam date/), examDate)
    await user.click(within(dialog).getByRole('button', { name: 'Finish' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // The dashboard greets the user by the nickname (the whole of it, not its first word).
    expect(await screen.findByRole('heading', { level: 1, name: 'Hi Ann Marie Lee' })).toBeInTheDocument()
    const call = srv.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/me/onboarding')
    // The answer is the nickname; the full name from sign-up is not sent.
    expect(call?.body).toEqual({
      nickname: 'Ann Marie Lee',
      date_of_birth: '2000-05-17',
      gender: 'female',
      avatar_id: 'portrait-03',
      study_purpose: 'study_abroad',
      current_level: 'band_5_6',
      target_band: 7.5,
      exam_date: examDate,
    })
    expect(srv.count('POST', '/api/v1/me/onboarding')).toBe(1)
  })

  it('sends gender null and exam_date null when not chosen / not booked', async () => {
    const srv = server()
    const { dialog } = await openWizard('/about')
    const user = userEvent.setup()
    await clickContinue(user, dialog)
    setDate(within(dialog).getByLabelText(/Date of birth/), '2000-05-17')
    await user.click(within(dialog).getByRole('radio', { name: 'Portrait 2' }))
    await clickContinue(user, dialog)
    await heading(dialog, 'Why are you learning IELTS?')
    await user.click(within(dialog).getByRole('radio', { name: 'Immigration' }))
    await clickContinue(user, dialog)
    await heading(dialog, 'What is your current level?')
    await user.click(within(dialog).getByRole('radio', { name: 'Beginner' }))
    await clickContinue(user, dialog)
    await heading(dialog, 'Your target')
    await user.click(within(dialog).getByRole('radio', { name: '9.0' }))
    setDate(within(dialog).getByLabelText(/Planned exam date/), dateFromToday(1))
    // "Not booked yet" wins over a date typed before.
    await user.click(within(dialog).getByRole('checkbox', { name: 'Not booked yet' }))
    await user.click(within(dialog).getByRole('button', { name: 'Finish' }))
    await waitFor(() => expect(srv.count('POST', '/api/v1/me/onboarding')).toBe(1))
    const call = srv.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/me/onboarding')
    expect(call?.body).toEqual({
      nickname: 'Ann',
      date_of_birth: '2000-05-17',
      gender: null,
      avatar_id: 'portrait-02',
      study_purpose: 'immigration',
      current_level: 'beginner',
      target_band: 9,
      exam_date: null,
    })
  })

  it('lands on a validated next when the dialog URL carries one (right after sign-up)', async () => {
    server()
    const { dialog, router } = await openWizard('/?auth=register&next=%2Fabout')
    const user = userEvent.setup()
    await completeSteps(user, dialog, 3)
    await user.click(within(dialog).getByRole('radio', { name: '6.0' }))
    await user.click(within(dialog).getByRole('checkbox', { name: 'Not booked yet' }))
    await user.click(within(dialog).getByRole('button', { name: 'Finish' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/about'))
    expect(router.state.location.search).toBe('')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('ignores an unsafe next after Finish and lands on /dashboard', async () => {
    server()
    const { dialog, router } = await openWizard('/?auth=register&next=https%3A%2F%2Fevil.example')
    const user = userEvent.setup()
    await completeSteps(user, dialog, 3)
    await user.click(within(dialog).getByRole('radio', { name: '6.0' }))
    await user.click(within(dialog).getByRole('checkbox', { name: 'Not booked yet' }))
    await user.click(within(dialog).getByRole('button', { name: 'Finish' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
  })

  it('maps a 422 to its field and goes back to the first step holding an error', async () => {
    const srv = server({
      onboarding: {
        status: 422,
        body: {
          message: 'The given data was invalid.',
          code: 'validation_failed',
          errors: {
            date_of_birth: ['The date of birth field must be a date before or equal to 2016-12-01.'],
            target_band: ['The selected target band is invalid.'],
          },
        },
      },
    })
    const { dialog, router } = await openWizard('/about')
    const user = userEvent.setup()
    await completeSteps(user, dialog, 3)
    await user.click(within(dialog).getByRole('radio', { name: '8.0' }))
    await user.click(within(dialog).getByRole('checkbox', { name: 'Not booked yet' }))
    await user.click(within(dialog).getByRole('button', { name: 'Finish' }))

    await heading(dialog, 'Choose your avatar')
    expect(await within(dialog).findByText('The date of birth field must be a date before or equal to 2016-12-01.')).toBeInTheDocument()
    const dob = within(dialog).getByLabelText(/Date of birth/)
    expect(dob).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(dob).toHaveFocus())
    // Still open, nothing navigated.
    expect(router.state.location.pathname).toBe('/about')
    expect(srv.count('POST', '/api/v1/me/onboarding')).toBe(1)

    // The step-4 error is kept on its field.
    setDate(dob, '2001-01-01')
    await clickContinue(user, dialog)
    await clickContinue(user, dialog)
    await heading(dialog, 'What is your current level?')
    await clickContinue(user, dialog)
    await heading(dialog, 'Your target')
    expect(within(dialog).getByText('The selected target band is invalid.')).toBeInTheDocument()
  })

  it('shows the server error and stays open on a 500', async () => {
    server({ onboarding: { status: 500, body: { message: 'x', code: 'server_error', request_id: 'req-onb-1' } } })
    const { dialog, router } = await openWizard('/about')
    const user = userEvent.setup()
    await completeSteps(user, dialog, 3)
    await user.click(within(dialog).getByRole('radio', { name: '5.5' }))
    await user.click(within(dialog).getByRole('button', { name: 'Finish' }))
    expect(await within(dialog).findByText('Something went wrong on our side. Please try again.')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/about')
    expect(within(dialog).getByRole('heading', { level: 2, name: 'Your target' })).toBeInTheDocument()
  })

  it('uses the Vietnamese labels', async () => {
    window.localStorage.setItem('locale', 'vi')
    server()
    renderApp('/about')
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Bước 1 / 5')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Tiếp tục' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Đóng' })).toBeNull()
  })

  it('submits a selected photo as multipart form data', async () => {
    const srv = server()
    const { dialog } = await openWizard('/about')
    const user = userEvent.setup()
    await clickContinue(user, dialog)
    const photo = new File(['image bytes'], 'portrait.png', { type: 'image/png' })
    await user.upload(within(dialog).getByLabelText('Upload a photo'), photo)
    setDate(within(dialog).getByLabelText(/Date of birth/), '2000-05-17')
    await clickContinue(user, dialog)
    await heading(dialog, 'Why are you learning IELTS?')
    await user.click(within(dialog).getByRole('radio', { name: 'Study abroad' }))
    await clickContinue(user, dialog)
    await heading(dialog, 'What is your current level?')
    await user.click(within(dialog).getByRole('radio', { name: 'Beginner' }))
    await clickContinue(user, dialog)
    await user.click(within(dialog).getByRole('radio', { name: '7.0' }))
    await user.click(within(dialog).getByRole('checkbox', { name: 'Not booked yet' }))
    await user.click(within(dialog).getByRole('button', { name: 'Finish' }))

    await waitFor(() => expect(srv.count('POST', '/api/v1/me/onboarding')).toBe(1))
    const call = srv.calls.find((c) => c.path === '/api/v1/me/onboarding')
    expect(call?.body).toMatchObject({
      avatar_image: photo,
      date_of_birth: '2000-05-17',
      study_purpose: 'study_abroad',
      target_band: '7',
    })
  })
})

describe('onboarding schema and payload', () => {
  // Fixed "today" for deterministic bounds: 1 Dec 2026.
  const today = new Date(2026, 11, 1)
  const schema = createOnboardingSchema(enT, { today })
  const valid: OnboardingValues = {
    nickname: 'Ann Lee',
    date_of_birth: '2000-05-17',
    gender: '',
    avatar_id: 'portrait-01',
    avatar_emoji: '',
    avatar_image: null,
    study_purpose: 'work',
    current_level: 'beginner',
    target_band: '6.5',
    exam_date: '',
    no_exam_date: true,
  }
  const errorsFor = (over: Partial<OnboardingValues>) => {
    const r = schema.safeParse({ ...valid, ...over })
    return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message]))
  }

  it('date of birth: age 10 to 100 inclusive (after today - 101 years, on or before today - 10 years)', () => {
    expect(errorsFor({ date_of_birth: '2016-12-01' })).toEqual({})
    expect(errorsFor({ date_of_birth: '2016-12-02' }).date_of_birth).toBe('Enter a date of birth for an age between 10 and 100.')
    expect(errorsFor({ date_of_birth: '1925-12-02' })).toEqual({})
    expect(errorsFor({ date_of_birth: '1925-12-01' }).date_of_birth).toBe('Enter a date of birth for an age between 10 and 100.')
    expect(errorsFor({ date_of_birth: '2001-02-30' }).date_of_birth).toBe('Enter a valid date.')
    expect(errorsFor({ date_of_birth: '' }).date_of_birth).toBe('Enter your date of birth.')
  })

  it('exam date: today to today + 3 years, optional', () => {
    const exam = (d: string) => errorsFor({ exam_date: d, no_exam_date: false }).exam_date
    expect(exam('2026-12-01')).toBeUndefined()
    expect(exam('2029-12-01')).toBeUndefined()
    expect(exam('2026-11-30')).toBe('Choose a date between today and 3 years from now.')
    expect(exam('2029-12-02')).toBe('Choose a date between today and 3 years from now.')
    expect(exam('')).toBeUndefined()
    // Not booked: any leftover value is ignored.
    expect(errorsFor({ exam_date: '1999-01-01', no_exam_date: true }).exam_date).toBeUndefined()
  })

  it('rejects values outside the allow-lists', () => {
    expect(errorsFor({ avatar_id: 'dragon' as never }).avatar_id).toBe('Choose an avatar.')
    expect(errorsFor({ target_band: '9.5' }).target_band).toBe('Choose a target band.')
    expect(errorsFor({ target_band: '6.25' }).target_band).toBe('Choose a target band.')
    expect(errorsFor({ study_purpose: '' }).study_purpose).toBe('Choose why you are taking IELTS.')
    expect(errorsFor({ current_level: '' }).current_level).toBe('Choose your current level.')
    expect(errorsFor({ gender: 'robot' as never }).gender).toBeDefined()
    expect(errorsFor({ gender: '' }).gender).toBeUndefined()
  })

  it('accepts re-encodable PNG/JPEG photos and rejects WebP photos', () => {
    const png = new File(['image'], 'portrait.png', { type: 'image/png' })
    const webp = new File(['image'], 'portrait.webp', { type: 'image/webp' })
    expect(schema.safeParse({ ...valid, avatar_id: 'uploaded', avatar_image: png }).success).toBe(true)
    const result = schema.safeParse({ ...valid, avatar_id: 'uploaded', avatar_image: webp })
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error.issues.some((issue) => issue.path[0] === 'avatar_image')).toBe(true)
  })

  it('profile editing (initial values): never-filled fields may stay empty, filled ones stay required', () => {
    const initial: OnboardingValues = { ...valid, date_of_birth: '', avatar_id: 'portrait-01', study_purpose: '' }
    const profile = createOnboardingSchema(enT, { today, initial })
    const r = profile.safeParse({ ...initial, avatar_id: '' })
    const paths = r.success ? [] : r.error.issues.map((i) => String(i.path[0]))
    expect(paths).toEqual(['avatar_id'])
    // A saved exam date that has passed since is not re-checked; a new past date is.
    const withExam = { ...valid, exam_date: '2026-01-10', no_exam_date: false }
    const editing = createOnboardingSchema(enT, { today, initial: withExam })
    expect(editing.safeParse(withExam).success).toBe(true)
    expect(editing.safeParse({ ...withExam, exam_date: '2026-01-11' }).success).toBe(false)
  })

  it('changedProfileFields sends only what changed, with API types', () => {
    const saved: OnboardingValues = { ...valid, gender: 'male', exam_date: '2027-01-01', no_exam_date: false }
    expect(changedProfileFields(saved, saved)).toEqual({})
    expect(changedProfileFields({ ...saved, target_band: '8.5' }, saved)).toEqual({ target_band: 8.5 })
    expect(changedProfileFields({ ...saved, gender: '' }, saved)).toEqual({ gender: null })
    expect(changedProfileFields({ ...saved, no_exam_date: true }, saved)).toEqual({ exam_date: null })
    expect(changedProfileFields({ ...saved, exam_date: '2027-02-02', avatar_id: 'portrait-02' }, saved)).toEqual({
      exam_date: '2027-02-02',
      avatar_id: 'portrait-02',
    })
  })

  it('toPayload sends numbers and nulls as the API expects', () => {
    expect(toPayload({ ...valid, nickname: '  Ann  ', target_band: '7.0', exam_date: '2027-03-01', no_exam_date: false })).toEqual({
      nickname: 'Ann',
      date_of_birth: '2000-05-17',
      gender: null,
      avatar_id: 'portrait-01',
      study_purpose: 'work',
      current_level: 'beginner',
      target_band: 7,
      exam_date: '2027-03-01',
    })
    expect(toPayload({ ...valid, exam_date: '2027-03-01', no_exam_date: true }).exam_date).toBeNull()
    expect(toPayload({ ...valid, avatar_id: 'legacy', avatar_emoji: 'owl' }).avatar_emoji).toBe('owl')
  })

  it('nickname: required, at most 60 characters', () => {
    expect(errorsFor({ nickname: '  ' }).nickname).toBe('Enter the name you want to be called.')
    expect(errorsFor({ nickname: 'a'.repeat(61) }).nickname).toBe('Use 60 characters or fewer.')
    expect(errorsFor({ nickname: 'a'.repeat(60) })).toEqual({})
  })

  it('valuesFromUser prefills the nickname: the saved one, else the first word of the sign-up name', () => {
    expect(valuesFromUser(makeUser({ nickname: 'Annie' }) as unknown as User).nickname).toBe('Annie')
    expect(valuesFromUser(makeUser() as unknown as User).nickname).toBe('Ann')
  })

  it('valuesFromUser keeps a legacy avatar and only marks "not booked" for a completed profile', () => {
    const done = makeUser({
      gender: 'male',
      avatar_emoji: 'owl',
      date_of_birth: '1999-01-02',
      learning_goals: { target_band: 7, exam_date: null, study_purpose: 'school', current_level: 'band_7_plus' },
    }) as unknown as User
    expect(valuesFromUser(done)).toEqual({
      nickname: 'Ann',
      date_of_birth: '1999-01-02',
      gender: 'male',
      avatar_id: 'legacy',
      avatar_emoji: 'owl',
      avatar_image: null,
      study_purpose: 'school',
      current_level: 'band_7_plus',
      target_band: '7.0',
      exam_date: '',
      no_exam_date: true,
    })
    expect(valuesFromUser(newCustomer() as unknown as User).no_exam_date).toBe(false)
  })
})
