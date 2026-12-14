import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_URL } from '../../api'
import { socialProviders } from '../../api/settings'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from './throttle'

const guest = { 'GET /api/v1/me': { status: 401, body: { message: 'Unauthenticated.', code: 'unauthenticated' } } }
const signedIn = { 'GET /api/v1/me': { body: { data: makeUser() } } }
const settings = (providers: string[]) => ({
  'GET /api/v1/settings/public': { body: { data: { site_name: 'Test Site', social_providers: providers } } },
})
const redirect = (provider: string, next?: string) =>
  `${API_URL}/api/v1/auth/${provider}/redirect${next ? `?next=${encodeURIComponent(next)}` : ''}`

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  window.localStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  resetViewport()
  window.localStorage.clear()
})

describe('socialProviders()', () => {
  it('keeps known providers in a fixed order and drops unknown or malformed values', () => {
    expect(socialProviders({ social_providers: ['facebook', 'twitter', 'google', 'GOOGLE', 1, null] })).toEqual([
      'google',
      'facebook',
    ])
    expect(socialProviders({ social_providers: ['twitter'] })).toEqual([])
  })

  it('returns no providers for a missing key, a non-array value or missing settings', () => {
    expect(socialProviders({ site_name: 'Test Site' })).toEqual([])
    expect(socialProviders({ social_providers: 'google' })).toEqual([])
    expect(socialProviders({ social_providers: null })).toEqual([])
    expect(socialProviders(undefined)).toEqual([])
  })
})

describe('Social sign-in buttons', () => {
  it('shows both providers under the login form as plain links to the API, with no next by default', async () => {
    mockServer({ ...guest, ...settings(['google', 'facebook']) })
    renderApp('/login')
    const google = await screen.findByRole('link', { name: 'Continue with Google' })
    const facebook = screen.getByRole('link', { name: 'Continue with Facebook' })
    expect(google).toHaveAttribute('href', redirect('google'))
    expect(facebook).toHaveAttribute('href', redirect('facebook'))
    expect(screen.getByText('or')).toBeInTheDocument()
  })

  it('carries a safe next, encoded, and drops an unsafe one', async () => {
    mockServer({ ...guest, ...settings(['google']) })
    const { unmount } = renderApp('/login?next=%2Fdashboard%2Forders%3Fpage%3D2')
    expect(await screen.findByRole('link', { name: 'Continue with Google' })).toHaveAttribute(
      'href',
      redirect('google', '/dashboard/orders?page=2'),
    )
    unmount()

    mockServer({ ...guest, ...settings(['google']) })
    renderApp('/login?next=%2F%2Fevil.example')
    expect(await screen.findByRole('link', { name: 'Continue with Google' })).toHaveAttribute('href', redirect('google'))
  })

  it('always shows both providers, even when the server has not configured them', async () => {
    mockServer({ ...guest, ...settings([]) })
    renderApp('/register?next=%2Fpackages')
    // Unconfigured providers still link to the API, which answers with ?social_error=unavailable.
    expect(await screen.findByRole('link', { name: 'Continue with Google' })).toHaveAttribute(
      'href',
      redirect('google', '/packages'),
    )
    expect(screen.getByRole('link', { name: 'Continue with Facebook' })).toHaveAttribute(
      'href',
      redirect('facebook', '/packages'),
    )
    expect(screen.getByText('or')).toBeInTheDocument()
  })

  it('drops an unsafe next on the register page', async () => {
    mockServer({ ...guest, ...settings(['google', 'facebook']) })
    renderApp('/register?next=https%3A%2F%2Fevil.example')
    expect(await screen.findByRole('link', { name: 'Continue with Google' })).toHaveAttribute('href', redirect('google'))
    expect(screen.getByRole('link', { name: 'Continue with Facebook' })).toHaveAttribute('href', redirect('facebook'))
  })

  it('uses the Vietnamese labels', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer({ ...guest, ...settings(['google', 'facebook']) })
    renderApp('/login')
    expect(await screen.findByRole('link', { name: 'Tiếp tục với Google' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tiếp tục với Facebook' })).toBeInTheDocument()
    expect(screen.getByText('hoặc')).toBeInTheDocument()
  })
})

describe('social_error in the auth dialog (old /login and /register URLs open it over the home page)', () => {
  it('shows the no_email message on /login and removes the parameter from the URL', async () => {
    mockServer({ ...guest })
    const { router } = renderApp('/login?social_error=no_email&next=%2Fpackages')
    expect(
      await screen.findByText('Your Facebook account has no email. Sign up with email or Google instead.'),
    ).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login&next=%2Fpackages'))
    expect(router.state.location.pathname).toBe('/')
    // The message stays after the URL is cleaned.
    expect(screen.getByText('Your Facebook account has no email. Sign up with email or Google instead.')).toBeInTheDocument()
  })

  it.each([
    ['link_required', 'An account with this email already exists. Sign in with your password, then connect Google or Facebook from your profile.'],
    [
      'unverified_email',
      "Google hasn't verified this email, so no account was created. Sign up with email, or verify the email with Google and try again.",
    ],
    ['link_admin', "Admin accounts can't use Google or Facebook. Sign in with your email and password."],
    ['suspended', "This account can't be used right now. Contact support."],
    ['rate_limited', 'Too many attempts. Please try again in a minute.'],
    ['cancelled', 'The request was cancelled at the provider. You can try again.'],
    ['failed', "We couldn't complete the request with that provider. Please try again."],
    ['unavailable', 'This provider is not available right now. Use another way or try again later.'],
    ['something-else', "We couldn't complete the request with that provider. Please try again."],
  ])('maps %s to its message', async (code, text) => {
    mockServer({ ...guest })
    const { router } = renderApp(`/login?social_error=${code}`)
    expect(await screen.findByText(text)).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login'))
  })

  it('shows the message in Vietnamese on /register', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer({ ...guest })
    const { router } = renderApp('/register?social_error=no_email')
    expect(
      await screen.findByText('Tài khoản Facebook của bạn không có email. Hãy đăng ký bằng email hoặc Google.'),
    ).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.search).toBe('?auth=register'))
  })

  it('can be dismissed', async () => {
    mockServer({ ...guest })
    const { router } = renderApp('/login?social_error=failed')
    const text = "We couldn't complete the request with that provider. Please try again."
    await screen.findByText(text)
    // While the parameter is still in the URL a re-render puts the alert back.
    await waitFor(() => expect(router.state.location.search).not.toContain('social_error'))
    await userEvent.setup().click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(text)).toBeNull()
  })
})

