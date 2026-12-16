import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeUser } from '../test/authHelpers'
import { mockApi, renderApp } from '../test/renderApp'

/** Header nav: Home (or the signed-in landing), Pricing and Contact (no About, Library or Courses), Sign In / Sign Up labels. */

const settings = { '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } }
const signedIn = (role = 'CUSTOMER') => ({ ...settings, '/api/v1/auth/session': { body: { data: makeUser({ role }) } } })

const header = () => document.querySelector<HTMLElement>('header.hdr')!
const mainNavEl = () => within(header()).getByRole('navigation', { name: /^(Main|Điều hướng chính)/ })
/** Visible label of each top-level tab, in DOM order. */
const tabLabels = () =>
  Array.from(mainNavEl().querySelectorAll(':scope > ul > li')).map((li) =>
    li.querySelector('a, button')!.textContent?.trim(),
  )
/** Header actions (language, theme, Sign In / Sign Up or the account menu). */
const actions = () => header().querySelector<HTMLElement>('.hdr__right')!

async function aboutPage(routes: Parameters<typeof mockApi>[0] = settings) {
  mockApi(routes)
  const utils = renderApp('/about')
  await screen.findByRole('heading', { level: 1, name: /^(About|Về chúng tôi)/ })
  return utils
}

afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('Header tabs: order', () => {
  it('guests see one tab per home panel, then Pricing (no About or Courses; no FAQ tab without FAQs)', async () => {
    await aboutPage()
    await within(actions()).findByRole('link', { name: 'Sign In' })
    expect(tabLabels()).toEqual(['Home', 'Library', 'Practice', 'Commitments', 'Contact', 'Pricing'])
    expect(within(mainNavEl()).getByRole('link', { name: 'Library' })).toHaveAttribute('href', '/#library')
    expect(within(mainNavEl()).getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '/#get-advice')
    expect(within(mainNavEl()).queryByRole('button', { name: 'Courses' })).toBeNull()
  })

  it('signed-in customers see Dashboard first (linking to /dashboard) instead of Home', async () => {
    await aboutPage(signedIn())
    await within(actions()).findByRole('button', { name: 'Ann, account menu' })
    expect(tabLabels()).toEqual(['Dashboard', 'Pricing', 'Contact'])
    expect(within(mainNavEl()).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard')
    expect(within(mainNavEl()).queryByRole('link', { name: 'Home' })).toBeNull()
  })

  it('signed-in admins see Admin first (linking to /admin)', async () => {
    await aboutPage(signedIn('ADMIN'))
    await waitFor(() => expect(tabLabels()[0]).toBe('Admin'))
    expect(tabLabels()).toEqual(['Admin', 'Pricing', 'Contact'])
    expect(within(mainNavEl()).getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin')
  })

  it('the tabs are translated in Vietnamese, in the same order', async () => {
    window.localStorage.setItem('locale', 'vi')
    await aboutPage()
    await within(actions()).findByRole('link', { name: 'Đăng nhập' })
    expect(tabLabels()).toEqual(['Trang chủ', 'Thư viện', 'Luyện tập', 'Cam kết', 'Liên hệ', 'Bảng giá'])
  })
})

describe('Header tabs: Pricing', () => {
  it('links to /packages and navigates there, becoming the current tab', async () => {
    mockApi({
      ...settings,
      '/api/v1/packages': { body: { data: [], links: {}, meta: { current_page: 1, per_page: 12, total: 0, last_page: 1 } } },
    })
    const user = userEvent.setup()
    const { router } = renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    const pricing = within(mainNavEl()).getByRole('link', { name: 'Pricing' })
    expect(pricing).toHaveAttribute('href', '/packages')
    expect(pricing).not.toHaveAttribute('aria-current')
    await user.click(pricing)
    await waitFor(() => expect(router.state.location.pathname).toBe('/packages'))
    await waitFor(() => expect(within(mainNavEl()).getByRole('link', { name: 'Pricing' })).toHaveAttribute('aria-current', 'page'))
    expect(within(mainNavEl()).getByRole('link', { name: 'Contact' })).not.toHaveAttribute('aria-current')
  })
})

describe('Header mobile menu entries', () => {
  const openMenu = async (user: ReturnType<typeof userEvent.setup>, name = 'Open menu') => {
    await user.click(screen.getByRole('button', { name }))
    return screen.getByRole('dialog')
  }

  it('guests: the panel entries and Pricing, with no Library group or Courses entry', async () => {
    const user = userEvent.setup()
    await aboutPage()
    const menu = await openMenu(user)
    const list = menu.querySelector<HTMLElement>('.mmenu__list')!
    const entries = Array.from(list.querySelectorAll(':scope > li')).map(
      (li) => (li.querySelector(':scope > a, :scope > button, :scope > p') as HTMLElement).firstChild?.textContent?.trim(),
    )
    expect(entries).toEqual(['Home', 'Library', 'Practice', 'Commitments', 'Contact', 'Pricing'])
    expect(within(list).queryByRole('list', { name: 'Library' })).toBeNull()
    expect(within(list).queryByRole('button', { name: 'Courses' })).toBeNull()
    expect(within(list).getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/packages')
    expect(within(list).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/#top')

    // Sign In / Sign Up open the auth dialog over the current page.
    expect(within(menu).getByRole('link', { name: 'Sign In' })).toHaveAttribute('href', '/about?auth=login')
    expect(within(menu).getByRole('link', { name: 'Sign Up' })).toHaveAttribute('href', '/about?auth=register')
  })

  it('signed in: the landing tab is not repeated in the nav list (it is in the account block)', async () => {
    const user = userEvent.setup()
    await aboutPage(signedIn())
    await within(actions()).findByRole('button', { name: 'Ann, account menu' })
    const menu = await openMenu(user)
    const [navList] = menu.querySelectorAll<HTMLElement>('.mmenu__list')
    expect(within(navList).queryByRole('link', { name: 'Dashboard' })).toBeNull()
    expect(within(navList).queryByRole('link', { name: 'Home' })).toBeNull()
    expect(within(navList).getByRole('link', { name: 'Pricing' })).toBeInTheDocument()
    // No Orders entry in the signed-in block of the mobile menu.
    expect(within(menu).queryByRole('link', { name: 'Orders' })).toBeNull()
    expect(within(menu).getAllByRole('link', { name: 'Dashboard' })).toHaveLength(1)
  })

  it('Vietnamese: Đăng nhập / Đăng ký in the mobile menu', async () => {
    window.localStorage.setItem('locale', 'vi')
    const user = userEvent.setup()
    await aboutPage()
    const menu = await openMenu(user, 'Mở menu')
    expect(within(menu).getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/about?auth=login')
    expect(within(menu).getByRole('link', { name: 'Đăng ký' })).toHaveAttribute('href', '/about?auth=register')
    expect(within(menu).queryByRole('link', { name: 'Sign In' })).toBeNull()
  })
})

describe('Language button', () => {
  it('has no chevron and toggles aria-expanded', async () => {
    const user = userEvent.setup()
    await aboutPage()
    const trigger = within(actions()).getByRole('button', { name: 'EN – Language: English' })
    expect(trigger.querySelector('svg.langsw__chevron')).toBeNull()
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await user.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByRole('menu')).toBeInTheDocument()
    await user.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('Sign In / Sign Up labels', () => {
  it('header reads Sign In / Sign Up in English and Đăng nhập / Đăng ký in Vietnamese', async () => {
    await aboutPage()
    const bar = actions()
    expect(await within(bar).findByRole('link', { name: 'Sign In' })).toHaveAttribute('href', '/about?auth=login')
    expect(within(bar).getByRole('link', { name: 'Sign Up' })).toHaveAttribute('href', '/about?auth=register')
    expect(within(bar).queryByRole('link', { name: /^(Log in|Register)$/ })).toBeNull()

    const user = userEvent.setup()
    await user.click(within(bar).getByRole('button', { name: 'EN – Language: English' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Tiếng Việt' }))
    expect(await within(actions()).findByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/about?auth=login')
    expect(within(actions()).getByRole('link', { name: 'Đăng ký' })).toHaveAttribute('href', '/about?auth=register')
  })

  it('login dialog: title and submit read Sign In, the cross-link reads Sign Up', async () => {
    mockApi(settings)
    renderApp('/?auth=login')
    const dialog = await screen.findByRole('dialog', { name: 'Sign In' })
    expect(within(dialog).getByRole('heading', { level: 2, name: 'Sign In' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Sign In' })).toHaveAttribute('type', 'submit')
    // The cross-link switches the dialog step (a button, not a page link).
    expect(within(dialog).getByRole('button', { name: 'Sign Up' })).toHaveAttribute('type', 'button')
  })

  it('register dialog: title and submit read Sign Up, the cross-link reads Sign In', async () => {
    mockApi(settings)
    renderApp('/?auth=register')
    const dialog = await screen.findByRole('dialog', { name: 'Sign Up' })
    expect(within(dialog).getByRole('heading', { level: 2, name: 'Sign Up' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Sign Up' })).toHaveAttribute('type', 'submit')
    expect(within(dialog).getByRole('button', { name: 'Sign In' })).toHaveAttribute('type', 'button')
  })

  it('login dialog in Vietnamese: title and submit read Đăng nhập', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockApi(settings)
    renderApp('/?auth=login')
    const dialog = await screen.findByRole('dialog', { name: 'Đăng nhập' })
    expect(within(dialog).getByRole('heading', { level: 2, name: 'Đăng nhập' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Đăng nhập' })).toHaveAttribute('type', 'submit')
  })
})

describe('Header account button', () => {
  it('keeps the avatar and the first name side by side in one row (same flex row, name truncates)', async () => {
    await aboutPage(signedIn())
    const trigger = await within(actions()).findByRole('button', { name: 'Ann, account menu' })
    const row = trigger.querySelector<HTMLElement>('.btn__label')!
    const avatar = row.querySelector('.avatar')
    const name = row.querySelector('.usermenu__name')
    expect(avatar).not.toBeNull()
    expect(name).toHaveTextContent('Ann')
    // Direct siblings in the button's label row, which the CSS lays out as a non-wrapping flex row.
    expect(avatar!.parentElement).toBe(row)
    expect(name!.parentElement).toBe(row)
  })
})
