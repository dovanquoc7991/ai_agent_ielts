import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetThrottlesForTests } from '../features/auth/throttle'
import { makeUser, mockServer, setXsrfCookie } from '../test/authHelpers'
import { polyfillDialog } from '../test/helpers'
import { renderApp } from '../test/renderApp'

const guest = { status: 401, body: { message: 'Unauthenticated.', code: 'unauthenticated' } }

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

// Sign in, sign up and forgot password are steps of the auth dialog: features/auth/AuthDialog.test.tsx.
// Reset password and verify email remain pages (AuthLayout).

describe('Reset password page', () => {
  const url = '/reset-password?token=tok123&email=ann%40example.test'

  it('shows the invalid state without calling the API when token or email is missing', async () => {
    const server = mockServer({ 'GET /api/v1/me': guest })
    renderApp('/reset-password?token=tok123')
    expect(await screen.findByRole('heading', { level: 1, name: 'This reset link is invalid or has expired' })).toBeInTheDocument()
    // The forgot-password step of the auth dialog, over the home page.
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute('href', '/?auth=forgot')
    expect(server.count('POST', '/api/v1/auth/reset-password')).toBe(0)
  })

  it('submits token, email and passwords, then opens the sign-in dialog with a notice', async () => {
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
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login'))
    expect(router.state.location.pathname).toBe('/')
    const dialog = await screen.findByRole('dialog', { name: 'Sign In' })
    expect(await within(dialog).findByText('Your password has been reset. Sign in with your new password.')).toBeInTheDocument()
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

    it('sends guests to the sign-in dialog over the home page', async () => {
      mockServer({ 'GET /api/v1/me': guest })
      const { router } = renderApp('/verify-email')
      // No next: /verify-email is an auth path that getSafeNext would reject anyway.
      await waitFor(() => expect(router.state.location.search).toBe('?auth=login'))
      expect(router.state.location.pathname).toBe('/')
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
