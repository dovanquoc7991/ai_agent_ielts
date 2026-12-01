import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BannerConfig } from '../config/banner'
import { makeUser, mockServer, setXsrfCookie } from '../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../test/helpers'
import { renderApp } from '../test/renderApp'
import { resetThrottlesForTests } from '../features/auth/throttle'

/** Public info bar (the full-width promotion strip above the header) and the site logo (Brand). */

const banner = vi.hoisted(() => ({ value: null as BannerConfig | null }))
vi.mock('../config/banner', () => ({
  get BANNER() {
    return banner.value
  },
}))

const SESSION = 'GET /api/v1/auth/session'
const guest = { [SESSION]: { body: { data: null } } }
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
const LOGO_URL = 'https://cdn.example.com/storage/logos/admin.png'
const withLogo = { 'GET /api/v1/settings/public': { body: { data: { site_name: 'Logo Site', logo_url: LOGO_URL } } } }

const TEXT = { en: 'Spring sale: 20% off. Use code', vi: 'Khuyến mãi mùa xuân: giảm 20%. Dùng mã' }
const infobar = () => document.querySelector<HTMLElement>('.infobar')
const header = () => document.querySelector<HTMLElement>('header.hdr')!

async function aboutPage() {
  renderApp('/about')
  await screen.findByRole('heading', { level: 1, name: /^(About|Giới thiệu)/ })
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  window.localStorage.clear()
  vi.spyOn(window.navigator, 'language', 'get').mockReturnValue('en-US')
  banner.value = { text: TEXT, code: 'TEST10', href: '/packages' }
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resetViewport()
})

