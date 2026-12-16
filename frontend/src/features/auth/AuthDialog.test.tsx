import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyList, makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from './throttle'

/**
 * Sign in, sign up and forgot password as steps of one dialog over the current page
 * (`?auth=login|register|forgot`; docs/design-system/README.md "Auth dialog and onboarding wizard").
 * The page under the dialog may hold other email fields (home contact form), so every query is
 * scoped to the dialog.
 */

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

const formAlert = (scope: HTMLElement) => scope.querySelector<HTMLElement>('.auth-alert')

/** The open auth dialog, once its step content has rendered (the body may load lazily). */
async function openDialog(name: string) {
  const dialog = await screen.findByRole('dialog', { name })
  await within(dialog).findByRole('heading', { level: 2, name })
  return dialog
}

async function fillLogin(dialog: HTMLElement, email = 'ann@example.test', password = 'Secret-pass-1', user = userEvent.setup()) {
  await user.type(await within(dialog).findByLabelText('Email'), email)
  await user.type(within(dialog).getByLabelText('Password'), password)
  return user
}

/** A guest whose /me turns into `user` after the login (or register) call succeeds. */
function signInServer(extra: Parameters<typeof mockServer>[0] = {}, user = makeUser()) {
  let signedIn = false
  return mockServer({
    'GET /api/v1/me': () => (signedIn ? { body: { data: user } } : guest),
    'POST /api/v1/auth/login': () => {
      signedIn = true
      return { body: { data: user } }
    },
    ...extra,
  })
}

describe('Auth dialog: opening and closing', () => {
  it('opens over the current page from ?auth=login, as a dialog with an h2 title and a translated close button', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/about?auth=login')
    const dialog = await openDialog('Sign In')
    // The page underneath stays rendered.
    expect(screen.getByRole('heading', { level: 1, name: /^About/ })).toBeInTheDocument()
    expect(within(dialog).queryByRole('heading', { level: 1 })).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeEnabled()
    // Login is the first step of its flow: no back arrow.
    expect(within(dialog).queryByRole('button', { name: 'Back' })).toBeNull()
  })

  it('close (X) removes the dialog parameters and keeps the page and its own query', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    const { router } = renderApp('/about?ref=promo&auth=login&next=%2Fdashboard&notice=required')
    const dialog = await openDialog('Sign In')
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(router.state.location.pathname).toBe('/about')
    expect(router.state.location.search).toBe('?ref=promo')
    expect(screen.getByRole('heading', { level: 1, name: /^About/ })).toBeInTheDocument()
  })

  it('Escape closes the dialog on a dismissible step', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    const { router } = renderApp('/about?auth=register')
    await openDialog('Sign Up')
    await userEvent.setup().keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(router.state.location.pathname).toBe('/about')
    expect(router.state.location.search).toBe('')
  })

  it('an unknown ?auth value opens nothing', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/about?auth=admin')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each([
    ['/login?next=%2Fdashboard%2Forders&notice=required', '?auth=login&next=%2Fdashboard%2Forders&notice=required', 'Sign In'],
    ['/register?next=%2Fpackages', '?auth=register&next=%2Fpackages', 'Sign Up'],
    ['/forgot-password', '?auth=forgot', 'Reset your password'],
  ])('the old URL %s opens the dialog over the home page, keeping next and notice', async (path, search, title) => {
    mockServer({ 'GET /api/v1/me': guest })
    const { router } = renderApp(path)
    await openDialog(title)
    expect(router.state.location.pathname).toBe('/')
    expect(router.state.location.search).toBe(search)
  })

  it('header Sign In opens the dialog over the same page', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    const { router } = renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    const header = document.querySelector<HTMLElement>('header.hdr')!
    await userEvent.setup().click(await within(header).findByRole('link', { name: 'Sign In' }))
    await openDialog('Sign In')
    expect(router.state.location.pathname).toBe('/about')
    expect(router.state.location.search).toBe('?auth=login')
  })
})

