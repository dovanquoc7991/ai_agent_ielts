import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie } from '../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport, type MockReply } from '../test/helpers'
import { makePlan, planReply } from '../test/planHelpers'
import { makeExamDetail } from '../features/exam-player/examFixtures'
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
    expect(logo).toHaveAttribute('src', '/brand/logo.svg')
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
    for (const name of ['Terms', 'Privacy', 'Refund policy']) {
      expect(within(footer).getByRole('link', { name })).toBeInTheDocument()
    }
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

  it('falls back to the neutral name when settings fail to load', async () => {
    mockApi({ '/api/v1/settings/public': { status: 500, body: { message: 'x', code: 'server_error' } } })
    renderApp('/about')
    const footer = await screen.findByRole('contentinfo')
    expect(within(footer).getByText(/IELTS Practice\. All rights reserved/)).toBeInTheDocument()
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
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Contact' }))
    await screen.findByRole('heading', { level: 1, name: 'Contact us' })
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
    expect(brandImg()).toHaveAttribute('src', '/brand/logo.svg')
  })
})

describe('Header mobile menu: current-page link (F18)', () => {
  it('closes when the link of the current page is clicked (no route change)', async () => {
    mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } })
    const { router } = renderApp('/contact')
    await screen.findByRole('heading', { level: 1, name: 'Contact us' })
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('link', { name: 'Contact' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull())
    expect(router.state.location.pathname).toBe('/contact')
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
    expect(home).toHaveAttribute('href', '/')
    expect(home).toHaveAttribute('aria-current', 'page')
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
    expect(within(mainNavEl()).getByRole('link', { name: 'Contact' })).toHaveAttribute('aria-current', 'page')
  })

  it('the Home icon link is named "Trang chủ" in Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } })
    renderApp('/about')
    await screen.findByRole('link', { name: 'Đăng nhập' })
    const home = within(mainNavEl()).getByRole('link', { name: 'Trang chủ' })
    expect(home).toHaveAttribute('href', '/')
    expect(home).toHaveClass('hdr__link--icon')
  })

  it('the header holds logo | nav tabs | language, theme, Sign In, Sign Up, burger (no cart); the info bar has no actions', async () => {
    mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } })
    renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    await within(header()).findByRole('link', { name: 'Sign In' })
    const nav = mainNavEl()
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Home', 'Pricing', 'Contact'])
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

