import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie } from '../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../test/helpers'
import { renderApp } from '../test/renderApp'
import { resetThrottlesForTests } from '../features/auth/throttle'

/** Where the theme control lives: public/auth headers and the signed-in mini footer. */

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
const root = document.documentElement

function signedIn() {
  mockServer({ [SESSION]: { body: { data: makeUser() } }, 'GET /api/v1/account/overview': overview })
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  window.localStorage.clear()
  root.removeAttribute('data-theme')
  root.removeAttribute('data-theme-mode')
})
afterEach(() => {
  vi.unstubAllGlobals()
  resetViewport()
})

const themeButton = (scope: HTMLElement) => within(scope).getByRole('button', { name: /^Theme:/ })

describe('theme toggle placement: public site', () => {
  it('is in the header actions, not in the info bar or the footer', async () => {
    mockServer({ [SESSION]: { body: { data: null } } })
    renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    const actions = document.querySelector<HTMLElement>('header.hdr .hdr__right')!
    expect(themeButton(actions)).toHaveAccessibleName('Theme: Auto. Switch to Light')
    expect(within(document.body).queryByRole('radiogroup')).toBeNull()
    const infobar = document.querySelector<HTMLElement>('.infobar')!
    expect(within(infobar).queryByRole('button', { name: /^Theme:/ })).toBeNull()
    expect(within(screen.getByRole('contentinfo')).queryByRole('button', { name: /^Theme:/ })).toBeNull()
  })

  it('the header button cycles the theme on each press; Auto shows the sun-moon icon', async () => {
    mockServer({ [SESSION]: { body: { data: null } } })
    const user = userEvent.setup()
    renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    const header = document.querySelector<HTMLElement>('header.hdr')!
    expect(themeButton(header).querySelector('svg')).toHaveClass('lucide-sun-moon')
    await user.click(themeButton(header))
    expect(root).toHaveAttribute('data-theme-mode', 'light')
    await user.click(themeButton(header))
    expect(root).toHaveAttribute('data-theme-mode', 'dark')
    expect(themeButton(header)).toHaveAccessibleName('Theme: Dark. Switch to Auto')
    await user.click(themeButton(header))
    await waitFor(() => expect(root).toHaveAttribute('data-theme-mode', 'system'))
  })
})

// Sign in / sign up are a dialog now (ADR-014); reset password is a remaining AuthLayout page.
const RESET_URL = '/reset-password?token=tok&email=ann%40example.test'

