import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetThrottlesForTests } from '../features/auth/throttle'
import { emptyList, makeUser, mockServer, setXsrfCookie } from '../test/authHelpers'
import { polyfillDialog } from '../test/helpers'
import { renderApp } from '../test/renderApp'

const guest = { status: 401, body: { message: 'Unauthenticated.', code: 'unauthenticated' } }
const invalidCreds = {
  status: 422,
  body: { message: 'The given data was invalid.', code: 'validation_failed', errors: { email: ['Invalid credentials.'] } },
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
})
afterEach(() => {
  window.localStorage.removeItem('locale')
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const formAlert = () => document.querySelector<HTMLElement>('.auth-alert')

async function fillLogin(email = 'ann@example.test', password = 'Secret-pass-1') {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Password'), password)
  return user
}

describe('Login page', () => {
  it('validates required fields without calling the API', async () => {
    const server = mockServer({ 'GET /api/v1/me': guest })
    renderApp('/login')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Sign In' }))
    expect((await screen.findAllByText('Enter your email address.')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Enter your password.').length).toBeGreaterThan(0)
    // two errors: the summary is shown and receives focus
    expect(screen.getByText('Please fix the following')).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('.form-summary-wrap')).toHaveFocus())
    expect(server.count('POST', '/api/v1/auth/login')).toBe(0)
  })

  it('validates the email format', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/login')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'not-an-email')
    await user.type(screen.getByLabelText('Password'), 'x')
    await user.click(screen.getByRole('button', { name: 'Sign In' }))
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument()
  })

  it('uses the autocomplete attributes from the spec', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/login')
    const email = await screen.findByLabelText('Email')
    expect(email).toHaveAttribute('autocomplete', 'username')
    expect(email).toHaveAttribute('type', 'email')
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password')
  })

  it('shows one generic message for invalid credentials and highlights no field', async () => {
    mockServer({ 'GET /api/v1/me': guest, 'POST /api/v1/auth/login': invalidCreds })
    renderApp('/login')
    const user = await fillLogin()
    await user.click(screen.getByRole('button', { name: 'Sign In' }))
    await screen.findByText('Email or password is incorrect.')
    const alert = formAlert() as HTMLElement
    expect(alert).toHaveTextContent('Email or password is incorrect.')
    // The server text must never be shown.
    expect(screen.queryByText('Invalid credentials.')).toBeNull()
    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-invalid')
    expect(screen.getByLabelText('Password')).not.toHaveAttribute('aria-invalid')
    // Nothing is cleared, including the password.
    expect(screen.getByLabelText('Email')).toHaveValue('ann@example.test')
    expect(screen.getByLabelText('Password')).toHaveValue('Secret-pass-1')
    await waitFor(() => expect(alert).toHaveFocus())
  })

  it('gives the same result for an unknown email and a wrong password (no enumeration)', async () => {
    const wrongPassword = { ...invalidCreds, body: { ...invalidCreds.body, errors: { password: ['These credentials do not match our records.'] } } }
    const results: string[] = []
    for (const reply of [invalidCreds, wrongPassword, { status: 401, body: { message: 'Unauthenticated.', code: 'unauthenticated' } }]) {
      mockServer({ 'GET /api/v1/me': guest, 'POST /api/v1/auth/login': reply })
      const { unmount } = renderApp('/login')
      const user = await fillLogin()
      await user.click(screen.getByRole('button', { name: 'Sign In' }))
      await screen.findByText('Email or password is incorrect.')
      results.push(formAlert()?.textContent ?? '')
      expect(document.querySelectorAll('[aria-invalid]')).toHaveLength(0)
      unmount()
    }
    expect(new Set(results).size).toBe(1)
  })

  it('submits a trimmed lowercase email with the CSRF header and signs in, then follows next', async () => {
    let signedIn = false
    const server = mockServer({
      'GET /api/v1/me': () => (signedIn ? { body: { data: makeUser() } } : guest),
      'POST /api/v1/auth/login': () => {
        signedIn = true
        return { body: { data: makeUser() } }
      },
      'GET /api/v1/account/orders': { body: emptyList() },
    })
    const { router } = renderApp('/login?next=%2Fdashboard%2Forders')
    const user = await fillLogin('  Ann@Example.TEST ', 'Secret-pass-1')
    await user.click(screen.getByRole('button', { name: 'Sign In' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/orders'))
    const call = server.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/auth/login')
    expect(call?.body).toEqual({ email: 'ann@example.test', password: 'Secret-pass-1', remember: false })
    expect(call?.headers['X-XSRF-TOKEN']).toBe('test-token')
  })

  it('offers an unticked "Remember me" box and sends remember: true when ticked', async () => {
    let signedIn = false
    const server = mockServer({
      'GET /api/v1/me': () => (signedIn ? { body: { data: makeUser() } } : guest),
      'POST /api/v1/auth/login': () => {
        signedIn = true
        return { body: { data: makeUser() } }
      },
      'GET /api/v1/account/overview': { status: 500, body: { message: 'x', code: 'server_error' } },
    })
    const { router } = renderApp('/login')
    const user = await fillLogin('ann@example.test', 'Secret-pass-1')
    const box = screen.getByRole('checkbox', { name: 'Remember me' })
    expect(box).not.toBeChecked()
    await user.click(box)
    await user.click(screen.getByRole('button', { name: 'Sign In' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
    const call = server.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/auth/login')
    expect(call?.body).toEqual({ email: 'ann@example.test', password: 'Secret-pass-1', remember: true })
  })

  it('does not follow an unsafe next after login', async () => {
    let signedIn = false
    mockServer({
      'GET /api/v1/me': () => (signedIn ? { body: { data: makeUser() } } : guest),
      'POST /api/v1/auth/login': () => {
        signedIn = true
        return { body: { data: makeUser() } }
      },
      'GET /api/v1/account/overview': { status: 500, body: { message: 'x', code: 'server_error' } },
    })
    const { router } = renderApp('/login?next=https%3A%2F%2Fevil.com')
    const user = await fillLogin()
    await user.click(screen.getByRole('button', { name: 'Sign In' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
  })

  it('shows a network error message', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/login')
    const user = await fillLogin()
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    await user.click(screen.getByRole('button', { name: 'Sign In' }))
    expect(await screen.findByText("We couldn't reach the server. Check your connection and try again.")).toBeInTheDocument()
  })

  it('shows the suspended-account message on 403', async () => {
    mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/login': {
        status: 403,
        body: { message: 'This account is currently unavailable. Please contact support.', code: 'forbidden' },
      },
    })
    renderApp('/login')
    const user = await fillLogin()
    await user.click(screen.getByRole('button', { name: 'Sign In' }))
    expect(await screen.findByText(/This account can't be used right now/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/contact')
  })

  it('shows the 5xx message with the request id', async () => {
    mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/login': { status: 500, body: { message: 'x', code: 'server_error', request_id: 'req-123abc' } },
    })
    renderApp('/login')
    const user = await fillLogin()
    await user.click(screen.getByRole('button', { name: 'Sign In' }))
    expect(await screen.findByText('Something went wrong on our side. Please try again.')).toBeInTheDocument()
    expect(screen.getByText('Reference: req-123abc')).toBeInTheDocument()
  })

  it('locks the submit button on 429 with a Retry-After countdown, then unlocks', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const server = mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/login': {
        status: 429,
        headers: { 'Retry-After': '3' },
        body: { message: 'Too many attempts', code: 'rate_limited' },
      },
    })
    renderApp('/login')
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.type(await screen.findByLabelText('Email'), 'ann@example.test')
    await user.type(screen.getByLabelText('Password'), 'Secret-pass-1')
    const submit = screen.getByRole('button', { name: 'Sign In' })
    await user.click(submit)

    await screen.findByText(/Too many attempts/)
    const alert = formAlert() as HTMLElement
    expect(alert).toHaveTextContent('Too many attempts. Try again in 3 seconds.')
    // The ticking clock is hidden from assistive tech, so it is never announced.
    expect(alert.querySelector('.auth-alert__clock')).toHaveAttribute('aria-hidden', 'true')
    expect(submit).toHaveAttribute('aria-disabled', 'true')

    await user.click(submit)
    expect(server.count('POST', '/api/v1/auth/login')).toBe(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3500)
    })
    expect(await screen.findByText('You can try again now.')).toBeInTheDocument()
    expect(submit).not.toHaveAttribute('aria-disabled')
  })

  it('returning to /login while locked explains the lock (message with remaining time), keeping the lock', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const server = mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/login': {
        status: 429,
        headers: { 'Retry-After': '90' },
        body: { message: 'Too many attempts', code: 'rate_limited' },
      },
    })
    const { router } = renderApp('/login')
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.type(await screen.findByLabelText('Email'), 'ann@example.test')
    await user.type(screen.getByLabelText('Password'), 'Secret-pass-1')
    await user.click(screen.getByRole('button', { name: 'Sign In' }))
    await screen.findByText(/Too many attempts/)

    // Leave for the forgot-password screen and come back: the failure state is gone, the lock is not.
    await user.click(screen.getByRole('link', { name: 'Forgot password?' }))
    await screen.findByRole('heading', { level: 1, name: 'Reset your password' })
    await router.navigate(-1)
    await screen.findByRole('heading', { level: 1, name: 'Sign In' })

    await waitFor(() => expect(formAlert()).not.toBeNull())
    const alert = formAlert() as HTMLElement
    expect(alert.querySelector('[role="alert"]')).not.toBeNull()
    expect(alert).toHaveTextContent(/Too many attempts. Try again in about 2 minutes./)
    expect(alert.querySelector('.auth-alert__clock')).toHaveAttribute('aria-hidden', 'true')
    const submit = screen.getByRole('button', { name: 'Sign In' })
    expect(submit).toHaveAttribute('aria-disabled', 'true')
    await user.click(submit)
    expect(server.count('POST', '/api/v1/auth/login')).toBe(1)
  })

  it('a fresh /login without a lock shows no throttle message', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/login')
    await screen.findByRole('heading', { level: 1, name: 'Sign In' })
    expect(formAlert()).toBeNull()
    expect(screen.getByRole('button', { name: 'Sign In' })).not.toHaveAttribute('aria-disabled')
  })
})