describe('InfoBar placement', () => {
  it('renders on public pages before the header in DOM order, outside it', async () => {
    mockServer(guest)
    await aboutPage()
    const bar = infobar()
    expect(bar).not.toBeNull()
    expect(bar!.compareDocumentPosition(header()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(header()).not.toContainElement(bar)
  })

  it('is a region labelled Advertisement (localized) that holds only the banner: no logo, no site actions', async () => {
    mockServer(guest)
    const user = userEvent.setup()
    await aboutPage()
    const region = screen.getByRole('region', { name: 'Advertisement' })
    expect(region).toBe(infobar())
    await within(header()).findByRole('link', { name: 'Test Site' })
    expect(within(region).queryByRole('img')).toBeNull()
    expect(within(region).queryByRole('button')).toBeNull()
    expect(within(region).getAllByRole('link')).toHaveLength(1)
    await user.click(within(header()).getByRole('button', { name: 'EN – Language: English' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Tiếng Việt' }))
    expect(await screen.findByRole('region', { name: 'Quảng cáo' })).toBe(infobar())
  })

  it('comes before the header in tab order: banner link, then the logo, then the first header tab', async () => {
    mockServer(guest)
    const user = userEvent.setup()
    await aboutPage()
    const bannerLink = within(infobar()!).getByRole('link')
    const logoLink = await within(header()).findByRole('link', { name: 'Test Site' })
    const homeTab = within(header()).getByRole('link', { name: 'Home' })
    const order: Element[] = []
    for (let i = 0; i < 15; i++) {
      await user.tab()
      if (document.activeElement) order.push(document.activeElement)
      if (document.activeElement === homeTab) break
    }
    expect(order.indexOf(bannerLink)).toBeGreaterThanOrEqual(0)
    expect(order.indexOf(bannerLink)).toBeLessThan(order.indexOf(logoLink))
    expect(order.indexOf(logoLink)).toBeLessThan(order.indexOf(homeTab))
  })

  it('is not rendered on auth layout pages (reset password)', async () => {
    mockServer(guest)
    renderApp('/reset-password?token=tok&email=ann%40example.test')
    await screen.findByRole('heading', { level: 1, name: 'Choose a new password' })
    expect(infobar()).toBeNull()
    expect(screen.queryByRole('region', { name: 'Advertisement' })).toBeNull()
  })

  it('is not rendered on dashboard pages', async () => {
    setViewport(1280)
    mockServer({ [SESSION]: { body: { data: makeUser() } }, 'GET /api/v1/account/overview': overview })
    renderApp('/dashboard')
    await screen.findByRole('heading', { level: 1, name: 'Hi Ann' })
    expect(infobar()).toBeNull()
    expect(screen.queryByRole('region', { name: 'Advertisement' })).toBeNull()
  })
})

describe('Header logo (Brand)', () => {
  it('uses the bundled default logo with the site name as alt, linking to "/", first in the header', async () => {
    mockServer(guest)
    await aboutPage()
    const img = await within(header()).findByRole('img', { name: 'Test Site' })
    expect(img).toHaveAttribute('src', '/brand/logo.svg')
    expect(img.closest('a')).toHaveAttribute('href', '/')
    const inner = header().querySelector('.hdr__inner')!
    expect(inner.firstElementChild).toBe(img.closest('a'))
  })

  it('an admin logo_url public setting overrides the default', async () => {
    mockServer({ ...guest, ...withLogo })
    await aboutPage()
    const img = await within(header()).findByRole('img', { name: 'Logo Site' })
    expect(img).toHaveAttribute('src', LOGO_URL)
  })

  it('Brand on the auth layout uses the same default and override source', async () => {
    mockServer(guest)
    const first = renderApp('/reset-password?token=tok&email=ann%40example.test')
    await screen.findByRole('heading', { level: 1, name: 'Choose a new password' })
    expect(await screen.findByRole('img', { name: 'Test Site' })).toHaveAttribute('src', '/brand/logo.svg')
    first.unmount()

    mockServer({ ...guest, ...withLogo })
    renderApp('/reset-password?token=tok&email=ann%40example.test')
    await screen.findByRole('heading', { level: 1, name: 'Choose a new password' })
    const img = await screen.findByRole('img', { name: 'Logo Site' })
    expect(img).toHaveAttribute('src', LOGO_URL)
    expect(img.closest('a')).toHaveAttribute('href', '/')
  })

  it('Brand on the dashboard uses the same default and override source', async () => {
    setViewport(1280)
    const signedIn = { [SESSION]: { body: { data: makeUser() } }, 'GET /api/v1/account/overview': overview }
    mockServer(signedIn)
    const first = renderApp('/dashboard')
    await screen.findByRole('heading', { level: 1, name: 'Hi Ann' })
    // At >=1280 the logo sits at the top of the sidebar (there is no top header or compact bar).
    const top = () => document.querySelector<HTMLElement>('.dash__sidebar .dash__sidebar-top')!
    expect(document.querySelector('.dash__bar')).toBeNull()
    expect(await within(top()).findByRole('img', { name: 'Test Site' })).toHaveAttribute('src', '/brand/logo.svg')
    first.unmount()

    mockServer({ ...signedIn, ...withLogo })
    renderApp('/dashboard')
    await screen.findByRole('heading', { level: 1, name: 'Hi Ann' })
    const img = await within(top()).findByRole('img', { name: 'Logo Site' })
    expect(img).toHaveAttribute('src', LOGO_URL)
    expect(img.closest('a')).toHaveAttribute('href', '/')
  })
})

describe('InfoBar banner', () => {
  it('shows the English text and the coupon code as text (no image)', async () => {
    mockServer(guest)
    await aboutPage()
    const bar = infobar()!
    expect(within(bar).getByText(TEXT.en)).toHaveClass('infobar__text')
    expect(within(bar).getByText('TEST10')).toHaveClass('infobar__code')
    expect(within(bar).getByRole('link')).toHaveAccessibleName(`${TEXT.en} TEST10`)
    expect(bar.querySelector('img')).toBeNull()
  })

  it('uses the Vietnamese text and region label in vi', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer(guest)
    await aboutPage()
    const region = screen.getByRole('region', { name: 'Quảng cáo' })
    expect(within(region).getByText(TEXT.vi)).toBeInTheDocument()
  })

  it('switches the text live when the language changes', async () => {
    mockServer(guest)
    const user = userEvent.setup()
    await aboutPage()
    await user.click(within(header()).getByRole('button', { name: 'EN – Language: English' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Tiếng Việt' }))
    const region = await screen.findByRole('region', { name: 'Quảng cáo' })
    expect(within(region).getByText(TEXT.vi)).toBeInTheDocument()
    expect(within(region).queryByText(TEXT.en)).toBeNull()
  })

  it('omits the code chip when no code is configured', async () => {
    banner.value = { text: TEXT, href: '/packages' }
    mockServer(guest)
    await aboutPage()
    expect(infobar()!.querySelector('.infobar__code')).toBeNull()
    expect(within(infobar()!).getByRole('link')).toHaveAccessibleName(TEXT.en)
  })

  it('an internal href makes the whole strip a router link that navigates in the app', async () => {
    mockServer({ ...guest, 'GET /api/v1/packages': { body: { data: [], links: {}, meta: { current_page: 1, per_page: 12, total: 0, last_page: 1 } } } })
    const user = userEvent.setup()
    const { router } = renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    const link = within(infobar()!).getByRole('link')
    expect(link).toHaveClass('infobar__banner')
    expect(link).toHaveAttribute('href', '/packages')
    expect(link).not.toHaveAttribute('target')
    expect(link).not.toHaveAttribute('rel')
    expect(within(link).queryByText('(opens in new tab)')).toBeNull()
    await user.click(link)
    await waitFor(() => expect(router.state.location.pathname).toBe('/packages'))
  })

  it.each(['https://ads.example.com/x', 'http://ads.example.com/x'])(
    'an external %s href opens in a new tab with rel noopener noreferrer and hidden text',
    async (href) => {
      banner.value = { text: TEXT, code: 'TEST10', href }
      mockServer(guest)
      await aboutPage()
      const link = within(infobar()!).getByRole('link')
      expect(link).toHaveAttribute('href', href)
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      const hint = within(link).getByText('(opens in new tab)')
      expect(hint).toHaveClass('visually-hidden')
      expect(link).toHaveAccessibleName(`${TEXT.en} TEST10 (opens in new tab)`)
    },
  )

  it('the hidden new-tab text is localized in vi', async () => {
    banner.value = { text: TEXT, href: 'https://ads.example.com/x' }
    window.localStorage.setItem('locale', 'vi')
    mockServer(guest)
    await aboutPage()
    const link = within(screen.getByRole('region', { name: 'Quảng cáo' })).getByRole('link')
    expect(within(link).getByText('(mở trong thẻ mới)')).toHaveClass('visually-hidden')
  })

  it('without an href the text is not wrapped in a link', async () => {
    banner.value = { text: TEXT, code: 'TEST10' }
    mockServer(guest)
    await aboutPage()
    const region = screen.getByRole('region', { name: 'Advertisement' })
    expect(within(region).getByText(TEXT.en)).toBeInTheDocument()
    expect(within(region).queryByRole('link')).toBeNull()
  })

  it('is not rendered when the config is null; the header logo remains', async () => {
    banner.value = null
    mockServer(guest)
    await aboutPage()
    expect(infobar()).toBeNull()
    expect(screen.queryByRole('region', { name: 'Advertisement' })).toBeNull()
    expect(await within(header()).findByRole('img', { name: 'Test Site' })).toBeInTheDocument()
  })
})

describe('default banner config', () => {
  it('is the replaceable dummy discount promotion with en and vi text and the SPRING20 code', async () => {
    const real = await vi.importActual<typeof import('../config/banner')>('../config/banner')
    expect(real.BANNER).not.toBeNull()
    expect(real.BANNER!.text.en).toMatch(/20% off/)
    expect(real.BANNER!.text.vi).toMatch(/20%/)
    expect(real.BANNER!.code).toBe('SPRING20')
    expect(real.BANNER!.href).toBe('/packages')
  })
})