describe('theme toggle placement: auth layout', () => {
  it('the header holds the logo link, then the language and theme buttons; the form heading is inside main', async () => {
    mockServer({ [SESSION]: { body: { data: null } } })
    renderApp(RESET_URL)
    const heading = await screen.findByRole('heading', { level: 1, name: 'Choose a new password' })
    const header = document.querySelector<HTMLElement>('header.authl__bar')!
    const logo = header.querySelector<HTMLAnchorElement>('a.brand')!
    expect(logo).toHaveAttribute('href', '/')
    const lang = within(header).getByRole('button', { name: /Language/ })
    const theme = themeButton(header)
    const order = [logo, lang, theme]
    order.slice(1).forEach((el, i) => expect(order[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy())
    const main = screen.getByRole('main')
    expect(main).toHaveAttribute('id', 'main')
    expect(main).toContainElement(heading)
    expect(within(main).queryByRole('button', { name: /^Theme:/ })).toBeNull()
    // The legal links were removed from the auth layout (76c3a7e).
    expect(within(main).queryByRole('link', { name: 'Terms' })).toBeNull()
  })

  it('the header theme button changes the theme', async () => {
    mockServer({ [SESSION]: { body: { data: null } } })
    const user = userEvent.setup()
    renderApp(RESET_URL)
    await screen.findByRole('heading', { level: 1, name: 'Choose a new password' })
    await user.click(themeButton(document.querySelector<HTMLElement>('header.authl__bar')!))
    expect(root).toHaveAttribute('data-theme-mode', 'light')
  })

  it('shows no decorative panel or tagline at 1280px', async () => {
    setViewport(1280)
    mockServer({
      [SESSION]: { body: { data: null } },
      'GET /api/v1/settings/public': { body: { data: { site_name: 'Test Site', site_tagline: 'A tagline' } } },
    })
    renderApp(RESET_URL)
    await screen.findByRole('heading', { level: 1, name: 'Choose a new password' })
    await screen.findByAltText('Test Site') // settings loaded, so the tagline would be available
    expect(document.querySelector('aside')).toBeNull()
    // only the header and main sit in the layout
    expect([...document.querySelector('.authl')!.children].map((c) => c.tagName)).toEqual(['HEADER', 'MAIN'])
    expect(screen.queryByText('A tagline')).toBeNull()
  })
})

describe('theme toggle placement: dashboard', () => {
  const sidebar = () => document.querySelector<HTMLElement>('.dash__sidebar')!
  const main = () => screen.getByRole('main')

  it('is in the mini footer at >=1280, not in the rail top, sidebar or main', async () => {
    setViewport(1280)
    signedIn()
    renderApp('/dashboard')
    await screen.findByRole('heading', { level: 1, name: 'Hi Ann' })
    const rail = screen.getByRole('complementary')
    const top = rail.querySelector<HTMLElement>('.dash__rail-top')!
    const footer = within(rail).getByRole('contentinfo')
    const btn = themeButton(footer)
    expect(btn).toHaveAccessibleName('Theme: Auto. Switch to Light')
    expect(within(footer).getByRole('button', { name: /Language/ })).toBeInTheDocument()
    expect(within(top).queryByRole('button', { name: /Language/ })).toBeNull()
    expect(within(top).queryByRole('button', { name: /^Theme:/ })).toBeNull()
    // exactly one theme control in the shell, and no compact bar at this width
    expect(screen.getAllByRole('button', { name: /^Theme:/ })).toHaveLength(1)
    expect(document.querySelector('.dash__bar')).toBeNull()
    expect(within(sidebar()).queryByRole('button', { name: /^Theme:/ })).toBeNull()
    expect(within(main()).queryByRole('button', { name: /^Theme:/ })).toBeNull()
  })

  it('is in the mini footer of the compact bar layout and changes the theme', async () => {
    setViewport(600)
    signedIn()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await screen.findByRole('heading', { level: 1, name: 'Hi Ann' })
    expect(screen.queryByRole('complementary')).toBeNull()
    const bar = document.querySelector<HTMLElement>('.dash__bar')!
    const footer = screen.getByRole('contentinfo')
    const btn = themeButton(footer)
    expect(within(footer).getByRole('button', { name: /Language/ })).toBeInTheDocument()
    expect(within(bar).queryByRole('button', { name: /Language/ })).toBeNull()
    expect(within(bar).queryByRole('button', { name: /^Theme:/ })).toBeNull()
    expect(screen.getAllByRole('button', { name: /^Theme:/ })).toHaveLength(1)
    expect(btn.textContent).toBe('') // icon only, no visible label
    await user.click(btn)
    expect(root).toHaveAttribute('data-theme-mode', 'light')
    expect(btn).toHaveAccessibleName('Theme: Light. Switch to Dark')
  })

  it('stays in the mini footer on phones (drawer mode), outside the drawer, and works with the keyboard', async () => {
    setViewport(375)
    signedIn()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await screen.findByRole('heading', { level: 1, name: 'Hi Ann' })
    const footer = screen.getByRole('contentinfo')
    const button = themeButton(footer)
    button.focus()
    await user.keyboard('{Enter}')
    expect(root).toHaveAttribute('data-theme-mode', 'light')
    await user.keyboard(' ')
    expect(root).toHaveAttribute('data-theme-mode', 'dark')
    expect(within(sidebar()).queryByRole('button', { name: /^Theme:/ })).toBeNull()
    expect(within(document.querySelector<HTMLElement>('.dash__bar')!).queryByRole('button', { name: /^Theme:/ })).toBeNull()
  })

  it.each([1280, 800, 375])('offers no theme items in the account actions menu at %ipx', async (width) => {
    setViewport(width)
    signedIn()
    const user = userEvent.setup()
    renderApp('/dashboard')
    await screen.findByRole('heading', { level: 1, name: 'Hi Ann' })
    if (width < 744) await user.click(screen.getByRole('button', { name: 'Open navigation' }))
    await user.click(within(sidebar()).getByRole('button', { name: 'Account actions' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).queryByRole('menuitemradio')).toBeNull()
    expect(within(menu).queryByRole('menuitem', { name: /theme/i })).toBeNull()
  })
})