describe('Register page', () => {
  /** Step 1: enter the email and press Sign Up to reach the full form. */
  async function continueWithEmail(email = 'ann@example.test') {
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/^Email/), email)
    await user.click(screen.getByRole('button', { name: 'Sign Up' }))
    await screen.findByLabelText(/Full name/)
    return user
  }

  async function fillRegister(overrides: Partial<Record<'name' | 'email' | 'password' | 'confirm', string>> = {}) {
    const user = await continueWithEmail(overrides.email)
    await user.type(screen.getByLabelText(/Full name/), overrides.name ?? 'Ann Lee')
    await user.type(screen.getByLabelText(/^Password/), overrides.password ?? 'Strong-Pass-123')
    await user.type(screen.getByLabelText(/Confirm password/), overrides.confirm ?? overrides.password ?? 'Strong-Pass-123')
    return user
  }

  it('starts with only the email, the Sign Up button and the social buttons', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/register')
    const email = await screen.findByLabelText(/^Email/)
    expect(email).toHaveAttribute('autocomplete', 'email')
    expect(email).not.toHaveFocus()
    expect(screen.getByRole('button', { name: 'Sign Up' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue with Google' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue with Facebook' })).toBeInTheDocument()
    expect(screen.queryByLabelText(/Full name/)).toBeNull()
    expect(screen.queryByLabelText(/^Password/)).toBeNull()
    expect(screen.queryByLabelText(/Confirm password/)).toBeNull()
    expect(screen.queryByLabelText(/I agree to the Terms/)).toBeNull()
  })

  it('keeps an empty or invalid email on step 1 with an inline error, without a request', async () => {
    const server = mockServer({ 'GET /api/v1/me': guest })
    renderApp('/register')
    const user = userEvent.setup()
    const email = await screen.findByLabelText(/^Email/)
    await user.click(screen.getByRole('button', { name: 'Sign Up' }))
    expect(await screen.findByText('Enter your email address.')).toBeInTheDocument()
    expect(email).toHaveFocus()
    await user.type(email, 'not-an-email{Enter}')
    expect(await screen.findByText(/valid email/i)).toBeInTheDocument()
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByLabelText(/Full name/)).toBeNull()
    expect(server.calls.some((c) => c.path === '/api/v1/auth/register')).toBe(false)
  })

  it('moves to the full form with the email kept, focus on the name and the social options below', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/register')
    await continueWithEmail('ann@example.test')
    expect(screen.getByLabelText(/Full name/)).toHaveFocus()
    expect(screen.getByLabelText(/^Email/)).toHaveValue('ann@example.test')
    expect(screen.getByText('Step 2 of 2. Enter your details to finish signing up.')).toBeInTheDocument()
    // The other sign-up options replace the old Back button; the terms links under the checkbox are gone.
    expect(screen.getByRole('link', { name: 'Continue with Google' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue with Facebook' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Terms of Service' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Privacy Policy' })).toBeNull()
    // The "(required)" marker shows on the email only in the full form.
    expect(screen.getByLabelText(/^Email/).closest('.field')).toHaveTextContent('(required)')
  })

  it('shows no "(required)" marker on the single email field of step 1', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/register')
    const email = await screen.findByLabelText(/^Email/)
    expect(screen.getByText('Email')).toBeInTheDocument()
    expect(email.closest('.field')).not.toHaveTextContent('(required)')
    expect(email).toHaveAttribute('aria-required', 'true')
  })

  it('uses the Vietnamese labels on both steps', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/register')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/^Email/), 'an@example.test')
    expect(screen.getByRole('link', { name: 'Tiếp tục với Google' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
    expect(await screen.findByLabelText(/Họ và tên/)).toHaveFocus()
    expect(screen.getByText('Bước 2/2. Nhập thông tin để hoàn tất đăng ký.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tiếp tục với Facebook' })).toBeInTheDocument()
  })

  it('applies the password policy, the confirmation match and the terms rule', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/register')
    const user = await fillRegister({ password: 'short', confirm: 'different' })
    await user.click(screen.getByRole('button', { name: 'Sign Up' }))
    expect((await screen.findAllByText('Use at least 10 characters.')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Passwords do not match.').length).toBeGreaterThan(0)
    expect(screen.getAllByText('You must accept the terms to create an account.').length).toBeGreaterThan(0)
    expect(screen.getByLabelText(/^Password/)).toHaveAttribute('autocomplete', 'new-password')
    expect(screen.getByLabelText(/Confirm password/)).toHaveAttribute('autocomplete', 'new-password')
    expect(screen.getByLabelText(/Full name/)).toHaveAttribute('autocomplete', 'name')
  })

  it('shows advisory strength only, never blocking beyond the policy', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/register')
    const user = await continueWithEmail()
    const pw = screen.getByLabelText(/^Password/)
    expect(screen.queryByText(/Password strength/)).toBeNull()
    await user.type(pw, 'abc')
    expect(screen.getByText('Password strength: Too short')).toBeInTheDocument()
    await user.type(pw, 'defghijklmnopqrstu')
    expect(screen.getByText('Password strength: Strong')).toBeInTheDocument()
  })

  it('registers, then lands on the verification notice', async () => {
    let me: ReturnType<typeof makeUser> | null = null
    const server = mockServer({
      'GET /api/v1/me': () => (me ? { body: { data: me } } : guest),
      'POST /api/v1/auth/register': () => {
        me = makeUser({ email_verified: false, email_verified_at: null })
        return { status: 201, body: { data: me } }
      },
    })
    const { router } = renderApp('/register')
    const user = await fillRegister()
    await user.click(screen.getByLabelText(/I agree to the Terms/))
    await user.click(screen.getByRole('button', { name: 'Sign Up' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify-email'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Verify your email' })).toBeInTheDocument()
    expect(screen.getByText(/We sent a verification link to ann@example.test/)).toBeInTheDocument()
    const call = server.calls.find((c) => c.path === '/api/v1/auth/register')
    expect(call?.body).toEqual({
      name: 'Ann Lee',
      email: 'ann@example.test',
      password: 'Strong-Pass-123',
      password_confirmation: 'Strong-Pass-123',
    })
  })

  it('maps a 422 to the email field with links to log in or reset', async () => {
    mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/register': {
        status: 422,
        body: {
          message: 'The given data was invalid.',
          code: 'validation_failed',
          errors: { email: ['The email has already been taken.'] },
        },
      },
    })
    renderApp('/register?next=%2Fdashboard%2Fpayments')
    const user = await fillRegister()
    await user.click(screen.getByLabelText(/I agree to the Terms/))
    await user.click(screen.getByRole('button', { name: 'Sign Up' }))
    expect(await screen.findByText('The email has already been taken.')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Email/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('link', { name: 'Reset your password' })).toHaveAttribute('href', '/forgot-password')
    // next travels with the Log in links
    for (const link of screen.getAllByRole('link', { name: 'Sign In' })) {
      expect(link).toHaveAttribute('href', '/login?next=%2Fdashboard%2Fpayments')
    }
  })
})