describe('Auth dialog: Sign in', () => {
  it('validates required fields without calling the API', async () => {
    const server = mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=login')
    const dialog = await openDialog('Sign In')
    const user = userEvent.setup()
    await user.click(await within(dialog).findByRole('button', { name: 'Sign In' }))
    expect((await within(dialog).findAllByText('Enter your email address.')).length).toBeGreaterThan(0)
    expect(within(dialog).getAllByText('Enter your password.').length).toBeGreaterThan(0)
    // two errors: the summary is shown and receives focus
    expect(within(dialog).getByText('Please fix the following')).toBeInTheDocument()
    await waitFor(() => expect(dialog.querySelector('.form-summary-wrap')).toHaveFocus())
    expect(server.count('POST', '/api/v1/auth/login')).toBe(0)
  })

  it('validates the email format', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=login')
    const dialog = await openDialog('Sign In')
    const user = await fillLogin(dialog, 'not-an-email', 'x')
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    expect(await within(dialog).findByText('Enter a valid email address.')).toBeInTheDocument()
  })

  it('uses the autocomplete attributes from the spec', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=login')
    const dialog = await openDialog('Sign In')
    const email = await within(dialog).findByLabelText('Email')
    expect(email).toHaveAttribute('autocomplete', 'username')
    expect(email).toHaveAttribute('type', 'email')
    expect(within(dialog).getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password')
  })

  it('shows one generic message for invalid credentials and highlights no field', async () => {
    mockServer({ 'GET /api/v1/me': guest, 'POST /api/v1/auth/login': invalidCreds })
    renderApp('/?auth=login')
    const dialog = await openDialog('Sign In')
    const user = await fillLogin(dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    await within(dialog).findByText('Email or password is incorrect.')
    const alert = formAlert(dialog) as HTMLElement
    expect(alert).toHaveTextContent('Email or password is incorrect.')
    // The server text must never be shown.
    expect(screen.queryByText('Invalid credentials.')).toBeNull()
    expect(within(dialog).getByLabelText('Email')).not.toHaveAttribute('aria-invalid')
    expect(within(dialog).getByLabelText('Password')).not.toHaveAttribute('aria-invalid')
    // Nothing is cleared, including the password.
    expect(within(dialog).getByLabelText('Email')).toHaveValue('ann@example.test')
    expect(within(dialog).getByLabelText('Password')).toHaveValue('Secret-pass-1')
    await waitFor(() => expect(alert).toHaveFocus())
  })

  it('gives the same result for an unknown email and a wrong password (no enumeration)', async () => {
    const wrongPassword = { ...invalidCreds, body: { ...invalidCreds.body, errors: { password: ['These credentials do not match our records.'] } } }
    const results: string[] = []
    for (const reply of [invalidCreds, wrongPassword, guest]) {
      mockServer({ 'GET /api/v1/me': guest, 'POST /api/v1/auth/login': reply })
      const { unmount } = renderApp('/?auth=login')
      const dialog = await openDialog('Sign In')
      const user = await fillLogin(dialog)
      await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
      await within(dialog).findByText('Email or password is incorrect.')
      results.push(formAlert(dialog)?.textContent ?? '')
      expect(dialog.querySelectorAll('[aria-invalid]')).toHaveLength(0)
      unmount()
    }
    expect(new Set(results).size).toBe(1)
  })

  it('submits a trimmed lowercase email with the CSRF header, then follows next and closes', async () => {
    const server = signInServer({ 'GET /api/v1/account/orders': { body: emptyList() } })
    const { router } = renderApp('/?auth=login&next=%2Fdashboard%2Forders')
    const dialog = await openDialog('Sign In')
    const user = await fillLogin(dialog, '  Ann@Example.TEST ', 'Secret-pass-1')
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/orders'))
    expect(router.state.location.search).toBe('')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Sign In' })).toBeNull())
    const call = server.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/auth/login')
    expect(call?.body).toEqual({ email: 'ann@example.test', password: 'Secret-pass-1', remember: false })
    expect(call?.headers['X-XSRF-TOKEN']).toBe('test-token')
  })

  it('without next, a customer lands on /dashboard and an admin on /admin', async () => {
    for (const [role, landing] of [
      ['CUSTOMER', '/dashboard'],
      ['ADMIN', '/admin'],
    ]) {
      signInServer({ 'GET /api/v1/account/overview': { status: 500, body: { message: 'x', code: 'server_error' } } }, makeUser({ role }))
      const { router, unmount } = renderApp('/about?auth=login')
      const dialog = await openDialog('Sign In')
      const user = await fillLogin(dialog)
      await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
      await waitFor(() => expect(router.state.location.pathname).toBe(landing))
      unmount()
    }
  })

  it('offers an unticked "Remember me" box and sends remember: true when ticked', async () => {
    const server = signInServer({ 'GET /api/v1/account/overview': { status: 500, body: { message: 'x', code: 'server_error' } } })
    const { router } = renderApp('/?auth=login')
    const dialog = await openDialog('Sign In')
    const user = await fillLogin(dialog)
    const box = within(dialog).getByRole('checkbox', { name: 'Remember me' })
    expect(box).not.toBeChecked()
    await user.click(box)
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
    const call = server.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/auth/login')
    expect(call?.body).toEqual({ email: 'ann@example.test', password: 'Secret-pass-1', remember: true })
  })

  it.each([
    ['an absolute URL', 'https%3A%2F%2Fevil.com'],
    ['a protocol-relative URL', '%2F%2Fevil.com'],
    ['a URL that would reopen the dialog', '%2Fpackages%3Fauth%3Dlogin'],
  ])('does not follow %s as next after login', async (_n, next) => {
    signInServer({ 'GET /api/v1/account/overview': { status: 500, body: { message: 'x', code: 'server_error' } } })
    const { router } = renderApp(`/?auth=login&next=${next}`)
    const dialog = await openDialog('Sign In')
    const user = await fillLogin(dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
    expect(router.state.location.search).toBe('')
  })

  it('shows the notice passed through the URL (notice=required)', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=login&notice=required')
    const dialog = await openDialog('Sign In')
    expect(within(dialog).getByText('Sign in to continue.')).toBeInTheDocument()
  })

  it('shows a network error message', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=login')
    const dialog = await openDialog('Sign In')
    const user = await fillLogin(dialog)
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    expect(await within(dialog).findByText("We couldn't reach the server. Check your connection and try again.")).toBeInTheDocument()
  })

  it('shows the suspended-account message on 403', async () => {
    mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/login': {
        status: 403,
        body: { message: 'This account is currently unavailable. Please contact support.', code: 'forbidden' },
      },
    })
    renderApp('/?auth=login')
    const dialog = await openDialog('Sign In')
    const user = await fillLogin(dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    expect(await within(dialog).findByText(/This account can't be used right now/)).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/contact')
  })

  it('shows the 5xx message with the request id', async () => {
    mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/login': { status: 500, body: { message: 'x', code: 'server_error', request_id: 'req-123abc' } },
    })
    renderApp('/?auth=login')
    const dialog = await openDialog('Sign In')
    const user = await fillLogin(dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    expect(await within(dialog).findByText('Something went wrong on our side. Please try again.')).toBeInTheDocument()
    expect(within(dialog).getByText('Reference: req-123abc')).toBeInTheDocument()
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
    renderApp('/?auth=login')
    const dialog = await openDialog('Sign In')
    const user = await fillLogin(dialog, undefined, undefined, userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
    const submit = within(dialog).getByRole('button', { name: 'Sign In' })
    await user.click(submit)

    await within(dialog).findByText(/Too many attempts/)
    const alert = formAlert(dialog) as HTMLElement
    expect(alert).toHaveTextContent('Too many attempts. Try again in 3 seconds.')
    // The ticking clock is hidden from assistive tech, so it is never announced.
    expect(alert.querySelector('.auth-alert__clock')).toHaveAttribute('aria-hidden', 'true')
    expect(submit).toHaveAttribute('aria-disabled', 'true')

    await user.click(submit)
    expect(server.count('POST', '/api/v1/auth/login')).toBe(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3500)
    })
    expect(await within(dialog).findByText('You can try again now.')).toBeInTheDocument()
    expect(submit).not.toHaveAttribute('aria-disabled')
  })

  it('switching to forgot password and back keeps the lock and explains it (remaining time)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const server = mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/login': {
        status: 429,
        headers: { 'Retry-After': '90' },
        body: { message: 'Too many attempts', code: 'rate_limited' },
      },
    })
    renderApp('/?auth=login')
    const dialog = await openDialog('Sign In')
    const user = await fillLogin(dialog, undefined, undefined, userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    await within(dialog).findByText(/Too many attempts/)

    // Forgot password is a step of the same dialog; its back arrow returns to Sign In.
    await user.click(within(dialog).getByRole('button', { name: 'Forgot password?' }))
    await within(dialog).findByRole('heading', { level: 2, name: 'Reset your password' })
    await user.click(within(dialog).getByRole('button', { name: 'Back' }))
    await within(dialog).findByRole('heading', { level: 2, name: 'Sign In' })

    await waitFor(() => expect(formAlert(dialog)).not.toBeNull())
    const alert = formAlert(dialog) as HTMLElement
    expect(alert.querySelector('[role="alert"]')).not.toBeNull()
    expect(alert).toHaveTextContent(/Too many attempts. Try again in about 2 minutes./)
    expect(alert.querySelector('.auth-alert__clock')).toHaveAttribute('aria-hidden', 'true')
    const submit = within(dialog).getByRole('button', { name: 'Sign In' })
    expect(submit).toHaveAttribute('aria-disabled', 'true')
    await user.click(submit)
    expect(server.count('POST', '/api/v1/auth/login')).toBe(1)
  })

  it('a fresh dialog without a lock shows no throttle message', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=login')
    const dialog = await openDialog('Sign In')
    expect(formAlert(dialog)).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Sign In' })).not.toHaveAttribute('aria-disabled')
  })

  it('"Sign Up" switches to the register step (no back arrow), keeping next', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    const { router } = renderApp('/about?auth=login&next=%2Fpackages')
    const dialog = await openDialog('Sign In')
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Sign Up' }))
    await within(dialog).findByRole('heading', { level: 2, name: 'Sign Up' })
    expect(router.state.location.pathname).toBe('/about')
    expect(router.state.location.search).toBe('?auth=register&next=%2Fpackages')
    expect(within(dialog).queryByRole('button', { name: 'Back' })).toBeNull()
  })
})

