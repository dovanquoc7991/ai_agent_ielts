import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie } from '../test/authHelpers'
import { listOf, polyfillDialog, resetViewport, setViewport, type MockReply } from '../test/helpers'
import { makePlan, planReply } from '../test/planHelpers'
import { makeExam, makeExamDetail } from '../features/exam-player/examFixtures'
import { mockApi, renderApp } from '../test/renderApp'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resetViewport()
})

const full = {
  data: {
    site_name: 'Test Site',
    site_tagline: 'A tagline',
    contact_email: 'hello@example.test',
    phone: '+1 555 0100',
    address: '1 Test Street',
    social_facebook: 'https://facebook.test/x',
    social_instagram: 'javascript:alert(1)',
    social_youtube: '',
    social_x: null,
  },
}

describe('Footer', () => {
  it('first column: logo linking home, tagline, email (mailto), address, three social icons (not links), no phone', async () => {
    mockApi({ '/api/v1/settings/public': { body: full } })
    renderApp('/about')
    const footer = await screen.findByRole('contentinfo')
    const email = await within(footer).findByRole('link', { name: 'hello@example.test' })
    expect(email).toHaveAttribute('href', 'mailto:hello@example.test')
    expect(email.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    const brand = footer.querySelector('.ftr__brand')!
    const logo = within(brand as HTMLElement).getByRole('img', { name: 'Test Site' })
    expect(logo).toHaveAttribute('src', '/brand/ttr-logo-full.png')
    expect(logo.closest('a')).toHaveAttribute('href', '/')
    expect(within(footer).getByText('A tagline')).toBeInTheDocument()
    expect(within(footer).getByText('1 Test Street')).toBeInTheDocument()
    // the site phone is never shown
    expect(footer).not.toHaveTextContent('+1 555 0100')
    expect(footer.querySelector('a[href^="tel:"]')).toBeNull()
    // Facebook, TikTok, YouTube: named images, not links and not focusable (settings URLs are not used yet)
    const socials = within(footer).getByRole('list', { name: 'Social media' })
    expect(socials.closest('.ftr__brand')).toBe(brand)
    for (const name of ['Facebook', 'TikTok', 'YouTube']) {
      const icon = within(socials).getByRole('img', { name })
      expect(icon.closest('a, button')).toBeNull()
      expect(icon).not.toHaveAttribute('tabindex')
    }
    expect(within(socials).queryAllByRole('link')).toHaveLength(0)
    expect(within(footer).queryByRole('link', { name: /Facebook|Instagram|YouTube|TikTok/ })).toBeNull()
    expect(within(footer).getByText(/All rights reserved/)).toHaveTextContent('Test Site')
    for (const name of ['Terms', 'Privacy']) {
      expect(within(footer).queryByRole('link', { name })).toBeNull()
    }
    const company = within(footer).getByRole('navigation', { name: 'Company' })
    expect(within(company).queryByRole('link', { name: 'Payment methods' })).toBeNull()
    expect(within(company).queryByRole('link', { name: 'Refund policy' })).toBeNull()
    const legal = within(footer).getByRole('navigation', { name: 'Legal' })
    expect(within(legal).getByRole('link', { name: 'Payment methods' })).toHaveAttribute('href', '/payment-methods')
    expect(within(legal).getByRole('link', { name: 'Refund policy' })).toHaveAttribute('href', '/refund-policy')
  })

  it.each([
    ['IELTS Speaking', '/dashboard/library'],
    ['IELTS Listening', '/dashboard/library'],
    ['Vocabulary', '/dashboard/practice/vocabulary'],
  ])('a guest clicking Product link %s gets the sign-in dialog for %s', async (label, destination) => {
    mockApi({
      '/api/v1/settings/public': { body: full },
      '/api/v1/me': { status: 401, body: { message: 'Unauthenticated.', code: 'unauthenticated' } },
    })
    const user = userEvent.setup()
    const { router } = renderApp('/about')
    const footer = await screen.findByRole('contentinfo')
    const link = await within(footer).findByRole('link', { name: label })
    expect(link).toHaveAttribute('href', destination)

    await user.click(link)
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(router.state.location.search).toBe(`?auth=login&next=${encodeURIComponent(destination)}`)
    expect(await screen.findByRole('dialog', { name: 'Sign In' })).toBeInTheDocument()
  })

  it('hides empty contact fields and tagline; the social icons stay', async () => {
    mockApi({
      '/api/v1/settings/public': {
        body: { data: { site_name: 'Bare', site_tagline: '', contact_email: '', phone: null, address: '  ', social_facebook: '' } },
      },
    })
    renderApp('/about')
    const footer = await screen.findByRole('contentinfo')
    await waitFor(() => expect(within(footer).getByText(/Bare\. All rights/)).toBeInTheDocument())
    expect(within(footer).queryByRole('list', { name: 'Contact details' })).toBeNull()
    expect(footer.querySelector('a[href^="mailto:"]')).toBeNull()
    expect(footer.querySelector('.ftr__blurb')).toBeNull()
    expect(within(within(footer).getByRole('list', { name: 'Social media' })).getAllByRole('img')).toHaveLength(3)
  })

  it('falls back to the brand name when settings fail to load', async () => {
    mockApi({ '/api/v1/settings/public': { status: 500, body: { message: 'x', code: 'server_error' } } })
    renderApp('/about')
    const footer = await screen.findByRole('contentinfo')
    expect(within(footer).getByText(/The Test Room Platform\. All rights reserved/)).toBeInTheDocument()
    expect(within(footer).queryByRole('alert')).toBeNull()
  })
})

describe('Header mobile menu', () => {
  const setup = async () => {
    mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } })
    renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    return screen.getByRole('button', { name: 'Open menu' })
  }

  it('opens, focuses first link, exposes aria state', async () => {
    const burger = await setup()
    expect(burger).toHaveAttribute('aria-expanded', 'false')
    expect(burger).toHaveAttribute('aria-controls', 'mobile-menu')
    await userEvent.click(burger)
    const menu = screen.getByRole('dialog', { name: 'Menu' })
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true')
    expect(within(menu).getByRole('link', { name: 'Home' })).toHaveFocus()
    expect(screen.getByRole('main')).toHaveAttribute('inert')
    expect(within(menu).getByRole('link', { name: 'Sign In' })).toBeInTheDocument()
    expect(within(menu).getByRole('link', { name: 'Sign Up' })).toBeInTheDocument()
  })

  it('closes on Escape and returns focus to the hamburger', async () => {
    const burger = await setup()
    await userEvent.click(burger)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveFocus()
    expect(screen.getByRole('main')).not.toHaveAttribute('inert')
  })

  it('traps Tab focus within hamburger and menu', async () => {
    const burger = await setup()
    await userEvent.click(burger)
    const menu = screen.getByRole('dialog')
    const links = within(menu).getAllByRole('link')
    links[links.length - 1].focus()
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveFocus()
    await userEvent.tab({ shift: true })
    expect(links[links.length - 1]).toHaveFocus()
  })

  it('closes when a link is followed (route change)', async () => {
    const burger = await setup()
    await userEvent.click(burger)
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Pricing' }))
    await screen.findByRole('heading', { level: 1, name: /pricing|plan|package/i })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('Header measurements', () => {
  const hdr = () => document.querySelector<HTMLElement>('header.hdr')!
  const rect = (top: number, bottom: number) => ({ top, bottom }) as DOMRect
  const setScrollY = (y: number) => Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
  afterEach(() => {
    setScrollY(0)
    vi.restoreAllMocks()
  })

  const setup = async () => {
    mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } })
    renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
  }

  it('is shaded only once the header is stuck, not while the info bar is still visible', async () => {
    await setup()
    const spy = vi.spyOn(hdr(), 'getBoundingClientRect').mockReturnValue(rect(40, 104))
    setScrollY(20)
    window.dispatchEvent(new Event('scroll'))
    expect(hdr()).not.toHaveClass('is-scrolled')
    spy.mockReturnValue(rect(0, 64))
    setScrollY(120)
    window.dispatchEvent(new Event('scroll'))
    await waitFor(() => expect(hdr()).toHaveClass('is-scrolled'))
    setScrollY(0)
    spy.mockReturnValue(rect(0, 64))
    window.dispatchEvent(new Event('scroll'))
    await waitFor(() => expect(hdr()).not.toHaveClass('is-scrolled'))
  })

  it('re-measures the mobile menu offset on resize and orientation change while open', async () => {
    await setup()
    const spy = vi.spyOn(hdr(), 'getBoundingClientRect').mockReturnValue(rect(40, 104))
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    const menu = document.getElementById('mobile-menu')!
    expect(menu.style.getPropertyValue('--mmenu-top')).toBe('104px')
    spy.mockReturnValue(rect(0, 64))
    window.dispatchEvent(new Event('resize'))
    await waitFor(() => expect(menu.style.getPropertyValue('--mmenu-top')).toBe('64px'))
    spy.mockReturnValue(rect(10, 80))
    window.dispatchEvent(new Event('orientationchange'))
    await waitFor(() => expect(menu.style.getPropertyValue('--mmenu-top')).toBe('80px'))
    // Closed: listeners are removed, so a resize no longer re-measures.
    await userEvent.keyboard('{Escape}')
    spy.mockReturnValue(rect(0, 50))
    window.dispatchEvent(new Event('resize'))
    expect(menu.style.getPropertyValue('--mmenu-top')).toBe('80px')
  })
})

describe('Brand logo (F1)', () => {
  const brandImg = () => document.querySelector('header.hdr img.brand__logo')

  it('renders the absolute logo_url as the header logo', async () => {
    mockApi({
      '/api/v1/settings/public': {
        body: { data: { site_name: 'Logo Site', logo_path: 'logos/abc.png', logo_url: 'https://cdn.example.com/storage/logos/abc.png' } },
      },
    })
    renderApp('/about')
    await waitFor(() => expect(brandImg()).toHaveAttribute('src', 'https://cdn.example.com/storage/logos/abc.png'))
    expect(brandImg()).toHaveAttribute('alt', 'Logo Site')
  })

  it('a relative logo_path alone falls back to the bundled default logo', async () => {
    mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Path Only', logo_path: 'logos/abc.png' } } } })
    renderApp('/about')
    await waitFor(() => expect(brandImg()).toHaveAttribute('alt', 'Path Only'))
    // The header band is dark in both themes: the bundled dark version.
    expect(brandImg()).toHaveAttribute('src', '/brand/ttr-logo-full-dark.png')
  })

  it('the bundled logo follows the theme: the dark version in dark mode (footer) and always on the dark header', async () => {
    window.localStorage.setItem('theme', 'dark')
    try {
      mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Dark Site' } } } })
      renderApp('/about')
      await waitFor(() => expect(brandImg()).toHaveAttribute('alt', 'Dark Site'))
      // The public header is a dark band in both themes, so it always carries the dark version.
      expect(brandImg()).toHaveAttribute('src', '/brand/ttr-logo-full-dark.png')
      const footerLogo = document.querySelector('footer img.brand__logo')
      expect(footerLogo).toHaveAttribute('src', '/brand/ttr-logo-full-dark.png')
    } finally {
      window.localStorage.removeItem('theme')
    }
  })
})