describe('social_error focus and next (desktop)', () => {
  beforeEach(() => setViewport(1280))

  it('focuses the alert in the sign-in dialog instead of the email field, keeps a safe next and follows it after sign-in', async () => {
    let signedInNow = false
    mockServer({
      'GET /api/v1/me': () => (signedInNow ? { body: { data: makeUser() } } : guest['GET /api/v1/me']),
      ...settings(['google']),
      'POST /api/v1/auth/login': () => {
        signedInNow = true
        return { body: { data: makeUser() } }
      },
      'GET /api/v1/packages': { body: { data: [], links: {}, meta: { current_page: 1, last_page: 1, per_page: 15, total: 0 } } },
    })
    // The API redirects to /login?social_error=…, which opens this URL. The test starts here because
    // jsdom does not make the page under a modal inert (the route-change focus on <main> would win).
    const { router } = renderApp('/?auth=login&social_error=link_required&next=%2Fpackages')
    const dialog = await screen.findByRole('dialog', { name: 'Sign In' })
    const text = await within(dialog).findByText(/An account with this email already exists/)
    await waitFor(() => expect(text.closest('.auth-alert')).toHaveFocus())
    expect(within(dialog).getByLabelText('Email')).not.toHaveFocus()
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login&next=%2Fpackages'))
    expect(within(dialog).getByRole('link', { name: 'Continue with Google' })).toHaveAttribute('href', redirect('google', '/packages'))

    const user = userEvent.setup()
    await user.type(within(dialog).getByLabelText('Email'), 'ann@example.test')
    await user.type(within(dialog).getByLabelText('Password'), 'Secret-pass-1')
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/packages'))
  })

  it('re-validates next: an unsafe one is dropped from the provider links and ignored after sign-in', async () => {
    let signedInNow = false
    mockServer({
      'GET /api/v1/me': () => (signedInNow ? { body: { data: makeUser() } } : guest['GET /api/v1/me']),
      ...settings(['google']),
      'POST /api/v1/auth/login': () => {
        signedInNow = true
        return { body: { data: makeUser() } }
      },
      'GET /api/v1/account/overview': { status: 500, body: { message: 'x', code: 'server_error' } },
    })
    const { router } = renderApp('/login?social_error=failed&next=%2F%2Fevil.example')
    const dialog = await screen.findByRole('dialog', { name: 'Sign In' })
    await within(dialog).findByText("We couldn't complete the request with that provider. Please try again.")
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login&next=%2F%2Fevil.example'))
    expect(await within(dialog).findByRole('link', { name: 'Continue with Google' })).toHaveAttribute('href', redirect('google'))

    const user = userEvent.setup()
    await user.type(within(dialog).getByLabelText('Email'), 'ann@example.test')
    await user.type(within(dialog).getByLabelText('Password'), 'Secret-pass-1')
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
  })

  it('without a provider error, focus starts on the dialog heading (design: focus moves to the step heading)', async () => {
    mockServer({ ...guest })
    renderApp('/?auth=login')
    const dialog = await screen.findByRole('dialog', { name: 'Sign In' })
    const heading = await within(dialog).findByRole('heading', { level: 2, name: 'Sign In' })
    await waitFor(() => expect(heading).toHaveFocus())
  })

  it('focuses the alert in the sign-up dialog', async () => {
    mockServer({ ...guest })
    renderApp('/?auth=register&social_error=unverified_email')
    const text = await screen.findByText(/Google hasn't verified this email/)
    await waitFor(() => expect(text.closest('.auth-alert')).toHaveFocus())
  })
})

describe('After the provider round trip', () => {
  it('the session bootstrap picks up the signed-in user on the landing page', async () => {
    mockServer({ ...signedIn, 'GET /api/v1/me/sessions': { body: { data: [] } } })
    const { router } = renderApp('/dashboard/profile')
    expect(await screen.findByRole('heading', { level: 1, name: 'Your profile' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard/profile')
  })

  it('a signed-in visitor sent to /login moves on to the default landing', async () => {
    mockServer({ ...signedIn, 'GET /api/v1/account/overview': { body: { data: null } } })
    const { router } = renderApp('/login')
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
  })
})

describe('Connected accounts card', () => {
  /** The card sits in the profile's Account list, behind the row's Manage button. */
  async function openCard(label = 'Connected accounts', manage = 'Manage') {
    const row = (await screen.findByText(label, { selector: '.profile-row__label' })).closest('li') as HTMLElement
    await userEvent.setup().click(within(row).getByRole('button', { name: manage }))
    return row
  }
  const linked = [{ provider: 'google', email: 'ann@gmail.example', linked_at: '2026-11-30T10:00:00+00:00' }]
  const base = (accounts: ServerReply) => ({
    ...signedIn,
    ...settings(['google', 'facebook']),
    'GET /api/v1/me/sessions': { body: { data: [] } },
    'GET /api/v1/me/social-accounts': accounts,
  })

  it('is hidden when no provider is configured and none is linked', async () => {
    const server = mockServer({
      ...signedIn,
      'GET /api/v1/me/sessions': { body: { data: [] } },
      'GET /api/v1/me/social-accounts': { body: { data: [] } },
    })
    renderApp('/dashboard/profile')
    await screen.findByRole('heading', { level: 2, name: 'Account' })
    await waitFor(() => expect(server.count('GET', '/api/v1/me/social-accounts')).toBe(1))
    await waitFor(() => expect(screen.queryByText('Connected accounts')).toBeNull())
  })

  it('is hidden for admins and does not load their links', async () => {
    const server = mockServer({
      ...base({ body: { data: [] } }),
      'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } },
    })
    renderApp('/dashboard/profile')
    await screen.findByRole('heading', { level: 2, name: 'Account' })
    expect(screen.queryByText('Connected accounts')).toBeNull()
    expect(server.count('GET', '/api/v1/me/social-accounts')).toBe(0)
  })

  it('shows a linked provider that is no longer configured, with Disconnect but no Connect', async () => {
    mockServer({ ...base({ body: { data: linked } }), ...settings(['facebook']) })
    renderApp('/dashboard/profile')
    await openCard()
    const card = (await screen.findByRole('heading', { level: 3, name: 'Connected accounts' })).closest('section') as HTMLElement
    const items = await within(card).findAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('ann@gmail.example')
    expect(within(items[0]).getByRole('button', { name: 'Disconnect Google' })).toBeInTheDocument()
    expect(within(card).queryByRole('link', { name: 'Connect Google' })).toBeNull()
    expect(within(items[1]).getByRole('link', { name: 'Connect Facebook' })).toBeInTheDocument()
  })

  it('shows linked providers even when none is configured', async () => {
    mockServer({ ...base({ body: { data: linked } }), ...settings([]) })
    renderApp('/dashboard/profile')
    await openCard()
    const card = (await screen.findByRole('heading', { level: 3, name: 'Connected accounts' })).closest('section') as HTMLElement
    expect(await within(card).findByRole('button', { name: 'Disconnect Google' })).toBeInTheDocument()
    expect(within(card).getAllByRole('listitem')).toHaveLength(1)
    expect(within(card).queryByRole('link')).toBeNull()
  })

  it('lists linked and unlinked providers with a connect link back to the profile', async () => {
    mockServer(base({ body: { data: linked } }))
    renderApp('/dashboard/profile')
    await openCard()
    const card = (await screen.findByRole('heading', { level: 3, name: 'Connected accounts' })).closest('section') as HTMLElement
    const items = await within(card).findAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Google')
    expect(items[0]).toHaveTextContent('ann@gmail.example')
    expect(within(items[0]).getByRole('button', { name: 'Disconnect Google' })).toBeInTheDocument()
    expect(items[1]).toHaveTextContent('Facebook')
    expect(items[1]).toHaveTextContent('Not connected')
    expect(within(items[1]).getByRole('link', { name: 'Connect Facebook' })).toHaveAttribute(
      'href',
      redirect('facebook', '/dashboard/profile'),
    )
    expect(within(card).getByText(/Forgot password/)).toBeInTheDocument()
  })

  it('only lists configured providers', async () => {
    mockServer({ ...base({ body: { data: [] } }), ...settings(['google']) })
    renderApp('/dashboard/profile')
    await openCard()
    const card = (await screen.findByRole('heading', { level: 3, name: 'Connected accounts' })).closest('section') as HTMLElement
    expect(await within(card).findByRole('link', { name: 'Connect Google' })).toBeInTheDocument()
    expect(within(card).queryByText('Facebook')).toBeNull()
  })

  it('disconnects with the CSRF header, shows a toast and refetches', async () => {
    let accounts = linked
    const full = mockServer({
      ...base(() => ({ body: { data: accounts } })),
      'DELETE /api/v1/me/social-accounts/google': () => {
        accounts = []
        return { status: 204 }
      },
    })
    renderApp('/dashboard/profile')
    const row = await openCard()
    // The row summary names the linked providers.
    expect(within(row).getByText('Google', { selector: '.profile-row__meta' })).toBeInTheDocument()
    const button = await screen.findByRole('button', { name: 'Disconnect Google' })
    await userEvent.setup().click(button)
    expect(await screen.findByText('Google disconnected.')).toBeInTheDocument()
    // Focus returns to the row's visible Manage pill (the card heading is visually hidden).
    await waitFor(() => expect(within(row).getByRole('button', { name: 'Manage' })).toHaveFocus())
    expect(await screen.findByRole('link', { name: 'Connect Google' })).toBeInTheDocument()
    const call = full.calls.find((c) => c.method === 'DELETE')
    expect(call?.path).toBe('/api/v1/me/social-accounts/google')
    expect(call?.headers['X-XSRF-TOKEN']).toBe('test-token')
    expect(full.count('GET', '/api/v1/me/social-accounts')).toBeGreaterThanOrEqual(2)
  })

  it('reports a failed disconnect', async () => {
    mockServer({
      ...base({ body: { data: linked } }),
      'DELETE /api/v1/me/social-accounts/google': { status: 404, body: { message: 'Not found', code: 'not_found' } },
    })
    renderApp('/dashboard/profile')
    await openCard()
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Disconnect Google' }))
    expect(await screen.findByText('Could not disconnect Google. Please try again.')).toBeInTheDocument()
  })

  it('shows a connect error from the URL and removes it', async () => {
    mockServer(base({ body: { data: [] } }))
    const { router } = renderApp('/dashboard/profile?social_error=already_linked')
    expect(
      await screen.findByText(
        'That provider account is already connected to another user, or you already connected a different one.',
      ),
    ).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.search).toBe(''))
    expect(router.state.location.pathname).toBe('/dashboard/profile')
  })

  it('shows the already_linked and verify_email connect errors in Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer(base({ body: { data: [] } }))
    const { unmount } = renderApp('/dashboard/profile?social_error=already_linked')
    expect(
      await screen.findByText(
        'Tài khoản nhà cung cấp này đã được liên kết với người dùng khác, hoặc bạn đã liên kết một tài khoản khác.',
      ),
    ).toBeInTheDocument()
    unmount()

    mockServer(base({ body: { data: [] } }))
    renderApp('/dashboard/profile?social_error=verify_email')
    expect(
      await screen.findByText('Hãy xác minh địa chỉ email của bạn trước, sau đó liên kết Google hoặc Facebook.'),
    ).toBeInTheDocument()
  })

  it('renders in Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer(base({ body: { data: [] } }))
    renderApp('/dashboard/profile')
    await openCard('Tài khoản liên kết', 'Quản lý')
    expect(await screen.findByRole('heading', { level: 3, name: 'Tài khoản liên kết' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Liên kết Google' })).toBeInTheDocument()
    expect(screen.getAllByText('Chưa liên kết')).toHaveLength(2)
  })
})