describe('Auth dialog: Sign up', () => {
  /** Step 1: enter the email and press Sign Up to reach the full form. */
  async function continueWithEmail(dialog: HTMLElement, email = 'ann@example.test') {
    const user = userEvent.setup()
    await user.type(await within(dialog).findByLabelText(/^Email/), email)
    await user.click(within(dialog).getByRole('button', { name: 'Sign Up' }))
    await within(dialog).findByLabelText(/Full name/)
    return user
  }

  async function fillRegister(
    dialog: HTMLElement,
    overrides: Partial<Record<'name' | 'email' | 'password' | 'confirm', string>> = {},
  ) {
    const user = await continueWithEmail(dialog, overrides.email)
    await user.type(within(dialog).getByLabelText(/Full name/), overrides.name ?? 'Ann Lee')
    await user.type(within(dialog).getByLabelText(/^Password/), overrides.password ?? 'Strong-Pass-123')
    await user.type(
      within(dialog).getByLabelText(/Confirm password/),
      overrides.confirm ?? overrides.password ?? 'Strong-Pass-123',
    )
    return user
  }

  it('starts with only the email, the Sign Up button, the social buttons and the legal links', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=register')
    const dialog = await openDialog('Sign Up')
    const email = await within(dialog).findByLabelText(/^Email/)
    expect(email).toHaveAttribute('autocomplete', 'email')
    expect(email).not.toHaveFocus()
    expect(within(dialog).getByRole('button', { name: 'Sign Up' })).toHaveAttribute('type', 'submit')
    expect(within(dialog).getByRole('link', { name: 'Continue with Google' })).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Continue with Facebook' })).toBeInTheDocument()
    // Provider sign-up skips the box below, so the texts are linked next to the buttons.
    expect(within(dialog).getByRole('link', { name: 'Terms of use' })).toHaveAttribute('href', '/terms')
    expect(within(dialog).getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/privacy-policy')
    expect(within(dialog).queryByLabelText(/Full name/)).toBeNull()
    expect(within(dialog).queryByLabelText(/^Password/)).toBeNull()
    expect(within(dialog).queryByLabelText(/Confirm password/)).toBeNull()
    expect(within(dialog).queryByLabelText(/I agree to the Terms/)).toBeNull()
    expect(within(dialog).queryByRole('button', { name: 'Back' })).toBeNull()
  })

  it('keeps an empty or invalid email on step 1 with an inline error, without a request', async () => {
    const server = mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=register')
    const dialog = await openDialog('Sign Up')
    const user = userEvent.setup()
    const email = await within(dialog).findByLabelText(/^Email/)
    await user.click(within(dialog).getByRole('button', { name: 'Sign Up' }))
    expect(await within(dialog).findByText('Enter your email address.')).toBeInTheDocument()
    expect(email).toHaveFocus()
    await user.type(email, 'not-an-email{Enter}')
    expect(await within(dialog).findByText(/valid email/i)).toBeInTheDocument()
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(within(dialog).queryByLabelText(/Full name/)).toBeNull()
    expect(server.calls.some((c) => c.path === '/api/v1/auth/register')).toBe(false)
  })

  it('moves to step 2 with the email kept read-only, focus on the name and a back arrow', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=register')
    const dialog = await openDialog('Sign Up')
    await continueWithEmail(dialog, 'ann@example.test')
    await waitFor(() => expect(within(dialog).getByLabelText(/Full name/)).toHaveFocus())
    const email = within(dialog).getByLabelText(/^Email/)
    expect(email).toHaveValue('ann@example.test')
    expect(email).toHaveAttribute('readonly')
    expect(within(dialog).getByText('Step 2 of 2. Enter your details to finish signing up.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Back' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Create account' })).toHaveAttribute('type', 'submit')
    // The "(required)" marker shows on the email only in the full form.
    expect(email.closest('.field')).toHaveTextContent('(required)')
  })

  it('the back arrow returns to step 1 keeping the email, and Sign Up again keeps the details', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=register')
    const dialog = await openDialog('Sign Up')
    const user = await continueWithEmail(dialog, 'ann@example.test')
    await user.type(within(dialog).getByLabelText(/Full name/), 'Ann Lee')
    await user.click(within(dialog).getByRole('button', { name: 'Back' }))
    const email = await within(dialog).findByLabelText(/^Email/)
    expect(within(dialog).queryByLabelText(/Full name/)).toBeNull()
    expect(email).toHaveValue('ann@example.test')
    expect(email).not.toHaveAttribute('readonly')
    expect(within(dialog).queryByRole('button', { name: 'Back' })).toBeNull()
    await user.click(within(dialog).getByRole('button', { name: 'Sign Up' }))
    expect(await within(dialog).findByLabelText(/Full name/)).toHaveValue('Ann Lee')
  })

  it('shows no "(required)" marker on the single email field of step 1', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=register')
    const dialog = await openDialog('Sign Up')
    const email = await within(dialog).findByLabelText(/^Email/)
    expect(email.closest('.field')).not.toHaveTextContent('(required)')
    expect(email).toHaveAttribute('aria-required', 'true')
  })

  it('uses the Vietnamese labels on both steps', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=register')
    const dialog = await openDialog('Đăng ký tài khoản')
    const user = userEvent.setup()
    await user.type(await within(dialog).findByLabelText(/^Email/), 'an@example.test')
    expect(within(dialog).getByRole('link', { name: 'Tiếp tục với Google' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Đóng' })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Đăng ký' }))
    await waitFor(async () => expect(await within(dialog).findByLabelText(/Họ và tên/)).toHaveFocus())
    expect(within(dialog).getByText('Bước 2/2. Nhập thông tin để hoàn tất đăng ký.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Quay lại' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Tạo tài khoản' })).toHaveAttribute('type', 'submit')
  })

  it('applies the password policy, the confirmation match and the terms rule', async () => {
    const server = mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=register')
    const dialog = await openDialog('Sign Up')
    const user = await fillRegister(dialog, { password: 'short', confirm: 'different' })
    await user.click(within(dialog).getByRole('button', { name: 'Create account' }))
    expect((await within(dialog).findAllByText('Use at least 10 characters.')).length).toBeGreaterThan(0)
    expect(within(dialog).getAllByText('Passwords do not match.').length).toBeGreaterThan(0)
    expect(within(dialog).getAllByText('You must accept the terms to create an account.').length).toBeGreaterThan(0)
    expect(within(dialog).getByLabelText(/^Password/)).toHaveAttribute('autocomplete', 'new-password')
    expect(within(dialog).getByLabelText(/Confirm password/)).toHaveAttribute('autocomplete', 'new-password')
    expect(within(dialog).getByLabelText(/Full name/)).toHaveAttribute('autocomplete', 'name')
    expect(server.count('POST', '/api/v1/auth/register')).toBe(0)
  })

  it('shows advisory strength only, never blocking beyond the policy', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=register')
    const dialog = await openDialog('Sign Up')
    const user = await continueWithEmail(dialog)
    const pw = within(dialog).getByLabelText(/^Password/)
    expect(within(dialog).queryByText(/Password strength/)).toBeNull()
    await user.type(pw, 'abc')
    expect(within(dialog).getByText('Password strength: Too short')).toBeInTheDocument()
    await user.type(pw, 'defghijklmnopqrstu')
    expect(within(dialog).getByText('Password strength: Strong')).toBeInTheDocument()
  })

  it('registers, then continues in the same dialog with the onboarding survey (no redirect to /verify-email)', async () => {
    let me: ReturnType<typeof makeUser> | null = null
    const server = mockServer({
      'GET /api/v1/me': () => (me ? { body: { data: me } } : guest),
      'POST /api/v1/auth/register': () => {
        me = makeUser({ email_verified: false, email_verified_at: null, onboarding_completed: false })
        return { status: 201, body: { data: me } }
      },
    })
    const { router } = renderApp('/?auth=register&next=%2Fpackages')
    const dialog = await openDialog('Sign Up')
    const user = await fillRegister(dialog)
    await user.click(within(dialog).getByLabelText(/I agree to the Terms/))
    await user.click(within(dialog).getByRole('button', { name: 'Create account' }))
    // Same dialog element, now the first onboarding step; nothing navigated away.
    expect(await within(dialog).findByRole('heading', { level: 2, name: 'What should we call you?' })).toBeInTheDocument()
    expect(dialog).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(router.state.location.search).toBe('?auth=register&next=%2Fpackages')
    expect(within(dialog).getByText('Step 1 of 5')).toBeInTheDocument()
    expect(await within(dialog).findByLabelText(/What should we call you/)).toHaveValue('Ann')
    expect(within(dialog).queryByRole('button', { name: 'Close' })).toBeNull()
    const call = server.calls.find((c) => c.path === '/api/v1/auth/register')
    expect(call?.body).toEqual({
      name: 'Ann Lee',
      email: 'ann@example.test',
      password: 'Strong-Pass-123',
      password_confirmation: 'Strong-Pass-123',
      accept_terms: true,
    })
  })

  it('maps a 422 "email taken" to the email field with Sign In and Reset your password actions that keep next', async () => {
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
    const { router } = renderApp('/?auth=register&next=%2Fdashboard%2Fpayments')
    const dialog = await openDialog('Sign Up')
    const user = await fillRegister(dialog)
    await user.click(within(dialog).getByLabelText(/I agree to the Terms/))
    await user.click(within(dialog).getByRole('button', { name: 'Create account' }))
    expect(await within(dialog).findByText('The email has already been taken.')).toBeInTheDocument()
    expect(within(dialog).getByLabelText(/^Email/)).toHaveAttribute('aria-invalid', 'true')
    expect(within(dialog).getByRole('button', { name: 'Sign In' })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Reset your password' }))
    await within(dialog).findByRole('heading', { level: 2, name: 'Reset your password' })
    expect(router.state.location.search).toBe('?auth=forgot&next=%2Fdashboard%2Fpayments')
    // The typed email carries over to the next step.
    expect(await within(dialog).findByLabelText('Email')).toHaveValue('ann@example.test')
  })

  it('the "email taken" Sign In action switches to the sign-in step keeping next', async () => {
    mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/register': {
        status: 422,
        body: { message: 'x', code: 'validation_failed', errors: { email: ['The email has already been taken.'] } },
      },
    })
    const { router } = renderApp('/?auth=register&next=%2Fdashboard%2Fpayments')
    const dialog = await openDialog('Sign Up')
    const user = await fillRegister(dialog)
    await user.click(within(dialog).getByLabelText(/I agree to the Terms/))
    await user.click(within(dialog).getByRole('button', { name: 'Create account' }))
    await within(dialog).findByText('The email has already been taken.')
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    await within(dialog).findByRole('heading', { level: 2, name: 'Sign In' })
    expect(router.state.location.search).toBe('?auth=login&next=%2Fdashboard%2Fpayments')
    expect(await within(dialog).findByLabelText('Email')).toHaveValue('ann@example.test')
  })
})