describe('Header mobile menu: current-page link (F18)', () => {
  it('closes when the link of the current page is clicked (no route change)', async () => {
    mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } })
    const { router } = renderApp('/packages')
    await screen.findByRole('heading', { level: 1 })
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('link', { name: 'Pricing' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull())
    expect(router.state.location.pathname).toBe('/packages')
    expect(screen.getByRole('main')).not.toHaveAttribute('inert')
  })
})

describe('Header tabs and actions', () => {
  const header = () => document.querySelector<HTMLElement>('header.hdr')!
  const mainNavEl = () => within(header()).getByRole('navigation', { name: /^(Main|Điều hướng chính)/ })

  afterEach(() => {
    window.localStorage.clear()
  })

  it('Home is an icon-only link named "Home" with aria-current on "/"', async () => {
    mockApi({
      '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } },
      '/api/v1/packages': { body: { data: [], links: {}, meta: { current_page: 1, per_page: 12, total: 0, last_page: 1 } } },
      '/api/v1/faqs': { body: { data: [] } },
    })
    renderApp('/')
    await screen.findByRole('link', { name: 'Sign In' })
    const home = within(mainNavEl()).getByRole('link', { name: 'Home' })
    expect(home).toHaveAttribute('href', '/#top')
    expect(home).toHaveAttribute('aria-current', 'location')
    expect(home).toHaveClass('hdr__link--icon')
    // The label is visually hidden; the icon is decorative.
    expect(within(home).getByText('Home')).toHaveClass('visually-hidden')
    expect(home.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('Home is not current on another page; that page tab is', async () => {
    mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } })
    renderApp('/contact')
    await screen.findByRole('heading', { level: 1, name: 'Contact us' })
    expect(within(mainNavEl()).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current')
    // A guest's Contact tab points at the home panel, so no tab is current on the contact page.
    expect(within(mainNavEl()).getByRole('link', { name: 'Contact' })).not.toHaveAttribute('aria-current')
  })

  it('the Home icon link is named "Trang chủ" in Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } })
    renderApp('/about')
    await screen.findByRole('link', { name: 'Đăng nhập' })
    const home = within(mainNavEl()).getByRole('link', { name: 'Trang chủ' })
    expect(home).toHaveAttribute('href', '/#top')
    expect(home).toHaveClass('hdr__link--icon')
  })

  it('the header holds logo | nav tabs | language, theme, Sign In, Sign Up, burger (no cart); the info bar has no actions', async () => {
    mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } })
    renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    await within(header()).findByRole('link', { name: 'Sign In' })
    const nav = mainNavEl()
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Home', 'Library', 'Practice', 'Commitments', 'Contact', 'Pricing'])
    const logo = within(header()).getByRole('link', { name: 'Test Site' })
    const right = header().querySelector<HTMLElement>('.hdr__right')!
    expect(logo.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(nav.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const lang = within(right).getByRole('button', { name: /Language/ })
    const theme = within(right).getByRole('button', { name: /^Theme:/ })
    const login = within(right).getByRole('link', { name: 'Sign In' })
    const register = within(right).getByRole('link', { name: 'Sign Up' })
    const burger = within(right).getByRole('button', { name: 'Open menu' })
    const order = [lang, theme, login, register, burger]
    order.slice(1).forEach((el, i) => expect(order[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy())
    expect(login).toHaveAttribute('href', '/about?auth=login')
    expect(register).toHaveAttribute('href', '/about?auth=register')
    expect(login).toHaveClass('btn--sm')
    expect(register).toHaveClass('btn--sm')
    // Below 1024px CSS hides Sign In / Sign Up (they are in the mobile menu).
    expect(login.closest('.hdr__auth')).not.toBeNull()
    const infobar = document.querySelector<HTMLElement>('.infobar')!
    expect(within(infobar).queryByRole('button')).toBeNull()
    expect(within(infobar).queryByRole('link', { name: 'Sign In' })).toBeNull()
    // There is no cart: purchases go straight to checkout with Buy now.
    expect(within(header()).queryByRole('button', { name: /^Cart/ })).toBeNull()
    expect(within(header()).queryByRole('link', { name: /^Cart/ })).toBeNull()
  })

  it('signed in: the account menu replaces Sign In / Sign Up in the header', async () => {
    mockApi({
      '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } },
      '/api/v1/auth/session': { body: { data: makeUser() } },
    })
    renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    const right = header().querySelector<HTMLElement>('.hdr__right')!
    expect(await within(right).findByRole('button', { name: 'Ann, account menu' })).toBeInTheDocument()
    expect(within(right).queryByRole('link', { name: 'Sign In' })).toBeNull()
    expect(within(right).queryByRole('link', { name: 'Sign Up' })).toBeNull()
    expect(within(document.querySelector<HTMLElement>('.infobar')!).queryByRole('button', { name: 'Ann, account menu' })).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// Signed-in shell (DashboardLayout): sidebar | main | right rail
// ---------------------------------------------------------------------------

const wait = { timeout: 5000 }
const SESSION = 'GET /api/v1/auth/session'
const OVERVIEW = 'GET /api/v1/account/overview'
const overviewWith = (activePackage: Record<string, unknown> | null) => ({
  body: {
    data: {
      active_packages_count: activePackage ? 1 : 0,
      active_package: activePackage,
      tests_remaining: { limited: 0, has_unlimited: false },
      nearest_expiry: null,
      total_orders: 0,
      recent_transactions: [],
    },
  },
})
const activePack = {
  id: 7,
  package_name: 'Gold Plan',
  package_slug: 'gold-plan',
  kind: 'TEST_QUANTITY',
  source: 'ORDER',
  state: 'ACTIVE',
  tests_total: 10,
  tests_used: 2,
  tests_remaining: 8,
  unlimited_tests: false,
  starts_at: '2026-11-01T10:00:00+00:00',
  expires_at: null,
}
const adminOverview = {
  body: {
    data: {
      range: '30d',
      from: null,
      to: '2026-11-28T00:00:00Z',
      users: { total: 1, new_in_range: 0 },
      packages: { active: 0, total: 0 },
      orders: { total: 0, by_status: {} },
      revenue: { gross: { amount: 0, currency: 'USD' }, refunded: { amount: 0, currency: 'USD' }, net: { amount: 0, currency: 'USD' } },
      pending_payments: { count: 0, amount: { amount: 0, currency: 'USD' } },
      recent_transactions: [],
    },
  },
}

function customerShell(
  over: Record<string, unknown> = {},
  overview: MockReply = overviewWith(null),
  plan: MockReply = planReply(makePlan('FREE')),
  extra: Parameters<typeof mockServer>[0] = {},
) {
  setXsrfCookie()
  polyfillDialog()
  return mockServer({
    [SESSION]: { body: { data: makeUser(over) } },
    [OVERVIEW]: overview,
    'GET /api/v1/me/plan': plan,
    'POST /api/v1/auth/logout': { status: 204 },
    ...extra,
  })
}

function adminShell() {
  setXsrfCookie()
  polyfillDialog()
  return mockServer({
    [SESSION]: { body: { data: makeUser({ role: 'ADMIN' }) } },
    'GET /api/v1/admin/overview': adminOverview,
    [OVERVIEW]: overviewWith(null),
  })
}

const welcome = () => screen.findByRole('heading', { level: 1, name: 'Hi Ann' })
const sidebar = () => document.querySelector<HTMLElement>('.dash__sidebar')!
const sideNav = () => screen.getByRole('navigation', { name: 'Dashboard navigation' })
const userPanel = () => sidebar().querySelector<HTMLElement>('.sidebar-user')!
const openAccountActions = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(within(userPanel()).getByRole('button', { name: 'Account actions' }))
  return screen.findByRole('menu')
}

describe('Dashboard shell: structure', () => {
  it('has no top header: sidebar (logo, nav, user panel), main and the right rail at >=1280', async () => {
    setViewport(1280)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    expect(document.querySelector('header')).toBeNull()
    expect(screen.queryByRole('banner')).toBeNull()
    const shell = document.querySelector<HTMLElement>('.dash')!
    // The notification popups live region is a fixed overlay (no grid cell), always mounted so new popups are announced.
    expect([...shell.children].map((c) => c.className.split(' ')[0])).toEqual(['dash__sidebar', 'dash__body', 'dash__rail'])
    // logo first in the sidebar, then the nav, then the user panel
    const parts = [sidebar().querySelector('a.brand')!, sideNav(), userPanel()]
    parts.slice(1).forEach((el, i) => expect(parts[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy())
    // the sidebar is not a dialog and there is no drawer button or compact bar at this width
    expect(sidebar()).not.toHaveAttribute('role')
    expect(screen.queryByRole('button', { name: 'Open navigation' })).toBeNull()
    expect(document.querySelector('.dash__bar')).toBeNull()
    expect(screen.getByRole('complementary')).toHaveClass('dash__rail')
  })

  it('the mini footer sits in the right rail at >=1280 with its links and copyright', async () => {
    setViewport(1280)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    const rail = screen.getByRole('complementary')
    const footers = screen.getAllByRole('contentinfo')
    expect(footers).toHaveLength(1)
    expect(rail).toContainElement(footers[0])
    const expected: Array<[string, string]> = [
      ['About', '/about'],
      ['Contact', '/contact'],
      ['Payment methods', '/payment-methods'],
      ['Refund policy', '/refund-policy'],
    ]
    for (const [name, href] of expected) expect(within(footers[0]).getByRole('link', { name })).toHaveAttribute('href', href)
    for (const name of ['Terms', 'Privacy']) {
      expect(within(footers[0]).queryByRole('link', { name })).toBeNull()
    }
    await waitFor(() =>
      expect(within(footers[0]).getByText(/All rights reserved/)).toHaveTextContent(`© ${new Date().getFullYear()} Test Site`),
    )
  })

  it.each([
    [1100, false],
    [820, true],
    [744, true],
  ])('at %ipx keeps the three desktop columns with a slim rail and no compact bar', async (width, slimSidebar) => {
    setViewport(width)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    const shell = document.querySelector<HTMLElement>('.dash')!
    expect([...shell.children].map((c) => c.className.split(' ')[0])).toEqual(['dash__sidebar', 'dash__body', 'dash__rail'])
    expect(shell).toHaveClass('is-rail-collapsed')
    expect(shell.classList.contains('is-sidebar-collapsed')).toBe(slimSidebar)
    expect(document.querySelector('.dash__bar')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Open navigation' })).toBeNull()
    expect(within(sidebar()).queryByRole('button', { name: 'Close navigation' })).toBeNull()
    // There is no room to expand what is forced slim, so those toggles are not offered.
    expect(screen.queryByRole('button', { name: /side panel/i })).toBeNull()
    expect(within(sidebar()).queryByRole('button', { name: /sidebar/i }) === null).toBe(slimSidebar)
    const top = document.querySelector<HTMLElement>('.dash__rail-top')!
    expect(await within(top).findByRole('group', { name: '5 of 5 hearts remaining' }, wait)).toBeInTheDocument()
    expect(within(top).getByRole('button', { name: 'Notifications' })).toBeInTheDocument()
    // The footer links move under the page; language and theme stay in the rail, once.
    const footer = screen.getByRole('contentinfo')
    expect(document.querySelector('.dash__body')).toContainElement(footer)
    expect(within(footer).getByRole('link', { name: 'About' })).toBeInTheDocument()
    expect(within(screen.getByRole('complementary')).getByRole('button', { name: /^Theme:/ })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Theme:/ })).toHaveLength(1)
  })

  it('keeps the drawer and compact bar on a landscape phone', async () => {
    setViewport(844, false, 390)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(screen.getByRole('button', { name: 'Open navigation' })).toBeInTheDocument()
  })
})

describe('Dashboard shell: compact bar counters', () => {
  it.each([390, 600])('shows the learner streak and hearts next to the bell at %ipx', async (width) => {
    setViewport(width)
    customerShell({}, overviewWith(null), planReply(makePlan('FREE')), {
      'GET /api/v1/progress/summary': {
        body: {
          data: {
            range: 'week', from: null, to: '2026-12-08', timezone: 'UTC', tests_taken: { count: 0, previous: null }, latest_band: null, skills: [], history: [],
            study: { total_seconds: 0, streak: { current: 4, longest: 6 }, by_day: [] },
          },
        },
      },
    })
    renderApp('/dashboard')
    await welcome()
    const bar = document.querySelector<HTMLElement>('.dash__bar')!
    expect(await within(bar).findByRole('button', { name: /streak/i }, wait)).toBeInTheDocument()
    expect(await within(bar).findByRole('button', { name: '5 of 5 hearts remaining' }, wait)).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: 'Notifications' })).toBeInTheDocument()
  })

  it.each([
    ['upright', 390, 844, '/brand/ttr-logo-mark.png'],
    ['in landscape', 844, 390, '/brand/ttr-logo-full.png'],
  ])('shows the right logo on a phone held %s', async (_, width, height, src) => {
    setViewport(width, false, height)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    expect(document.querySelector('.dash__bar .brand__logo')).toHaveAttribute('src', src)
  })

  it('opens streak and hearts as modal bottom sheets on a phone', async () => {
    setViewport(390, false, 844)
    customerShell({}, overviewWith(null), planReply(makePlan('FREE')), {
      'GET /api/v1/progress/summary': {
        body: {
          data: {
            range: 'week', from: null, to: '2026-12-08', timezone: 'UTC', tests_taken: { count: 0, previous: null }, latest_band: null, skills: [], history: [],
            study: { total_seconds: 0, streak: { current: 4, longest: 6 }, by_day: [] },
          },
        },
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    const bar = document.querySelector<HTMLElement>('.dash__bar')!
    const hearts = await within(bar).findByRole('button', { name: '5 of 5 hearts remaining' }, wait)
    const dialog = () => screen.queryByRole('dialog')
    // Neither hover nor focus opens a sheet.
    await user.hover(hearts)
    hearts.focus()
    expect(dialog()).not.toBeInTheDocument()
    // Keyboard activation; a click on the sheet's content keeps it open.
    await user.keyboard('{Enter}')
    expect(dialog()).toHaveAccessibleName('Hearts')
    await user.click(within(dialog()!).getByText('You have 5 heart(s)'))
    expect(dialog()).toBeInTheDocument()
    await user.click(within(dialog()!).getByRole('button', { name: 'Close' }))
    expect(dialog()).not.toBeInTheDocument()
    expect(hearts).toHaveFocus()
    await user.click(hearts)
    await user.keyboard('{Escape}')
    expect(dialog()).not.toBeInTheDocument()

    const streak = await within(bar).findByRole('button', { name: /streak/i }, wait)
    await user.click(streak)
    expect(dialog()).toBeInTheDocument()
    await user.click(dialog()!)
    expect(dialog()).not.toBeInTheDocument()
    await user.click(streak)
    await user.click(within(dialog()!).getByRole('button', { name: 'Close' }))
    expect(dialog()).not.toBeInTheDocument()
    expect(streak).toHaveFocus()
  })

  it('keeps streak and hearts out of the admin bar', async () => {
    setViewport(390)
    const server = adminShell()
    renderApp('/admin')
    const bell = await screen.findByRole('button', { name: 'Notifications' }, wait)
    // Without the learner guard the bar would ask for the streak and the plan.
    expect(server.count('GET', '/api/v1/progress/summary')).toBe(0)
    const bar = bell.closest<HTMLElement>('.dash__bar')!
    expect(within(bar).queryByRole('button', { name: /streak/i })).toBeNull()
    expect(bar.querySelector('.dash__hearts')).toBeNull()
  })
})

describe('Dashboard shell: customer sidebar nav', () => {
  it('renders every customer tab in one flat list in the requested order', async () => {
    setViewport(1280)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    const lists = within(sideNav()).getAllByRole('list').filter((l) => l.classList.contains('snav__list'))
    expect(lists).toHaveLength(1)
    expect([...lists[0].children].map((li) => li.querySelector('.snav__label')?.textContent)).toEqual([
      'Home',
      'My schedule',
      'Library',
      'Practice',
      'Test packages',
      'Quests',
      'Leaderboard',
      'Progress',
      'Help',
      'Settings',
    ])
    // Learn was removed: tests are opened from the Library.
    expect(within(sideNav()).queryByText('Learn')).toBeNull()
    expect(sideNav().querySelector('.snav__heading')).toBeNull()
    expect(sideNav().querySelector('.snav__sub')).toBeNull()
    for (const name of ['Courses', 'Listening', 'Reading', 'Writing', 'Speaking', 'Full test', 'Games', 'Flashcards', 'Learn with AI']) {
      expect(within(sideNav()).queryByRole('button', { name })).toBeNull()
    }
    // the old customer tabs are gone from the nav
    for (const name of ['My packages', 'Orders', 'Payments', 'Profile', 'Overview']) {
      expect(within(sideNav()).queryByRole('link', { name })).toBeNull()
    }
    // without ResizeObserver (jsdom) every tab is shown and there is no More item
    expect(within(sideNav()).queryByRole('button', { name: 'More' })).toBeNull()
  })

  it('Home, My schedule, Library, Practice, Test packages, Quests, Leaderboard, Progress, Help and Settings navigate', async () => {
    setViewport(1280)
    customerShell()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard')
    await welcome()
    const links = within(sideNav()).getAllByRole('link')
    expect(links).toHaveLength(10)
    expect(links[0]).toHaveAccessibleName('Home')
    expect(links[0]).toHaveAttribute('href', '/dashboard')
    expect(links[0]).toHaveAttribute('aria-current', 'page')
    expect(links[1]).toHaveAccessibleName('My schedule')
    expect(links[1]).toHaveAttribute('href', '/dashboard/schedule')
    expect(links[2]).toHaveAccessibleName('Library')
    expect(links[2]).toHaveAttribute('href', '/dashboard/library')
    expect(links[3]).toHaveAccessibleName('Practice')
    expect(links[3]).toHaveAttribute('href', '/dashboard/practice')
    expect(links[4]).toHaveAccessibleName('Test packages')
    expect(links[4]).toHaveAttribute('href', '/dashboard/bundles')
    expect(links[5]).toHaveAccessibleName('Quests')
    expect(links[5]).toHaveAttribute('href', '/dashboard/quests')
    expect(links[6]).toHaveAccessibleName('Leaderboard')
    expect(links[6]).toHaveAttribute('href', '/dashboard/leaderboard')
    expect(links[7]).toHaveAccessibleName('Progress')
    expect(links[7]).toHaveAttribute('href', '/dashboard/progress')
    expect(links[8]).toHaveAccessibleName('Help')
    expect(links[8]).toHaveAttribute('href', '/dashboard/help')
    expect(links[9]).toHaveAccessibleName('Settings')
    expect(links[9]).toHaveAttribute('href', '/dashboard/settings')
    expect(within(sideNav()).queryAllByRole('button', { name: /Coming soon/ })).toHaveLength(0)
    await user.click(within(sideNav()).getByRole('link', { name: 'My schedule' }))
    await screen.findByRole('heading', { level: 1, name: 'My Schedule' })
    expect(router.state.location.pathname).toBe('/dashboard/schedule')
    await user.click(within(sideNav()).getByRole('link', { name: 'Help' }))
    await screen.findByRole('heading', { level: 1, name: 'Frequently asked questions' })
    expect(router.state.location.pathname).toBe('/dashboard/help')
    await user.click(within(sideNav()).getByRole('link', { name: 'Library' }))
    await screen.findByRole('heading', { level: 1, name: 'Your test library' })
    expect(router.state.location.pathname).toBe('/dashboard/library')
    await user.click(within(sideNav()).getByRole('link', { name: 'Progress' }))
    await screen.findByRole('heading', { name: 'Progress Overview' })
    expect(router.state.location.pathname).toBe('/dashboard/progress')
  })

  it('puts Add schedule in the page top bar, outside the calendar tools', async () => {
    setViewport(1280)
    customerShell()
    renderApp('/dashboard/schedule')
    await screen.findByRole('heading', { level: 1, name: 'My Schedule' })
    const addScheduleButton = screen.getByRole('button', { name: 'Add schedule' })
    expect(addScheduleButton.parentElement).toHaveClass('schedule-page__topbar')
    expect(document.querySelector('.schedule-calendar__tools')).not.toContainElement(addScheduleButton)
  })

  it('Library is a direct link with no submenu or disclosure control', async () => {
    setViewport(1280)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    expect(within(sideNav()).getByRole('link', { name: 'Library' })).not.toHaveAttribute('aria-expanded')
    expect(within(sideNav()).queryByRole('button', { name: 'Library' })).toBeNull()
    for (const label of ['Courses', 'Listening', 'Reading', 'Writing', 'Speaking', 'Full test', 'Games', 'Flashcards', 'Learn with AI']) {
      expect(within(sideNav()).queryByRole('button', { name: label })).toBeNull()
    }
  })

  it('keeps the exam summary page reachable without a tab and highlights no sidebar item there', async () => {
    setViewport(1280)
    setXsrfCookie()
    polyfillDialog()
    mockServer({
      [SESSION]: { body: { data: makeUser() } },
      [OVERVIEW]: overviewWith(null),
      'GET /api/v1/exams/listening-test-1': { body: { data: makeExamDetail() } },
    })
    const { router } = renderApp('/dashboard/exams/listening-test-1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Listening Test 1' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard/exams/listening-test-1')
    expect(sideNav().querySelector('[aria-current="page"]')).toBeNull()
  })
})

describe('Dashboard shell: language switch', () => {
  // The chosen language is persisted: do not leak Vietnamese into later tests.
  afterEach(() => window.localStorage.clear())

  it('translates all flat tabs', async () => {
    setViewport(1280)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    const rail = screen.getByRole('complementary')
    await user.click(within(rail).getByRole('button', { name: 'EN – Language: English' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Tiếng Việt' }))
    const viNav = await screen.findByRole('navigation', { name: 'Điều hướng Dashboard' })
    expect(within(viNav).getByRole('link', { name: 'Thư viện' })).toHaveAttribute('href', '/dashboard/library')
    expect(within(viNav).getByRole('link', { name: 'Luyện tập' })).toHaveAttribute('href', '/dashboard/practice')
    expect(within(viNav).queryByText('Học tập')).toBeNull()
    expect(viNav.querySelectorAll('button[aria-expanded]')).toHaveLength(0)
  })
})

describe('Notifications bell in the right rail', () => {
  it('stays in the rail top while language and theme controls live in the mini footer', async () => {
    setViewport(1440)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    const bell = await screen.findByRole('button', { name: 'Notifications' })
    expect(bell).toHaveAttribute('aria-expanded', 'false')
    expect(bell.closest('.dash__rail-top')).not.toBeNull()
  })
})

describe('Heart balance in the customer right rail', () => {
  it('shows the heart status popover on hover and focus in expanded and collapsed modes', async () => {
    setViewport(1440)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()

    const rail = await screen.findByRole('complementary', {}, wait)
    const balance = await within(rail).findByRole('group', { name: '5 of 5 hearts remaining' }, wait)
    expect(balance).toHaveTextContent('5')
    expect(balance.querySelector('.dash__hearts-icon img')).toBeInTheDocument()
    const popover = rail.querySelector<HTMLElement>('.dash__hearts-popover')!
    expect(popover.querySelector('[role="region"]')).toHaveTextContent('Hearts')
    expect(popover.querySelectorAll('.dash__hearts-lives img')).toHaveLength(5)
    expect(popover).toHaveTextContent('You have 5 heart(s)')
    expect(popover).not.toHaveTextContent(/midnight/i)
    expect(popover.querySelector('.dash__hearts-reset')).toBeNull()
    expect(popover).not.toHaveTextContent('Keep learning')
    expect(popover).not.toHaveTextContent('Practice to restore hearts')
    const unlimitedHearts = within(popover).getByRole('link', { name: 'Unlimited hearts' })
    expect(unlimitedHearts).toHaveAttribute('href', '/packages')
    expect(unlimitedHearts.querySelector('.dash__hearts-unlimited-icon')).toBeInTheDocument()
    expect(popover).not.toHaveTextContent(/gems|try free/i)
    await user.hover(balance)
    expect(balance.parentElement).toHaveClass('is-open')
    await user.unhover(balance)
    expect(balance.parentElement).not.toHaveClass('is-open')

    await user.click(within(rail).getByRole('button', { name: 'Collapse side panel' }))
    expect(document.querySelector('.dash')).toHaveClass('is-rail-collapsed')
    const collapsedBalance = within(rail).getByRole('group', { name: '5 of 5 hearts remaining' })
    // The streak comes first in the tab order, then the hearts.
    await user.tab()
    expect(within(rail).getByRole('button', { name: /streak/i })).toHaveFocus()
    // Close its card first: Tab would otherwise move into it.
    await user.keyboard('{Escape}')
    await user.tab()
    expect(collapsedBalance).toHaveFocus()
    expect(collapsedBalance.parentElement).toHaveClass('is-open')
    await user.keyboard('{Escape}')
    expect(collapsedBalance.parentElement).not.toHaveClass('is-open')
  })

  it('shows live partial, zero and unlimited heart states without inventing a fallback', async () => {
    setViewport(1440)
    const partial = makePlan('FREE')
    partial.hearts = { ...partial.hearts, used_today: 2, remaining: 3 }
    customerShell({}, overviewWith(null), planReply(partial))
    renderApp('/dashboard')
    const rail = await screen.findByRole('complementary', {}, wait)
    const partialBalance = await within(rail).findByRole('group', { name: '3 of 5 hearts remaining' }, wait)
    expect(partialBalance).toHaveTextContent('3')
    const partialPopover = rail.querySelector<HTMLElement>('.dash__hearts-popover')!
    expect(partialPopover.querySelectorAll('.dash__hearts-lives img')).toHaveLength(5)
    expect(partialPopover.querySelectorAll('.dash__hearts-life--empty')).toHaveLength(2)
    expect(partialPopover).toHaveTextContent('You have 3 heart(s)')
    expect(partialPopover).toHaveTextContent('Practice to restore hearts')

    cleanup()
    const empty = makePlan('FREE')
    empty.hearts = { ...empty.hearts, used_today: 5, remaining: 0 }
    customerShell({}, overviewWith(null), planReply(empty))
    renderApp('/dashboard')
    const zeroBalance = await within(await screen.findByRole('complementary', {}, wait)).findByRole('group', { name: '0 of 5 hearts remaining' }, wait)
    expect(zeroBalance).toHaveTextContent('0')
    expect(screen.getByText('No hearts remaining today')).toBeInTheDocument()

    cleanup()
    customerShell({}, overviewWith(null), planReply(makePlan('PLUS')))
    renderApp('/dashboard')
    const unlimited = await within(await screen.findByRole('complementary', {}, wait)).findByRole('group', { name: 'Unlimited hearts' }, wait)
    expect(unlimited).not.toHaveTextContent('∞')
    expect(unlimited.querySelector('.dash__hearts-value')).toBeNull()
    expect(unlimited.querySelector('.dash__hearts-icon img')?.getAttribute('src')).toContain('heart-infinity')
    expect(screen.getByText('Unlimited hearts')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Unlimited hearts' })).toBeNull()
    expect(document.querySelector('.dash__hearts-restore')).toBeNull()
    expect(document.querySelector('.dash__hearts-lives .dash__hearts-infinity')).toBeInTheDocument()
}, 20000)

  it('keeps the streak beside the hearts when progress cannot be loaded, reading 0', async () => {
    setViewport(1440)
    customerShell({}, overviewWith(null), planReply(makePlan('FREE')), {
      'GET /api/v1/progress/summary': { status: 500, body: { message: 'Unavailable', code: 'server_error' } },
    })
    renderApp('/dashboard')
    const rail = await screen.findByRole('complementary', {}, wait)
    const streak = await within(rail).findByRole('button', { name: /streak/i }, wait)
    await waitFor(() => expect(streak).toHaveTextContent('0'), wait)
  })

  it('shows a localized unavailable state on plan failure rather than a hard-coded balance', async () => {
    setViewport(1440)
    window.localStorage.setItem('locale', 'vi')
    customerShell({}, overviewWith(null), { status: 500, body: { message: 'Unavailable', code: 'server_error' } })
    renderApp('/dashboard')
    const rail = await screen.findByRole('complementary', {}, wait)
    expect(await within(rail).findByRole('group', { name: 'Không thể tải số tim của bạn.' }, wait)).toHaveTextContent('0')
    // Scoped to the hearts: other rail cards can show their own error state.
    const hearts = within(rail.querySelector<HTMLElement>('.dash__hearts')!)
    expect(hearts.getByRole('alert')).toHaveTextContent('Không thể tải số tim của bạn.')
    expect(hearts.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument()
    expect(within(rail).queryByText('5')).toBeNull()
  })
})

describe('Dashboard shell: user panel', () => {
  afterEach(() => window.localStorage.clear())

  it('shows the avatar, name and the plan tier from /me/plan in the account card, with this month\'s usage', async () => {
    setViewport(1280)
    customerShell({}, overviewWith(activePack), planReply(makePlan('PLUS', { PART_TEST: { used: 2 }, SKILL_TEST: { used: 1, open: 1 } })))
    renderApp('/dashboard')
    await welcome()
    const panel = userPanel()
    expect(within(panel).getByText('Ann Lee')).toBeInTheDocument()
    const card = panel.querySelector<HTMLElement>('.sidebar-user__card')!
    expect(card.querySelector('.avatar')).not.toBeNull()
    // The tier, never the package name.
    expect(await within(card).findByText('Plus')).toHaveClass('sidebar-user__plan')
    expect(within(panel).queryByText('Gold Plan')).toBeNull()
    expect(within(panel).queryByText('Admin')).toBeNull()
    // The sidebar no longer lists the monthly limits.
    expect(within(panel).queryByRole('region', { name: 'Tests this month' })).toBeNull()
    expect(within(panel).queryByText(/tests this month/)).toBeNull()
    expect(panel.querySelector('.sidebar-user__card')?.querySelector('.menu')).not.toBeNull()
  })

  it('shows Basic with the Plus upgrade when the plan is FREE, and no upgrade for PREMIUM', async () => {
    setViewport(1280)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    const text = await within(userPanel()).findByText('Basic')
    expect(text).toHaveClass('sidebar-user__plan')
    cleanup()
    customerShell({}, overviewWith(null), planReply(makePlan('PREMIUM', { PART_TEST: { used: 4 } })))
    renderApp('/dashboard')
    await welcome()
    expect(await within(userPanel()).findByText('Premium')).toHaveClass('sidebar-user__plan')
    expect(within(userPanel()).queryByText(/tests this month/)).toBeNull()
    expect(userPanel().querySelector('.sidebar-upgrade')).toBeNull()
  })

  it('shows no plan badge or usage when the plan fails to load', async () => {
    setViewport(1280)
    customerShell({}, overviewWith(null), { status: 500, body: { message: 'x', code: 'server_error' } })
    renderApp('/dashboard')
    await welcome()
    await new Promise((r) => setTimeout(r, 50))
    expect(userPanel().querySelector('.sidebar-user__plan')).toBeNull()
    expect(userPanel().querySelector('.sidebar-usage')).toBeNull()
    expect(within(userPanel()).getByText('Ann Lee')).toBeInTheDocument()
  })

  it('goes to the pricing page from the upgrade recommendation card (no plans dialog)', async () => {
    setViewport(1280)
    customerShell()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard')
    await welcome()
    await within(userPanel()).findByText('Basic')
    const upgradeCard = userPanel().querySelector<HTMLElement>('.sidebar-upgrade')!
    expect(within(upgradeCard).getByText('Plus')).toHaveClass('sidebar-upgrade__title')
    expect(within(upgradeCard).getByText('Unlock more ways to practice and progress.')).toBeInTheDocument()
    expect(upgradeCard.querySelector('svg')).not.toBeNull()
    const upgrade = within(upgradeCard).getByRole('link', { name: 'Upgrade' })
    expect(upgrade).toHaveAttribute('href', '/packages')
    await user.click(upgrade)
    await waitFor(() => expect(router.state.location.pathname).toBe('/packages'))
    expect(screen.queryByRole('dialog', { name: 'Choose a plan' })).toBeNull()
  })

  it('recommends Premium when the active plan is Plus', async () => {
    setViewport(1280)
    customerShell({}, overviewWith(null), planReply(makePlan('PLUS')))
    renderApp('/dashboard')
    await welcome()
    await within(userPanel()).findByText('Plus', { selector: '.sidebar-user__plan' })
    const upgradeCard = userPanel().querySelector<HTMLElement>('.sidebar-upgrade')!
    expect(within(upgradeCard).getByText('Premium')).toHaveClass('sidebar-upgrade__title')
  })

  it('customer "Account actions" menu: Profile, Usage & Limits, Billing & subscription, Log out', async () => {
    setViewport(1280)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    const trigger = within(userPanel()).getByRole('button', { name: 'Account actions' })
    expect(trigger.textContent).toBe('') // icon only
    const menu = await openAccountActions(user)
    const items = within(menu).getAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual(['Profile', 'Usage & Limits', 'Billing & subscription', 'Log out'])
    expect(within(menu).getByRole('menuitem', { name: 'Profile' })).not.toHaveAttribute('href')
    expect(within(menu).getByRole('menuitem', { name: 'Usage & Limits' })).not.toHaveAttribute('href')
    expect(within(menu).getByRole('menuitem', { name: 'Billing & subscription' })).toHaveAttribute('href', '/packages')
    expect(within(menu).queryAllByRole('menuitemradio')).toHaveLength(0)
  })

  it('labels the account menu entries in Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    setViewport(1280)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    const trigger = await screen.findByRole('button', { name: 'Tác vụ tài khoản' })
    await user.click(trigger)
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: 'Mức sử dụng & Giới hạn' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'Thanh toán & Đăng ký' })).toHaveAttribute('href', '/packages')
  })

  it('opens the detailed plan usage dialog from account actions', async () => {
    setViewport(1280)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()

    const menu = await openAccountActions(user)
    await user.click(within(menu).getByRole('menuitem', { name: 'Usage & Limits' }))
    const dialog = await screen.findByRole('dialog', { name: 'Usage & Limits' })
    expect(within(dialog).getByText('Basic')).toBeInTheDocument()
    expect(dialog.querySelectorAll('.plan-quota__chart')).toHaveLength(3)
    expect(within(dialog).getByRole('link', { name: 'Upgrade' })).toHaveAttribute('href', '/packages')
  })

  it('opens usage details from the profile dialog without stacking dialogs', async () => {
    setViewport(1280)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()

    const menu = await openAccountActions(user)
    await user.click(within(menu).getByRole('menuitem', { name: 'Profile' }))
    const profile = await screen.findByRole('dialog', { name: 'Your profile' })
    const usage = within(profile).getByRole('region', { name: 'Usage & Limits' })
    await user.click(within(usage).getByRole('button', { name: 'See details' }))

    const details = await screen.findByRole('dialog', { name: 'Usage & Limits' })
    expect(screen.queryByRole('dialog', { name: 'Your profile' })).toBeNull()
    expect(details.querySelectorAll('.plan-quota__chart')).toHaveLength(3)
  })

  it('an ADMIN on the customer dashboard also gets the Admin area switch', async () => {
    setViewport(1280)
    customerShell({ role: 'ADMIN' })
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    const menu = await openAccountActions(user)
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual([
      'Profile',
      'Usage & Limits',
      'Billing & subscription',
      'Admin',
      'Log out',
    ])
    expect(within(menu).getByRole('menuitem', { name: 'Admin' })).toHaveAttribute('href', '/admin')
  })

  it('Billing & subscription goes straight to the pricing page, which marks the current plan', async () => {
    setViewport(1280)
    customerShell()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard')
    await welcome()
    const menu = await openAccountActions(user)
    await user.click(within(menu).getByRole('menuitem', { name: 'Billing & subscription' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/packages'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Choose the plan that fits your IELTS journey' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    const free = await screen.findByRole('article', { name: 'Basic' })
    expect(await within(free).findByRole('button', { name: 'Current plan' })).toBeDisabled()
    expect(within(free).getByText('Full tests: 1 per month')).toBeInTheDocument()
  })

  it('Profile in the menu opens a dialog and warns before discarding unsaved changes', async () => {
    setViewport(1280)
    setXsrfCookie()
    polyfillDialog()
    mockServer({
      [SESSION]: { body: { data: makeUser() } },
      [OVERVIEW]: overviewWith(null),
      'GET /api/v1/me/sessions': { body: { data: [] } },
    })
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard')
    await welcome()
    const menu = await openAccountActions(user)
    await user.click(within(menu).getByRole('menuitem', { name: 'Profile' }))
    const dialog = await screen.findByRole('dialog', { name: 'Your profile' })
    expect(router.state.location.pathname).toBe('/dashboard')

    // Phone pencil -> Edit view inside the dialog, phone focused.
    await user.click(within(dialog).getByRole('button', { name: 'Edit phone number' }))
    expect(await screen.findByRole('dialog', { name: 'Edit profile' })).toBe(dialog)
    const phone = within(dialog).getByLabelText(/^Phone/)
    await waitFor(() => expect(phone).toHaveFocus())
    await user.type(phone, '12345678')

    // Back with unsaved changes asks first; Keep editing stays in the Edit view.
    await user.click(within(dialog).getByRole('button', { name: 'Back' }))
    const back = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })
    expect(within(back).getByText("Your changes to personal information haven't been saved.")).toBeInTheDocument()
    await user.click(within(back).getByRole('button', { name: 'Keep editing' }))
    expect(within(dialog).getByLabelText(/^Phone/)).toHaveValue('12345678')

    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })
    await user.click(within(confirm).getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByRole('dialog', { name: 'Edit profile' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard')

    // Back again, discarding: the overview shows; Close then needs no confirmation.
    await user.click(within(dialog).getByRole('button', { name: 'Back' }))
    const discardBack = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })
    await user.click(within(discardBack).getByRole('button', { name: 'Discard changes' }))
    expect(await screen.findByRole('dialog', { name: 'Your profile' })).toBeInTheDocument()
    expect(within(dialog).queryByLabelText(/^Phone/)).toBeNull()

    await user.click(within(dialog).getByRole('button', { name: 'Edit profile' }))
    await user.type(within(dialog).getByLabelText(/Nickname/), 'Annie')
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    const discard = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })
    await user.click(within(discard).getByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /profile/ })).toBeNull())

    // Reopened: the overview again.
    await user.click(within(await openAccountActions(user)).getByRole('menuitem', { name: 'Profile' }))
    expect(await screen.findByRole('dialog', { name: 'Your profile' })).toBeInTheDocument()
  })

  it('Profile dialog: discarding on close clears every unsaved form, so the next opening starts clean', async () => {
    setViewport(1280)
    setXsrfCookie()
    polyfillDialog()
    mockServer({
      [SESSION]: { body: { data: makeUser() } },
      [OVERVIEW]: overviewWith(null),
      'GET /api/v1/me/sessions': { body: { data: [] } },
    })
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard')
    await welcome()
    const openProfile = async () => {
      await user.click(within(await openAccountActions(user)).getByRole('menuitem', { name: 'Profile' }))
      return screen.findByRole('dialog', { name: 'Your profile' })
    }

    // Both forms dirty: a half-typed password change and an edit.
    let dialog = await openProfile()
    await user.click(within(dialog).getByRole('button', { name: 'Change password' }))
    await user.type(within(dialog).getByLabelText(/Current password/), 'Old-password-1')
    await user.click(within(dialog).getByRole('button', { name: 'Edit profile' }))
    await user.type(within(dialog).getByLabelText(/Nickname/), 'Annie')
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /profile/ })).toBeNull())

    // Reopened: closing needs no confirmation.
    dialog = await openProfile()
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Your profile' })).toBeNull())
    expect(screen.queryByRole('alertdialog')).toBeNull()

    // ...and View details navigates without being blocked.
    dialog = await openProfile()
    await user.click(within(dialog).getByRole('link', { name: 'View details' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/progress'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('Log out in the menu signs out and lands on the home page', async () => {
    setViewport(1280)
    customerShell()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard')
    await welcome()
    const menu = await openAccountActions(user)
    await user.click(within(menu).getByRole('menuitem', { name: 'Log out' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(await screen.findByText('You have been logged out.')).toBeInTheDocument()
  })
})

describe('Dashboard shell: admin variant', () => {
  it('shows the Admin badge (no plan badge, no overview request) and ungrouped admin links', async () => {
    setViewport(1280)
    const server = adminShell()
    renderApp('/admin')
    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' }, { timeout: 5000 })).toBeInTheDocument()
    const panel = userPanel()
    expect(within(panel).getByText('Admin').closest('.sidebar-user__plan')).not.toBeNull()
    expect(panel.querySelector('.sidebar-upgrade')).toBeNull()
    expect(within(panel).queryByText('No package')).toBeNull()
    expect(server.calls.some((c) => c.path.startsWith('/api/v1/account/overview'))).toBe(false)

    const lists = within(sideNav()).getAllByRole('list').filter((l) => l.classList.contains('snav__list'))
    expect(lists).toHaveLength(1)
    expect(sideNav().querySelector('.snav__heading')).toBeNull()
    expect(within(lists[0]).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Overview', '/admin'],
      ['Users', '/admin/users'],
      ['Question bank', '/admin/question-bank'],
      ['Vocabulary', '/admin/vocabulary'],
      ['Spelling practice', '/admin/spelling-practice'],
      ['Exam sets', '/admin/exam-sets'],
      ['Test bundles', '/admin/bundles'],
      ['Writing evaluation', '/admin/writing'],
      ['Speaking evaluation', '/admin/speaking'],
      ['AI settings', '/admin/ai-settings'],
      ['Schedule', '/admin/schedule'],
      ['Messages', '/admin/messages'],
      ['FAQ', '/admin/faq'],
      ['Website settings', '/admin/settings'],
      ['Audit log', '/admin/audit'],
    ])
    expect(within(sideNav()).queryAllByRole('button')).toHaveLength(0) // no coming-soon tabs, no disclosure
  })

  it('places language and theme controls in the admin mini footer', async () => {
    setViewport(1280)
    adminShell()
    renderApp('/admin')
    await screen.findByRole('heading', { level: 1, name: 'Overview' }, { timeout: 5000 })

    const rail = await screen.findByRole('complementary', {}, wait)
    const footer = within(rail).getByRole('contentinfo')
    const top = rail.querySelector<HTMLElement>('.dash__rail-top')!
    expect(within(footer).getByRole('button', { name: /Language/ })).toBeInTheDocument()
    expect(within(footer).getByRole('button', { name: /^Theme:/ })).toBeInTheDocument()
    expect(within(top).queryByRole('button', { name: /Language/ })).toBeNull()
    expect(within(top).queryByRole('button', { name: /^Theme:/ })).toBeNull()
  })

  it('admin "Account actions" menu: Profile, Usage & Limits, Billing & subscription, Dashboard, Log out', async () => {
    setViewport(1280)
    adminShell()
    const user = userEvent.setup()
    renderApp('/admin')
    await screen.findByRole('heading', { level: 1, name: 'Overview' }, { timeout: 5000 })
    const menu = await openAccountActions(user)
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual([
      'Profile',
      'Usage & Limits',
      'Billing & subscription',
      'Dashboard',
      'Log out',
    ])
    expect(within(menu).getByRole('menuitem', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard')
    expect(within(menu).queryByRole('menuitem', { name: 'Admin' })).toBeNull()
  })
})

describe('Dashboard shell: drawer below 1024', () => {
  const menuButton = () => screen.getByRole('button', { name: 'Open navigation' })
  const body = () => document.querySelector<HTMLElement>('.dash__body')!

  it('is closed at first: the sidebar is not a dialog and main is not inert', async () => {
    setViewport(375)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false')
    expect(menuButton()).toHaveAttribute('aria-controls', 'dash-sidebar')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(body()).not.toHaveAttribute('inert')
    // the compact bar carries the menu button and the logo
    expect(document.querySelector('.dash__bar a.brand')).not.toBeNull()
  })

  it('opens as a modal dialog, moves focus inside and makes the page behind inert; Esc closes and returns focus', async () => {
    setViewport(375)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    await user.click(menuButton())
    const drawer = await screen.findByRole('dialog', { name: 'Dashboard navigation' })
    expect(drawer).toHaveAttribute('aria-modal', 'true')
    expect(drawer).toHaveAttribute('id', 'dash-sidebar')
    expect(menuButton()).toHaveAttribute('aria-expanded', 'true')
    expect(drawer).toContainElement(document.activeElement as HTMLElement)
    expect(body()).toHaveAttribute('inert')
    expect(body()).toContainElement(screen.getByRole('main'))
    expect(document.querySelector('.skip-link')).toHaveAttribute('inert')
    expect(document.body.style.overflow).toBe('hidden')

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(body()).not.toHaveAttribute('inert')
    expect(document.querySelector('.skip-link')).not.toHaveAttribute('inert')
    expect(menuButton()).toHaveFocus()
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false')
    expect(document.body.style.overflow).toBe('')
  })

  it('the close button closes it and returns focus to the menu button', async () => {
    setViewport(375)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    await user.click(menuButton())
    const drawer = await screen.findByRole('dialog', { name: 'Dashboard navigation' })
    await user.click(within(drawer).getByRole('button', { name: 'Close navigation' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(body()).not.toHaveAttribute('inert')
    expect(menuButton()).toHaveFocus()
  })

  it('the backdrop closes it', async () => {
    setViewport(375)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    await user.click(menuButton())
    await screen.findByRole('dialog', { name: 'Dashboard navigation' })
    await user.click(document.querySelector<HTMLElement>('.dash__backdrop')!)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(menuButton()).toHaveFocus()
  })

  it('following a link closes it (route change)', async () => {
    setViewport(375)
    mockServer({
      [SESSION]: { body: { data: makeUser() } },
      [OVERVIEW]: overviewWith(null),
      'GET /api/v1/me/sessions': { body: { data: [] } },
    })
    polyfillDialog()
    setXsrfCookie()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/profile')
    await screen.findByRole('heading', { level: 1, name: 'Your profile' })
    await user.click(menuButton())
    const drawer = await screen.findByRole('dialog', { name: 'Dashboard navigation' })
    await user.click(within(drawer).getByRole('link', { name: 'Home' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(body()).not.toHaveAttribute('inert')
  })

  it('does not reopen by itself when going Back to the page it was opened on', async () => {
    setViewport(375)
    mockServer({
      [SESSION]: { body: { data: makeUser() } },
      [OVERVIEW]: overviewWith(null),
      'GET /api/v1/me/sessions': { body: { data: [] } },
    })
    polyfillDialog()
    setXsrfCookie()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/profile')
    await screen.findByRole('heading', { level: 1, name: 'Your profile' })
    await user.click(menuButton())
    const drawer = await screen.findByRole('dialog', { name: 'Dashboard navigation' })
    await user.click(within(drawer).getByRole('link', { name: 'Home' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
    await act(() => router.navigate(-1))
    await screen.findByRole('heading', { level: 1, name: 'Your profile' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false')
    expect(body()).not.toHaveAttribute('inert')
  })

  it('Esc inside the open account actions menu closes only the menu, not the drawer', async () => {
    setViewport(375)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    await user.click(menuButton())
    const drawer = await screen.findByRole('dialog', { name: 'Dashboard navigation' })
    await user.click(within(drawer).getByRole('button', { name: 'Account actions' }))
    await screen.findByRole('menu')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    expect(screen.getByRole('dialog', { name: 'Dashboard navigation' })).toBeInTheDocument()
  })
})

describe('Dashboard shell: "More" overflow', () => {
  /**
   * jsdom does no layout: ResizeObserver is stubbed and element sizes are faked. Each tab row is 40px
   * tall at offsetTop = index * 40, the More row is 40px, and the nav box height is `boxHeight`.
   */
  let boxHeight = 200
  // Every ResizeObserver callback (the sidebar's and, on the dashboard home, the charts') is kept: all are fired.
  let observerCallbacks: (() => void)[] = []
  const observerCallback = () => observerCallbacks.forEach((cb) => cb())

  function fakeLayout(height: number) {
    boxHeight = height
    observerCallbacks = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          observerCallbacks.push(cb)
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('snav__box') ? boxHeight : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-nav-index') || this.hasAttribute('data-nav-more') ? 40 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      const i = this.getAttribute('data-nav-index')
      return i === null ? 0 : Number(i) * 40
    })
  }

  const visibleTabs = () =>
    [...sideNav().querySelectorAll('li[data-nav-index]')].map((li) => li.querySelector('.snav__label')?.textContent)
  const moreButton = () => within(sideNav()).getByRole('button', { name: 'More' })

  it('moves the tabs that do not fit into the More menu as links', async () => {
    setViewport(1280)
    fakeLayout(200) // 4 tabs + More fit
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    await waitFor(() => expect(visibleTabs()).toEqual(['Home', 'My schedule', 'Library', 'Practice']))
    expect(moreButton()).toHaveAttribute('aria-haspopup', 'menu')
    expect(moreButton()).toHaveAttribute('aria-expanded', 'false')

    await user.click(moreButton())
    const menu = await screen.findByRole('menu', { name: 'More' })
    expect(moreButton()).toHaveAttribute('aria-expanded', 'true')
    const items = within(menu).getAllByRole('menuitem')
    expect(items.map((i) => i.querySelector('.menu__label')?.textContent)).toEqual(['Test packages', 'Quests', 'Leaderboard', 'Progress', 'Help', 'Settings'])
    expect(items.map((i) => i.getAttribute('href'))).toEqual(['/dashboard/bundles', '/dashboard/quests', '/dashboard/leaderboard', '/dashboard/progress', '/dashboard/help', '/dashboard/settings'])
    items.forEach((i) => {
      expect(i.tagName).toBe('A')
      expect(i).not.toHaveAttribute('aria-disabled')
    })
    await waitFor(() => expect(items[0]).toHaveFocus())
  })

  it('arrow keys move through the entries; Esc closes the menu and returns focus to More', async () => {
    setViewport(1280)
    fakeLayout(200)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    await waitFor(() => expect(visibleTabs()).toHaveLength(4))
    await user.click(moreButton())
    const menu = await screen.findByRole('menu', { name: 'More' })
    const items = within(menu).getAllByRole('menuitem')
    await waitFor(() => expect(items[0]).toHaveFocus())
    await user.keyboard('{ArrowDown}')
    expect(items[1]).toHaveFocus()
    await user.keyboard('{End}')
    expect(items[items.length - 1]).toHaveFocus()
    await user.keyboard('{ArrowDown}') // wraps
    expect(items[0]).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu', { name: 'More' })).toBeNull()
    expect(moreButton()).toHaveFocus()
    expect(moreButton()).toHaveAttribute('aria-expanded', 'false')
  })

  it('does not open on keyboard focus alone; ArrowDown or Enter opens it and focuses the first entry', async () => {
    setViewport(1280)
    fakeLayout(200)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    await waitFor(() => expect(visibleTabs()).toHaveLength(4))
    // Tab from the last visible tab lands on More
    within(sideNav()).getByRole('link', { name: /^Practice/ }).focus()
    await user.tab()
    expect(moreButton()).toHaveFocus()
    expect(moreButton()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu', { name: 'More' })).toBeNull()

    await user.keyboard('{ArrowDown}')
    const menu = await screen.findByRole('menu', { name: 'More' })
    await waitFor(() => expect(within(menu).getAllByRole('menuitem')[0]).toHaveFocus())
    await user.keyboard('{Escape}')
    expect(moreButton()).toHaveFocus()

    await user.keyboard('{Enter}')
    const again = await screen.findByRole('menu', { name: 'More' })
    await waitFor(() => expect(within(again).getAllByRole('menuitem')[0]).toHaveFocus())
  })

  it('removed submenu entries are not restored in the More menu', async () => {
    setViewport(1280)
    fakeLayout(120) // 2 tabs + More fit
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    await waitFor(() => expect(visibleTabs()).toEqual(['Home', 'My schedule']))
    await user.click(moreButton())
    const menu = await screen.findByRole('menu', { name: 'More' })
    expect(within(menu).queryByRole('group')).toBeNull()
    expect(within(menu).getAllByRole('menuitem').map((i) => i.querySelector('.menu__label')?.textContent)).toEqual([
      'Library',
      'Practice',
      'Test packages',
      'Quests',
      'Leaderboard',
      'Progress',
      'Help',
      'Settings',
    ])
    for (const label of ['Courses', 'Listening', 'Reading', 'Writing', 'Speaking', 'Full test', 'Games', 'Flashcards', 'Learn with AI']) {
      expect(within(menu).queryByRole('menuitem', { name: new RegExp(`^${label}`) })).toBeNull()
    }
    expect(sideNav().querySelector('.snav__heading')).toBeNull()
  })

  it('admin links moved into More navigate and close the menu', async () => {
    setViewport(1280)
    fakeLayout(200)
    adminShell()
    const user = userEvent.setup()
    const { router } = renderApp('/admin')
    await screen.findByRole('heading', { level: 1, name: 'Overview' }, { timeout: 5000 })
    await waitFor(() => expect(visibleTabs()).toHaveLength(4))
    await user.click(moreButton())
    const menu = await screen.findByRole('menu', { name: 'More' })
    const faq = within(menu).getByRole('menuitem', { name: 'FAQ' })
    expect(faq).toHaveAttribute('href', '/admin/faq')
    await user.click(faq)
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/faq'))
    expect(screen.queryByRole('menu', { name: 'More' })).toBeNull()
  })

  it('re-measures when the nav box grows: everything fits again and More disappears', async () => {
    setViewport(1280)
    fakeLayout(200)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    await waitFor(() => expect(visibleTabs()).toHaveLength(4))
    boxHeight = 1000
    act(() => observerCallback())
    await waitFor(() => expect(visibleTabs()).toHaveLength(10))
    expect(within(sideNav()).queryByRole('button', { name: 'More' })).toBeNull()
  })
})

describe('Dashboard shell: collapsible sidebar and rail', () => {
  afterEach(() => window.localStorage.clear())
  const shell = () => document.querySelector<HTMLElement>('.dash')!

  it('collapses the sidebar to icon links (names and tooltips kept), remembers it and expands again', async () => {
    setViewport(1440)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    const collapse = within(sidebar()).getByRole('button', { name: 'Collapse sidebar' })
    expect(collapse).toHaveAttribute('aria-expanded', 'true')
    expect(collapse).toHaveAttribute('aria-controls', 'dash-sidebar')
    await user.click(collapse)

    const expand = within(sidebar()).getByRole('button', { name: 'Expand sidebar' })
    expect(expand).toHaveAttribute('aria-expanded', 'false')
    expect(shell()).toHaveClass('is-sidebar-collapsed')
    expect(window.localStorage.getItem('dash.sidebarCollapsed')).toBe('1')
    // The full logo gives way to the bundled square mark.
    expect(sidebar().querySelector('img.brand__logo')).toHaveAttribute('src', '/brand/ttr-logo-mark.png')
    // Icon-only links keep their accessible names, show the label as a tooltip and still mark the current page.
    const home = within(sideNav()).getByRole('link', { name: 'Home' })
    expect(home).toHaveAttribute('title', 'Home')
    expect(home).toHaveAttribute('aria-current', 'page')
    // The user panel is reduced to the avatar, which opens the account actions.
    expect(userPanel().querySelector('.sidebar-upgrade')).toBeNull()
    expect(userPanel().querySelector('.sidebar-user__name')).toBeNull()
    const menu = await openAccountActions(user)
    expect(within(menu).getByRole('menuitem', { name: 'Log out' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    // The rail is independent.
    expect(shell()).not.toHaveClass('is-rail-collapsed')

    await user.click(expand)
    expect(shell()).not.toHaveClass('is-sidebar-collapsed')
    expect(within(sidebar()).getByRole('button', { name: 'Collapse sidebar' })).toHaveAttribute('aria-expanded', 'true')
    expect(within(sideNav()).getByRole('link', { name: 'Home' })).not.toHaveAttribute('title')
    expect(sidebar().querySelector('img.brand__logo')).toHaveAttribute('src', '/brand/ttr-logo-full.png')
    expect(window.localStorage.getItem('dash.sidebarCollapsed')).toBeNull()
  })

  it('starts collapsed from localStorage on desktop; the drawer below 1024 always shows the full sidebar', async () => {
    window.localStorage.setItem('dash.sidebarCollapsed', '1')
    setViewport(1100)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    expect(shell()).toHaveClass('is-sidebar-collapsed')
    expect(within(sidebar()).getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument()
    cleanup()

    setViewport(375)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    expect(shell()).not.toHaveClass('is-sidebar-collapsed')
    expect(within(sidebar()).queryByRole('button', { name: /sidebar/ })).toBeNull()
  })

  it('collapses the rail and keeps language and theme controls in a compact footer', async () => {
    setViewport(1440)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    const rail = await screen.findByRole('complementary', {}, wait)
    const collapse = within(rail).getByRole('button', { name: 'Collapse side panel' })
    expect(collapse).toHaveAttribute('aria-expanded', 'true')
    expect(collapse).toHaveAttribute('aria-controls', 'dash-rail')
    expect(rail).toHaveAttribute('id', 'dash-rail')
    await user.click(collapse)

    expect(shell()).toHaveClass('is-rail-collapsed')
    expect(shell()).not.toHaveClass('is-sidebar-collapsed')
    expect(window.localStorage.getItem('dash.railCollapsed')).toBe('1')
    expect(within(rail).getByRole('button', { name: 'Expand side panel' })).toHaveAttribute('aria-expanded', 'false')
    const footer = within(rail).getByRole('contentinfo')
    expect(footer).toHaveClass('minifooter--compact')
    expect(rail.querySelector('.dash__rail-body')).toBeNull()
    expect(within(footer).getByRole('button', { name: /Language/ })).toBeInTheDocument()
    expect(within(footer).getByRole('button', { name: /^Theme:/ })).toBeInTheDocument()
    const bell = within(rail).getByRole('button', { name: 'Notifications' })
    await user.click(bell)
    expect(bell).toHaveAttribute('aria-expanded', 'true')

    await user.keyboard('{Escape}')
    await user.click(within(rail).getByRole('button', { name: 'Expand side panel' }))
    expect(shell()).not.toHaveClass('is-rail-collapsed')
    expect(within(rail).getByRole('contentinfo')).toBeInTheDocument()
    expect(window.localStorage.getItem('dash.railCollapsed')).toBeNull()
  })

  it('uses Vietnamese names for the toggles', async () => {
    window.localStorage.setItem('locale', 'vi')
    setViewport(1440)
    customerShell()
    renderApp('/dashboard')
    await screen.findByRole('button', { name: 'Thu gọn thanh bên' })
    expect(screen.getByRole('button', { name: 'Thu gọn bảng bên' })).toBeInTheDocument()
  })
})

describe('Dashboard shell: "Happening now" and the collapsed rail dock', () => {
  afterEach(() => window.localStorage.clear())
  const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString()
  const scheduleItem = (id: string, kind: 'exam' | 'course' | 'event', title: string, startH: number, endH: number | null, allDay = false) => ({
    id, kind, ref_id: id, title, description: null, starts_at: inHours(startH), ends_at: endH === null ? null : inHours(endH), all_day: allDay, link: null,
  })
  const session = (id: string, title: string, startH: number, endH: number) => ({ id, title, starts_at: inHours(startH), ends_at: inHours(endH), notes: null })
  const schedule = (items: unknown[], sessions: unknown[] = []) => ({
    'GET /api/v1/me/schedule': { body: { data: items } },
    'GET /api/v1/me/study-sessions': { body: { data: sessions } },
  })
  // Seven days, today last: 30 of the default 60 daily minutes (50%), a 4-day streak.
  const summaryReply = {
    body: {
      data: {
        range: 'week', from: null, to: '2026-12-08', timezone: 'UTC', tests_taken: { count: 0, previous: null }, latest_band: null, skills: [], history: [],
        study: { total_seconds: 1800, streak: { current: 4, longest: 6 }, by_day: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-0${i + 2}`, seconds: i === 6 ? 1800 : 0, attempts: 0 })) },
      },
    },
  }
  const rail = () => screen.getByRole('complementary')
  const tileTitles = (region: HTMLElement) => within(region).getAllByRole('listitem').map((li) => li.querySelector('strong')!.textContent)

  it('lists what is running now at the top of the rail: three most recent first, the rest behind "+N more"', async () => {
    setViewport(1440)
    const user = userEvent.setup()
    customerShell({}, overviewWith(null), planReply(makePlan('FREE')), schedule(
      [
        scheduleItem('exam:1', 'exam', 'Reading test', -2, 1),
        scheduleItem('session:1', 'course', 'Writing class', -0.5, 0.5),
        scheduleItem('event:1', 'event', 'Open day', -1, 30, true),
        scheduleItem('event:2', 'event', 'Later', 2, 3),
      ],
      [session('ss_1', 'My vocabulary', -0.25, 1), session('ss_2', 'My listening', -1, 30)],
    ))
    renderApp('/dashboard')
    await welcome()
    const card = await within(rail()).findByRole('region', { name: 'Happening now' }, { timeout: 5000 })
    // First in the rail body.
    expect(rail().querySelector('.dash__rail-body')!.firstElementChild).toBe(card)
    expect(tileTitles(card)).toEqual(['My vocabulary', 'Writing class', 'My listening'])
    const study = within(card).getByText('My vocabulary').closest('.schedule-rail-tile')!
    expect(study.querySelector('.schedule-rail-tile__mark')).toHaveClass('schedule-rail-mark--study')
    expect(study.querySelector('.schedule-rail-chip')).toHaveTextContent('Study')
    expect(study.querySelector('.schedule-rail-tile__copy > span')!.textContent).toMatch(/^Until /)
    // Running into a later day: the end shows its date.
    const later = within(card).getByText('My listening').closest('.schedule-rail-tile')!
    const endDay = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(Date.now() + 30 * 3_600_000))
    expect(later.querySelector('.schedule-rail-tile__copy > span')!.textContent).toContain(endDay)

    const more = within(card).getByRole('button', { name: '+1 more' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    await user.click(more)
    expect(tileTitles(card)).toEqual(['My vocabulary', 'Writing class', 'My listening', 'Reading test'])
    expect(within(card).getByRole('button', { name: 'Show fewer' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('is hidden when nothing is running, and the admin shell has no such card', async () => {
    setViewport(1440)
    const server = customerShell({}, overviewWith(null), planReply(makePlan('FREE')), schedule([scheduleItem('event:2', 'event', 'Later', 2, 3)]))
    renderApp('/dashboard')
    await welcome()
    await waitFor(() => expect(server.count('GET', '/api/v1/me/study-sessions')).toBeGreaterThan(0))
    await waitFor(() => expect(server.count('GET', '/api/v1/me/schedule')).toBeGreaterThan(0))
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(within(rail()).queryByRole('region', { name: 'Happening now' })).toBeNull()
    cleanup()

    const admin = adminShell()
    renderApp('/admin')
    await screen.findByRole('heading', { level: 1, name: 'Overview' }, { timeout: 5000 })
    expect(within(rail()).queryByRole('region', { name: 'Happening now' })).toBeNull()
    expect(admin.count('GET', '/api/v1/me/schedule')).toBe(0)
  })

  it('collapsed on My Schedule: one entry per card with its count, the card in a popover on hover or focus, Esc closes', async () => {
    window.localStorage.setItem('dash.railCollapsed', '1')
    setViewport(1440)
    const user = userEvent.setup()
    customerShell({}, overviewWith(null), planReply(makePlan('FREE')), schedule([
      scheduleItem('session:1', 'course', 'Writing class', -0.5, 0.5),
      scheduleItem('exam:1', 'exam', 'Reading test', 2, 3),
      scheduleItem('event:1', 'event', 'Mock day', 26, 27),
    ]))
    renderApp('/dashboard/schedule')
    const dock = await waitFor(() => {
      const el = rail().querySelector<HTMLElement>('.dash__rail-dock')!
      expect(within(el).getByRole('button', { name: 'Happening now (1)' })).toBeInTheDocument()
      return el
    }, { timeout: 5000 })
    // Below the language, theme and bell controls; "Happening now" first.
    expect(rail().querySelector('.dash__rail-top')!.compareDocumentPosition(dock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await waitFor(() =>
      expect(within(dock).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
        'Happening now (1)', 'Up next (2)', 'Courses this week (1)', 'Important days (1)',
      ]),
    )
    expect(within(dock).queryByRole('region')).toBeNull()

    const upNext = within(dock).getByRole('button', { name: 'Up next (2)' })
    await user.hover(upNext)
    expect(upNext).toHaveAttribute('aria-expanded', 'true')
    const popover = await within(dock).findByRole('region', { name: 'Up next' })
    expect(tileTitles(popover)).toEqual(['Reading test', 'Mock day'])
    await user.unhover(upNext)
    await waitFor(() => expect(within(dock).queryByRole('region', { name: 'Up next' })).toBeNull())

    const courses = within(dock).getByRole('button', { name: 'Courses this week (1)' })
    act(() => courses.focus())
    expect(await within(dock).findByRole('region', { name: 'Courses this week' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(within(dock).queryByRole('region', { name: 'Courses this week' })).toBeNull()
    expect(courses).toHaveFocus()
    expect(courses).toHaveAttribute('aria-expanded', 'false')
    // Tab moves on; the bell and the language switch still work in the slim rail.
    const bell = within(rail()).getByRole('button', { name: 'Notifications' })
    await user.click(bell)
    expect(bell).toHaveAttribute('aria-expanded', 'true')
  })

  it('keeps a dialog opened from a popover card, closes on Escape after hover, on a press outside and after a link', async () => {
    window.localStorage.setItem('dash.railCollapsed', '1')
    setViewport(1440)
    const user = userEvent.setup()
    const pages = {
      ...schedule([]),
      'GET /api/v1/progress/summary': summaryReply,
      'GET /api/v1/attempts': { body: listOf([]) },
      'GET /api/v1/exams': { body: listOf([makeExam({ id: 'E1', slug: 'new-a', title: 'New A', is_new: true })]) },
    }
    customerShell({}, overviewWith(null), planReply(makePlan('FREE')), pages)
    renderApp('/dashboard/progress')
    const goal = await screen.findByRole('button', { name: 'My goal' }, { timeout: 5000 })
    act(() => goal.focus())
    const card = await within(rail()).findByRole('region', { name: 'My goal' })
    await user.click(within(card).getByRole('button', { name: 'Edit goals' }))
    const dialog = await screen.findByRole('dialog', { name: 'What goal would you like to set today?' })
    // Focus falling to the body (a click on plain dialog content), the pointer leaving, a press inside the dialog.
    fireEvent.focusOut(within(dialog).getAllByRole('button')[0], { relatedTarget: null })
    fireEvent.mouseLeave(goal.closest('.rail-dock__item')!)
    fireEvent.pointerDown(dialog)
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
    expect(screen.getByRole('dialog', { name: 'What goal would you like to set today?' })).toBeInTheDocument()
    expect(within(rail()).getByRole('region', { name: 'My goal' })).toBeInTheDocument()
    cleanup()

    customerShell({}, overviewWith(null), planReply(makePlan('FREE')), pages)
    const { router } = renderApp('/dashboard/library')
    const fresh = await screen.findByRole('button', { name: 'New in Library (1)' }, { timeout: 5000 })
    // Opened by hover (focus elsewhere): Escape still closes it.
    await user.hover(fresh)
    expect(await within(rail()).findByRole('region', { name: 'New in Library' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(within(rail()).queryByRole('region', { name: 'New in Library' })).toBeNull()
    // A press outside closes it.
    await user.click(fresh)
    expect(await within(rail()).findByRole('region', { name: 'New in Library' })).toBeInTheDocument()
    fireEvent.pointerDown(document.body)
    expect(within(rail()).queryByRole('region', { name: 'New in Library' })).toBeNull()
    // Following a link from the card closes it, even though the next page keeps the Library rail.
    await user.click(fresh)
    await user.click(within(await within(rail()).findByRole('region', { name: 'New in Library' })).getByRole('link', { name: 'New A' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/exams/new-a'))
    expect(within(rail()).queryByRole('region', { name: 'New in Library' })).toBeNull()
  })

  it('collapsed with nothing running: no "Happening now" entry', async () => {
    window.localStorage.setItem('dash.railCollapsed', '1')
    setViewport(1440)
    customerShell({}, overviewWith(null), planReply(makePlan('FREE')), schedule([scheduleItem('exam:1', 'exam', 'Reading test', 2, 3)]))
    renderApp('/dashboard/schedule')
    const dock = await waitFor(() => {
      const el = rail().querySelector<HTMLElement>('.dash__rail-dock')!
      expect(within(el).getByRole('button', { name: 'Up next (1)' })).toBeInTheDocument()
      return el
    }, { timeout: 5000 })
    expect(within(dock).queryByRole('button', { name: /Happening now/ })).toBeNull()
  })

  it('collapsed on Library and Progress: new tests count, a small ring of today\'s goal, and a header streak', async () => {
    window.localStorage.setItem('dash.railCollapsed', '1')
    setViewport(1440)
    const pages = {
      ...schedule([]),
      'GET /api/v1/progress/summary': summaryReply,
      'GET /api/v1/attempts': { body: listOf([]) },
      'GET /api/v1/exams': { body: listOf([makeExam({ id: 'E1', slug: 'a', title: 'New A', is_new: true }), makeExam({ id: 'E2', slug: 'b', title: 'New B', is_new: true })]) },
    }
    customerShell({}, overviewWith(null), planReply(makePlan('FREE')), pages)
    renderApp('/dashboard/library')
    const dock = await waitFor(() => {
      const el = rail().querySelector<HTMLElement>('.dash__rail-dock')!
      expect(within(el).getByRole('button', { name: 'Learning activity' })).toBeInTheDocument()
      return el
    }, { timeout: 5000 })
    expect(within(dock).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['New in Library (2)', 'Learning activity'])
    expect(within(dock).getByRole('progressbar', { name: 'Today study goal progress' })).toHaveAttribute('aria-valuenow', '50')
    cleanup()

    customerShell({}, overviewWith(null), planReply(makePlan('FREE')), pages)
    renderApp('/dashboard/progress')
    await waitFor(() => {
      const header = rail().querySelector<HTMLElement>('.dash__rail-top')!
      const streak = within(header).getByRole('button', { name: 'Study streak (4)' })
      expect(streak).toHaveClass('rail-dock__trigger--inline-count')
      expect(streak.querySelector('.rail-dock__count')).toBeInTheDocument()
      expect(streak.querySelector('.rail-dock__inline-count')).toHaveTextContent('4')
    }, { timeout: 5000 })
    const progressDock = await waitFor(() => {
      const el = rail().querySelector<HTMLElement>('.dash__rail-dock')!
      expect(within(el).getByRole('button', { name: 'My goal' })).toBeInTheDocument()
      return el
    }, { timeout: 5000 })
    expect(within(progressDock).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['My goal'])
    expect(within(progressDock).getByRole('progressbar', { name: 'Daily study goal progress' })).toHaveAttribute('aria-valuenow', '50')
  })
})