function customerShell(over: Record<string, unknown> = {}, overview: MockReply = overviewWith(null), plan: MockReply = planReply(makePlan('FREE'))) {
  setXsrfCookie()
  polyfillDialog()
  return mockServer({
    [SESSION]: { body: { data: makeUser(over) } },
    [OVERVIEW]: overview,
    'GET /api/v1/me/plan': plan,
    'POST /api/v1/auth/logout': { status: 204 },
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
      ['Terms', '/terms'],
      ['Privacy', '/privacy'],
      ['Refund policy', '/refund-policy'],
    ]
    for (const [name, href] of expected) expect(within(footers[0]).getByRole('link', { name })).toHaveAttribute('href', href)
    await waitFor(() =>
      expect(within(footers[0]).getByText(/All rights reserved/)).toHaveTextContent(`© ${new Date().getFullYear()} Test Site`),
    )
  })

  it('between 1024 and 1279 there is no rail: a compact bar above main, the mini footer after main, no drawer', async () => {
    setViewport(1100)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    expect(screen.queryByRole('complementary')).toBeNull()
    const body = document.querySelector<HTMLElement>('.dash__body')!
    const bar = body.querySelector<HTMLElement>('.dash__bar')!
    const main = screen.getByRole('main')
    const footer = screen.getByRole('contentinfo')
    expect(body).toContainElement(footer)
    expect(bar.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(main.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(bar).getByRole('button', { name: /Language/ })).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: /^Theme:/ })).toBeInTheDocument()
    expect(within(bar).queryByRole('button', { name: 'Open navigation' })).toBeNull()
    expect(within(sidebar()).queryByRole('button', { name: 'Close navigation' })).toBeNull()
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
      'Vocabulary',
      'Progress',
      'Help',
      'Settings',
    ])
    // Learn and Practice were removed: tests are opened from the Library.
    expect(within(sideNav()).queryByText('Learn')).toBeNull()
    expect(within(sideNav()).queryByText('Practice')).toBeNull()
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

  it('Home, My schedule, Library, Vocabulary, Progress and Help navigate; Settings (coming soon) does not', async () => {
    setViewport(1280)
    customerShell()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard')
    await welcome()
    const links = within(sideNav()).getAllByRole('link')
    expect(links).toHaveLength(6)
    expect(links[0]).toHaveAccessibleName('Home')
    expect(links[0]).toHaveAttribute('href', '/dashboard')
    expect(links[0]).toHaveAttribute('aria-current', 'page')
    expect(links[1]).toHaveAccessibleName('My schedule')
    expect(links[1]).toHaveAttribute('href', '/dashboard/schedule')
    expect(links[2]).toHaveAccessibleName('Library')
    expect(links[2]).toHaveAttribute('href', '/dashboard/library')
    expect(links[3]).toHaveAccessibleName('Vocabulary')
    expect(links[3]).toHaveAttribute('href', '/dashboard/vocabulary')
    expect(links[4]).toHaveAccessibleName('Progress')
    expect(links[4]).toHaveAttribute('href', '/dashboard/progress')
    expect(links[5]).toHaveAccessibleName('Help')
    expect(links[5]).toHaveAttribute('href', '/dashboard/help')
    for (const name of ['Settings']) {
      const item = within(sideNav()).getByRole('button', { name: new RegExp(`^${name}$`) })
      expect(item).toHaveAttribute('aria-disabled', 'true')
      expect(item).toHaveAccessibleDescription('Coming soon')
      expect(item.closest('a')).toBeNull()
      expect(item).not.toBeDisabled() // still focusable so it can be discovered
    }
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
    const viNav = await screen.findByRole('navigation', { name: 'Điều hướng bảng điều khiển' })
    expect(within(viNav).getByRole('link', { name: 'Thư viện' })).toHaveAttribute('href', '/dashboard/library')
    expect(within(viNav).queryByRole('link', { name: 'Luyện tập' })).toBeNull()
    expect(within(viNav).queryByText('Học tập')).toBeNull()
    expect(viNav.querySelectorAll('button[aria-expanded]')).toHaveLength(0)
  })
})

describe('Notifications bell in the right rail', () => {
  it('sits next to the language and theme buttons on every dashboard page', async () => {
    setViewport(1440)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    const bell = await screen.findByRole('button', { name: 'Notifications' })
    expect(bell).toHaveAttribute('aria-expanded', 'false')
    expect(bell.closest('.dash__rail-top')).not.toBeNull()
  })
})

