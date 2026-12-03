import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeUser } from '../test/authHelpers'
import { mockApi, renderApp } from '../test/renderApp'

/** Header nav restructure: five tabs (no About; it stays in the footer), Library drop-down and Courses as "Coming soon", Sign In / Sign Up labels. */

const settings = { '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } }
const signedIn = (role = 'CUSTOMER') => ({ ...settings, '/api/v1/auth/session': { body: { data: makeUser({ role }) } } })

const LIBRARY_EN = ['Listening', 'Reading', 'Writing', 'Speaking', 'Full test']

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
  await screen.findByRole('heading', { level: 1, name: /^(About|Giới thiệu)/ })
  return utils
}

afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('Header tabs: order', () => {
  it('guests see Home, Library, Courses, Pricing, Contact in that order (no About)', async () => {
    await aboutPage()
    await within(actions()).findByRole('link', { name: 'Sign In' })
    expect(tabLabels()).toEqual(['Home', 'Library', 'Courses', 'Pricing', 'Contact'])
  })

  it('signed-in customers see Dashboard first (linking to /dashboard) instead of Home', async () => {
    await aboutPage(signedIn())
    await within(actions()).findByRole('button', { name: 'Ann, account menu' })
    expect(tabLabels()).toEqual(['Dashboard', 'Library', 'Courses', 'Pricing', 'Contact'])
    expect(within(mainNavEl()).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard')
    expect(within(mainNavEl()).queryByRole('link', { name: 'Home' })).toBeNull()
  })

  it('signed-in admins see Admin first (linking to /admin)', async () => {
    await aboutPage(signedIn('ADMIN'))
    await waitFor(() => expect(tabLabels()[0]).toBe('Admin'))
    expect(tabLabels()).toEqual(['Admin', 'Library', 'Courses', 'Pricing', 'Contact'])
    expect(within(mainNavEl()).getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin')
  })

  it('the tabs are translated in Vietnamese, in the same order', async () => {
    window.localStorage.setItem('locale', 'vi')
    await aboutPage()
    await within(actions()).findByRole('link', { name: 'Đăng nhập' })
    const labels = tabLabels()
    expect(labels).toHaveLength(5)
    expect(labels[0]).toBe('Trang chủ')
    expect(labels[3]).toBe('Bảng giá')
    expect(labels[4]).toBe('Liên hệ')
    expect(labels).not.toContain('Giới thiệu')
    expect(labels).not.toContain('Library')
    expect(labels).not.toContain('Courses')
  })
})

describe('Header tabs: Library drop-down', () => {
  it('opens a menu with a working Listening link and four disabled "Coming soon" items that do not navigate', async () => {
    const user = userEvent.setup()
    const { router } = await aboutPage()
    const trigger = within(mainNavEl()).getByRole('button', { name: 'Library' })
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger.querySelector('svg.hdr__chevron')).toHaveAttribute('aria-hidden', 'true')

    await user.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const menu = await screen.findByRole('menu', { name: 'Library' })
    const items = within(menu).getAllByRole('menuitem')
    expect(items).toHaveLength(5)
    expect(items[0]).toHaveTextContent('Listening')
    expect(items[0]).toHaveAttribute('href', '/dashboard/exams')
    expect(items[0]).not.toHaveAttribute('aria-disabled')
    expect(items[0]).not.toHaveTextContent('Coming soon')
    items.slice(1).forEach((item, i) => {
      expect(item).toHaveAttribute('aria-disabled', 'true')
      expect(item).toHaveTextContent(LIBRARY_EN[i + 1])
      expect(item).toHaveTextContent('Coming soon')
      expect(item.tagName).not.toBe('A')
      expect(item).not.toHaveAttribute('href')
    })

    for (const item of items.slice(1)) await user.click(item)
    expect(router.state.location.pathname).toBe('/about')
  })

  it('works with the keyboard: Enter on an item does nothing, Escape closes and refocuses the trigger', async () => {
    const user = userEvent.setup()
    const { router } = await aboutPage()
    const trigger = within(mainNavEl()).getByRole('button', { name: 'Library' })
    trigger.focus()
    await user.keyboard('{ArrowDown}')
    const menu = await screen.findByRole('menu', { name: 'Library' })
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    // The disabled items are still reachable (focusableDisabled), so keyboard and screen reader
    // users can discover them: opening with ArrowDown focuses "Listening" (a link).
    const items = within(menu).getAllByRole('menuitem')
    await waitFor(() => expect(items[0]).toHaveFocus())
    expect(items[0]).toHaveTextContent('Listening')
    await user.keyboard('{ArrowDown}')
    expect(items[1]).toHaveFocus()
    expect(items[1]).toHaveAttribute('aria-disabled', 'true')
    await user.keyboard('{Enter}')
    expect(router.state.location.pathname).toBe('/about')
    expect(screen.getByRole('menu', { name: 'Library' })).toBeInTheDocument()
    expect(items[1]).toHaveFocus()
    await user.keyboard(' ')
    expect(router.state.location.pathname).toBe('/about')
    expect(items[1]).toHaveFocus()
    await user.keyboard('{End}')
    expect(items[4]).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(items[0]).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('Header tabs: Courses', () => {
  it('is an aria-disabled button described as "Coming soon" that does not navigate on click or Enter', async () => {
    const user = userEvent.setup()
    const { router } = await aboutPage()
    const courses = within(mainNavEl()).getByRole('button', { name: 'Courses' })
    expect(courses).toHaveAttribute('aria-disabled', 'true')
    expect(courses).not.toHaveAttribute('href')
    expect(courses).toHaveAccessibleDescription('Coming soon')
    // Still focusable, so keyboard users can discover it.
    expect(courses).not.toHaveAttribute('disabled')
    await user.click(courses)
    expect(router.state.location.pathname).toBe('/about')
    courses.focus()
    await user.keyboard('{Enter}')
    await user.keyboard(' ')
    expect(router.state.location.pathname).toBe('/about')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('has a visual "Coming soon" tip next to it that is hidden from assistive technology', async () => {
    await aboutPage()
    const courses = within(mainNavEl()).getByRole('button', { name: 'Courses' })
    const tip = courses.parentElement!.querySelector('.hdr__soon-tip')
    expect(tip).toHaveTextContent('Coming soon')
    expect(tip).toHaveAttribute('aria-hidden', 'true')
    // The description comes from the shared hidden text only, so it is announced once.
    expect(courses).toHaveAccessibleName('Courses')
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

  it('guests: Home, a Library group (Listening link plus four disabled items), disabled Courses, then Pricing, Contact', async () => {
    const user = userEvent.setup()
    const { router } = await aboutPage()
    const menu = await openMenu(user)
    const list = menu.querySelector<HTMLElement>('.mmenu__list')!
    const entries = Array.from(list.querySelectorAll(':scope > li')).map(
      (li) => (li.querySelector(':scope > a, :scope > button, :scope > p') as HTMLElement).firstChild?.textContent?.trim(),
    )
    expect(entries).toEqual(['Home', 'Library', 'Courses', 'Pricing', 'Contact'])

    const group = within(list).getByRole('list', { name: 'Library' })
    expect(within(group).getByRole('link', { name: 'Listening' })).toHaveAttribute('href', '/dashboard/exams')
    const libItems = within(group).getAllByRole('button')
    expect(libItems).toHaveLength(4)
    libItems.forEach((b, i) => {
      expect(b).toHaveAttribute('aria-disabled', 'true')
      expect(b).toHaveAccessibleName(LIBRARY_EN[i + 1])
      expect(b).toHaveAccessibleDescription('Coming soon')
    })
    const courses = within(list).getByRole('button', { name: 'Courses' })
    expect(courses).toHaveAttribute('aria-disabled', 'true')
    expect(courses).toHaveAccessibleDescription('Coming soon')

    expect(within(list).getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/packages')
    expect(within(list).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')

    // The disabled entries do nothing and leave the menu open.
    await user.click(courses)
    await user.click(libItems[0])
    expect(router.state.location.pathname).toBe('/about')
    expect(screen.getByRole('dialog')).toBeInTheDocument()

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
    expect(within(navList).getByRole('list', { name: 'Library' })).toBeInTheDocument()
    expect(within(navList).getByRole('button', { name: 'Courses' })).toHaveAttribute('aria-disabled', 'true')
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
  it('has a decorative chevron and toggles aria-expanded', async () => {
    const user = userEvent.setup()
    await aboutPage()
    const trigger = within(actions()).getByRole('button', { name: 'EN – Language: English' })
    expect(trigger.querySelector('svg.langsw__chevron')).toHaveAttribute('aria-hidden', 'true')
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