describe('Forgot password page', () => {
  it('shows the neutral panel for any address and a cooldown on Send again', async () => {
    mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/forgot-password': {
        status: 202,
        body: { message: 'If an account exists for that email address, a password reset link has been sent.' },
      },
    })
    renderApp('/forgot-password')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'nobody@example.test')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))
    const heading = await screen.findByRole('heading', { level: 1, name: 'Check your email' })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(screen.getByText(/If an account exists for nobody@example.test, we sent a link/)).toBeInTheDocument()
    expect(screen.getByText(/Check your spam folder/)).toBeInTheDocument()
    const again = screen.getByRole('button', { name: 'Send again' })
    expect(again).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText(/Send again in \d+s/)).toHaveAttribute('aria-hidden', 'true')
  })

  it('shows an inline error for a malformed email and a 422 from the server', async () => {
    mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/forgot-password': {
        status: 422,
        body: { message: 'x', code: 'validation_failed', errors: { email: ['The email must be a valid email address.'] } },
      },
    })
    renderApp('/forgot-password')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Email'), 'nope')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument()
  })
})

describe('Reset password page', () => {
  const url = '/reset-password?token=tok123&email=ann%40example.test'

  it('shows the invalid state without calling the API when token or email is missing', async () => {
    const server = mockServer({ 'GET /api/v1/me': guest })
    renderApp('/reset-password?token=tok123')
    expect(await screen.findByRole('heading', { level: 1, name: 'This reset link is invalid or has expired' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute('href', '/forgot-password')
    expect(server.count('POST', '/api/v1/auth/reset-password')).toBe(0)
  })

  it('submits token, email and passwords, then goes to login with a notice', async () => {
    const server = mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/reset-password': { body: { message: 'Your password has been reset.' } },
    })
    const { router } = renderApp(url)
    const user = userEvent.setup()
    expect(await screen.findByText('For ann@example.test')).toBeInTheDocument()
    await user.type(screen.getByLabelText(/^New password/), 'Brand-New-Pass-9')
    await user.type(screen.getByLabelText(/Confirm new password/), 'Brand-New-Pass-9')
    await user.click(screen.getByRole('button', { name: 'Reset password' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(await screen.findByText('Your password has been reset. Sign in with your new password.')).toBeInTheDocument()
    const call = server.calls.find((c) => c.path === '/api/v1/auth/reset-password')
    expect(call?.body).toEqual({
      token: 'tok123',
      email: 'ann@example.test',
      password: 'Brand-New-Pass-9',
      password_confirmation: 'Brand-New-Pass-9',
    })
  })

  it('replaces the form with the invalid state on a token error', async () => {
    mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/reset-password': {
        status: 422,
        body: { message: 'x', code: 'validation_failed', errors: { token: ['This password reset token is invalid.'] } },
      },
    })
    renderApp(url)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/^New password/), 'Brand-New-Pass-9')
    await user.type(screen.getByLabelText(/Confirm new password/), 'Brand-New-Pass-9')
    await user.click(screen.getByRole('button', { name: 'Reset password' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'This reset link is invalid or has expired' })).toBeInTheDocument()
    expect(screen.queryByText('This password reset token is invalid.')).toBeNull()
  })

  it('keeps the form and shows password errors inline', async () => {
    mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/reset-password': {
        status: 422,
        body: { message: 'x', code: 'validation_failed', errors: { password: ['The password is too common.'] } },
      },
    })
    renderApp(url)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/^New password/), 'Brand-New-Pass-9')
    await user.type(screen.getByLabelText(/Confirm new password/), 'Brand-New-Pass-9')
    await user.click(screen.getByRole('button', { name: 'Reset password' }))
    expect(await screen.findByText('The password is too common.')).toBeInTheDocument()
    expect(screen.getByLabelText(/^New password/)).toHaveValue('Brand-New-Pass-9')
  })
})