describe('Auth dialog: Forgot password', () => {
  it('is reached from Sign In, has a back arrow to Sign In, and starts over each time', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    const { router } = renderApp('/about?auth=login')
    const dialog = await openDialog('Sign In')
    const user = userEvent.setup()
    await user.click(within(dialog).getByRole('button', { name: 'Forgot password?' }))
    const heading = await within(dialog).findByRole('heading', { level: 2, name: 'Reset your password' })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(router.state.location.search).toBe('?auth=forgot')
    expect(router.state.location.pathname).toBe('/about')
    await user.click(within(dialog).getByRole('button', { name: 'Back' }))
    await within(dialog).findByRole('heading', { level: 2, name: 'Sign In' })
    expect(router.state.location.search).toBe('?auth=login')
  })

  it('shows the neutral sent panel for any address and a cooldown on Send again', async () => {
    const server = mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/forgot-password': {
        status: 202,
        body: { message: 'If an account exists for that email address, a password reset link has been sent.' },
      },
    })
    renderApp('/?auth=forgot')
    const dialog = await openDialog('Reset your password')
    const user = userEvent.setup()
    await user.type(await within(dialog).findByLabelText('Email'), ' Nobody@Example.test ')
    await user.click(within(dialog).getByRole('button', { name: 'Send reset link' }))
    const heading = await within(dialog).findByRole('heading', { level: 2, name: 'Check your email' })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(within(dialog).getByText(/If an account exists for Nobody@Example.test, we sent a link/)).toBeInTheDocument()
    expect(within(dialog).getByText(/Check your spam folder/)).toBeInTheDocument()
    const again = within(dialog).getByRole('button', { name: 'Send again' })
    expect(again).toHaveAttribute('aria-disabled', 'true')
    expect(within(dialog).getByText(/Send again in \d+s/)).toHaveAttribute('aria-hidden', 'true')
    expect(server.calls.find((c) => c.path === '/api/v1/auth/forgot-password')?.body).toEqual({ email: 'nobody@example.test' })

    // "Back to sign in" returns to the Sign In step.
    await user.click(within(dialog).getByRole('button', { name: 'Back to sign in' }))
    await within(dialog).findByRole('heading', { level: 2, name: 'Sign In' })
  })

  it('shows an inline error for a malformed email without a request', async () => {
    const server = mockServer({ 'GET /api/v1/me': guest })
    renderApp('/?auth=forgot')
    const dialog = await openDialog('Reset your password')
    const user = userEvent.setup()
    await user.type(await within(dialog).findByLabelText('Email'), 'nope')
    await user.click(within(dialog).getByRole('button', { name: 'Send reset link' }))
    expect(await within(dialog).findByText('Enter a valid email address.')).toBeInTheDocument()
    expect(server.count('POST', '/api/v1/auth/forgot-password')).toBe(0)
  })

  it('maps a server 422 to the email field', async () => {
    mockServer({
      'GET /api/v1/me': guest,
      'POST /api/v1/auth/forgot-password': {
        status: 422,
        body: { message: 'x', code: 'validation_failed', errors: { email: ['The email must be a valid email address.'] } },
      },
    })
    renderApp('/?auth=forgot')
    const dialog = await openDialog('Reset your password')
    const user = userEvent.setup()
    await user.type(await within(dialog).findByLabelText('Email'), 'ann@example.test')
    await user.click(within(dialog).getByRole('button', { name: 'Send reset link' }))
    expect(await within(dialog).findByText('The email must be a valid email address.')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('Auth dialog: social_error', () => {
  it('shows the provider error as an alert in the dialog and removes only social_error from the URL', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    const { router } = renderApp('/?auth=login&social_error=no_email&next=%2Fpackages')
    const dialog = await openDialog('Sign In')
    const text = 'Your Facebook account has no email. Sign up with email or Google instead.'
    expect(await within(dialog).findByText(text)).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login&next=%2Fpackages'))
    expect(within(dialog).getByText(text)).toBeInTheDocument()
  })
})