describe('Dashboard shell: user panel', () => {
  it('shows the avatar, name and the plan tier from /me/plan in the account card, with this month\'s usage', async () => {
    setViewport(1280)
    customerShell({}, overviewWith(activePack), planReply(makePlan('PLUS', { PART_TEST: { used: 2 }, PRACTICE: { used: 1, open: 1 } })))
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

  it('shows Free with the Plus upgrade when the plan is FREE, and no upgrade for PREMIUM', async () => {
    setViewport(1280)
    customerShell()
    renderApp('/dashboard')
    await welcome()
    const text = await within(userPanel()).findByText('Free')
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
    await within(userPanel()).findByText('Free')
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

  it('customer "Account actions" menu: Profile, Browse packages, Log out (no admin switch)', async () => {
    setViewport(1280)
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    const trigger = within(userPanel()).getByRole('button', { name: 'Account actions' })
    expect(trigger.textContent).toBe('') // icon only
    const menu = await openAccountActions(user)
    const items = within(menu).getAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual(['Profile', 'Browse packages', 'Log out'])
    expect(within(menu).getByRole('menuitem', { name: 'Profile' })).not.toHaveAttribute('href')
    expect(within(menu).getByRole('menuitem', { name: 'Browse packages' })).toHaveAttribute('href', '/packages')
    expect(within(menu).queryAllByRole('menuitemradio')).toHaveLength(0)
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
      'Browse packages',
      'Admin',
      'Log out',
    ])
    expect(within(menu).getByRole('menuitem', { name: 'Admin' })).toHaveAttribute('href', '/admin')
  })

  it('Browse packages goes straight to the pricing page, which marks the current plan', async () => {
    setViewport(1280)
    customerShell()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard')
    await welcome()
    const menu = await openAccountActions(user)
    await user.click(within(menu).getByRole('menuitem', { name: 'Browse packages' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/packages'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Choose the plan that fits your IELTS journey' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    const free = await screen.findByRole('article', { name: 'Free' })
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
    const dialog = await screen.findByRole('dialog', { name: 'Profile' })
    expect(within(dialog).getByLabelText('Phone')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard')

    await user.type(within(dialog).getByLabelText('Phone'), '12345678')
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })
    await user.click(within(confirm).getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByRole('dialog', { name: 'Profile' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard')

    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    const discard = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })
    await user.click(within(discard).getByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Profile' })).toBeNull())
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
      ['Orders', '/admin/orders'],
      ['Payments', '/admin/payments'],
      ['Question bank', '/admin/question-bank'],
      ['Vocabulary', '/admin/vocabulary'],
      ['Exam sets', '/admin/exam-sets'],
      ['Schedule', '/admin/schedule'],
      ['Packages', '/admin/packages'],
      ['Coupons', '/admin/coupons'],
      ['Messages', '/admin/messages'],
      ['FAQ', '/admin/faq'],
      ['Website settings', '/admin/settings'],
      ['Audit log', '/admin/audit'],
    ])
    expect(within(sideNav()).queryAllByRole('button')).toHaveLength(0) // no coming-soon tabs, no disclosure
  })

  it('admin "Account actions" menu: Profile, Browse packages, Dashboard (customer area), Log out', async () => {
    setViewport(1280)
    adminShell()
    const user = userEvent.setup()
    renderApp('/admin')
    await screen.findByRole('heading', { level: 1, name: 'Overview' }, { timeout: 5000 })
    const menu = await openAccountActions(user)
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual([
      'Profile',
      'Browse packages',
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
    await screen.findByRole('heading', { level: 1, name: 'Profile' })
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
    await screen.findByRole('heading', { level: 1, name: 'Profile' })
    await user.click(menuButton())
    const drawer = await screen.findByRole('dialog', { name: 'Dashboard navigation' })
    await user.click(within(drawer).getByRole('link', { name: 'Home' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'))
    await act(() => router.navigate(-1))
    await screen.findByRole('heading', { level: 1, name: 'Profile' })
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
  let observerCallback: (() => void) | null = null

  function fakeLayout(height: number) {
    boxHeight = height
    observerCallback = null
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          observerCallback = cb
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

  it('moves the tabs that do not fit into the More menu, keeping coming-soon entries disabled', async () => {
    setViewport(1280)
    fakeLayout(200) // 4 tabs + More fit
    customerShell()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await welcome()
    await waitFor(() => expect(visibleTabs()).toEqual(['Home', 'My schedule', 'Library', 'Vocabulary']))
    expect(moreButton()).toHaveAttribute('aria-haspopup', 'menu')
    expect(moreButton()).toHaveAttribute('aria-expanded', 'false')

    await user.click(moreButton())
    const menu = await screen.findByRole('menu', { name: 'More' })
    expect(moreButton()).toHaveAttribute('aria-expanded', 'true')
    const items = within(menu).getAllByRole('menuitem')
    expect(items.map((i) => i.querySelector('.menu__label')?.textContent)).toEqual(['Progress', 'Help', 'Settings'])
    const helpItem = items.find((item) => item.querySelector('.menu__label')?.textContent === 'Help')!
    const progressItem = items.find((item) => item.querySelector('.menu__label')?.textContent === 'Progress')!
    expect(helpItem).toHaveAttribute('href', '/dashboard/help')
    expect(progressItem).toHaveAttribute('href', '/dashboard/progress')
    items.filter((item) => item !== helpItem && item !== progressItem).forEach((i) => {
      expect(i).toHaveAttribute('aria-disabled', 'true')
      expect(i).toHaveTextContent('Coming soon')
      expect(i.tagName).not.toBe('A')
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
    within(sideNav()).getByRole('link', { name: /^Vocabulary/ }).focus()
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
      'Vocabulary',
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
    const coupons = within(menu).getByRole('menuitem', { name: 'Coupons' })
    expect(coupons).toHaveAttribute('href', '/admin/coupons')
    await user.click(coupons)
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/coupons'))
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
    act(() => observerCallback?.())
    await waitFor(() => expect(visibleTabs()).toHaveLength(7))
    expect(within(sideNav()).queryByRole('button', { name: 'More' })).toBeNull()
  })
})