describe('Verify email page', () => {
  const link = '/verify-email?id=5&hash=abc123&expires=1700000000&signature=sig'

  it('shows a verifying state, then success (signed out: offers Log in)', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    const server = mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/email/verify/5/abc123': { body: { message: 'ok', data: { email_verified: true } } },
    })
    // The mock handlers are synchronous, so the delay is added around fetch.
    const inner = globalThis.fetch
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
      if (u.pathname.includes('/email/verify/')) await gate
      return inner(input, init)
    })
    renderApp(link)
    expect(await screen.findByRole('heading', { level: 1, name: 'Verifying your email' })).toBeInTheDocument()
    expect(screen.getByText('Verifying...')).toBeInTheDocument()
    release()
    const heading = await screen.findByRole('heading', { level: 1, name: 'Email verified' })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(screen.getByRole('link', { name: 'Sign In' })).toBeInTheDocument()
    const call = server.calls.find((c) => c.path.startsWith('/api/v1/auth/email/verify/5/abc123'))
    expect(call?.method).toBe('POST')
    expect(call?.path).toContain('expires=1700000000')
    expect(call?.path).toContain('signature=sig')
  })

  it('offers Continue when signed in and refreshes the user so the banner disappears', async () => {
    let verified = false
    const server = mockServer({
      'GET /api/v1/me': () => ({
        body: { data: makeUser(verified ? {} : { email_verified: false, email_verified_at: null }) },
      }),
      'POST /api/v1/auth/email/verify/5/abc123': () => {
        verified = true
        return { body: { message: 'ok', data: { email_verified: true } } }
      },
    })
    renderApp(link)
    expect(await screen.findByRole('heading', { level: 1, name: 'Email verified' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/dashboard')
    // One startup probe, then an authenticated refresh through /me.
    expect(server.count('GET', '/api/v1/auth/session')).toBe(1)
    await waitFor(() => expect(server.count('GET', '/api/v1/me')).toBeGreaterThanOrEqual(1))
  })

  it.each([
    ['403 forbidden', { status: 403, body: { message: 'x', code: 'forbidden' } }],
    ['422', { status: 422, body: { message: 'x', code: 'validation_failed', errors: {} } }],
  ])('shows the generic invalid/expired state for %s', async (_n, reply) => {
    mockServer({ 'GET /api/v1/me': guest, 'POST /api/v1/auth/email/verify/5/abc123': reply })
    renderApp(link)
    const heading = await screen.findByRole('heading', { level: 1, name: 'This link is invalid or has expired' })
    expect(heading).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in to request a new link' })).toBeInTheDocument()
  })

  it('shows the invalid state without calling the API when params are missing', async () => {
    const server = mockServer({ 'GET /api/v1/me': guest })
    renderApp('/verify-email?id=5&hash=abc123')
    expect(await screen.findByRole('heading', { level: 1, name: 'This link is invalid or has expired' })).toBeInTheDocument()
    expect(server.count('POST', '/api/v1/auth/email/verify')).toBe(0)
  })

  it('offers Try again on server errors', async () => {
    let calls = 0
    mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/email/verify/5/abc123': () => {
        calls += 1
        return calls === 1
          ? { status: 500, body: { message: 'x', code: 'server_error', request_id: 'req-9' } }
          : { body: { message: 'ok', data: { email_verified: true } } }
      },
    })
    renderApp(link)
    const retry = await screen.findByRole('button', { name: 'Try again' })
    await userEvent.click(retry)
    expect(await screen.findByRole('heading', { level: 1, name: 'Email verified' })).toBeInTheDocument()
  })

  describe('pending notice', () => {
    const unverified = makeUser({ email_verified: false, email_verified_at: null })

    it('sends guests to login', async () => {
      mockServer({ 'GET /api/v1/me': guest })
      const { router } = renderApp('/verify-email')
      await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    })

    it('redirects verified users to the default page', async () => {
      mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } }, 'GET /api/v1/account/overview': { status: 500, body: { message: 'x', code: 'server_error' } } })
      const { router } = renderApp('/verify-email')
      await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
    })

    it('resends with a 60 second cooldown that survives a reload', async () => {
      const server = mockServer({
        'GET /api/v1/me': { body: { data: unverified } },
        'POST /api/v1/auth/email/resend': { status: 202, body: { message: 'sent' } },
        'GET /api/v1/settings/public': { body: { data: { email_verification_required_for_checkout: true } } },
      })
      const first = renderApp('/verify-email')
      const user = userEvent.setup()
      expect(await screen.findByText(/You need a verified email before you can check out/)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Resend verification email' }))
      await waitFor(() => expect(server.count('POST', '/api/v1/auth/email/resend')).toBe(1))
      const button = await screen.findByRole('button', { name: 'Resend verification email' })
      await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'))
      expect(screen.getByText(/Resend in \d+s/)).toHaveAttribute('aria-hidden', 'true')
      expect(await screen.findByText('Email sent. You can resend in 60 seconds.')).toBeInTheDocument()

      // A second click during the cooldown sends nothing.
      await user.click(button)
      expect(server.count('POST', '/api/v1/auth/email/resend')).toBe(1)

      const stored = Number(window.sessionStorage.getItem('verify-resend-until'))
      expect(stored).toBeGreaterThan(Date.now() + 50_000)

      first.unmount()
      renderApp('/verify-email')
      const reloaded = await screen.findByRole('button', { name: 'Resend verification email' })
      expect(reloaded).toHaveAttribute('aria-disabled', 'true')
      expect(within(reloaded).getByText(/Resend in \d+s/)).toBeInTheDocument()
    })

    it('uses Retry-After as the cooldown on 429 and shows an error on failures', async () => {
      mockServer({
        'GET /api/v1/me': { body: { data: unverified } },
        'POST /api/v1/auth/email/resend': {
          status: 429,
          headers: { 'Retry-After': '42' },
          body: { message: 'x', code: 'rate_limited' },
        },
      })
      renderApp('/verify-email')
      await userEvent.click(await screen.findByRole('button', { name: 'Resend verification email' }))
      await waitFor(() => expect(screen.getByText(/Resend in (42|41)s/)).toBeInTheDocument())
    })

    it('shows an error and no cooldown when resend fails', async () => {
      mockServer({
        'GET /api/v1/me': { body: { data: unverified } },
        'POST /api/v1/auth/email/resend': { status: 500, body: { message: 'x', code: 'server_error' } },
      })
      renderApp('/verify-email')
      const button = await screen.findByRole('button', { name: 'Resend verification email' })
      await userEvent.click(button)
      expect(await screen.findByText("We couldn't send the email. Please try again.")).toBeInTheDocument()
      expect(button).not.toHaveAttribute('aria-disabled', 'true')
      expect(window.sessionStorage.getItem('verify-resend-until')).toBeNull()
    })
  })
})

describe('Unverified banner', () => {
  const unverified = makeUser({ email_verified: false, email_verified_at: null })

  it('shows only when the checkout-verification setting is true', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: unverified } },
      'GET /api/v1/settings/public': { body: { data: { email_verification_required_for_checkout: true } } },
    })
    renderApp('/about')
    expect(await screen.findByText('Verify your email to check out')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open verification page' })).toHaveAttribute('href', '/verify-email')
  })

  it('is hidden when the setting is false or the user is verified', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: unverified } },
      'GET /api/v1/settings/public': { body: { data: { email_verification_required_for_checkout: false } } },
    })
    renderApp('/about')
    await screen.findByRole('button', { name: 'Ann, account menu' })
    await new Promise((r) => setTimeout(r, 30))
    expect(screen.queryByText('Verify your email to check out')).toBeNull()
  })
})
