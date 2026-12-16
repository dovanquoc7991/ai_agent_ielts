import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie } from '../test/authHelpers'
import { polyfillDialog } from '../test/helpers'
import { renderApp } from '../test/renderApp'
import { resetThrottlesForTests } from '../features/auth/throttle'

/** UI language: resolution, LanguageSwitcher, persistence, account sync and localized validation. */

const SESSION = 'GET /api/v1/auth/session'
const guest = { [SESSION]: { body: { data: null } } }
const serverError = { status: 500, body: { message: 'Server error', code: 'server_error', request_id: 'req-i18n-0001' } }

const headerNavLinks = () =>
  within(document.querySelector<HTMLElement>('header.hdr nav')!)
    .getAllByRole('link')
    .map((a) => a.textContent)

function stubBrowserLanguage(lang: string) {
  vi.spyOn(window.navigator, 'language', 'get').mockReturnValue(lang)
}

async function chooseLanguage(user: ReturnType<typeof userEvent.setup>, current: RegExp, endonym: string) {
  await user.click(screen.getByRole('button', { name: current }))
  await user.click(await screen.findByRole('menuitemradio', { name: endonym }))
}

/** The page under the modal dialog is inert: change the language the way another tab does. */
function switchLocaleFromAnotherTab(locale: string) {
  window.localStorage.setItem('locale', locale)
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'locale', newValue: locale }))
  })
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  window.localStorage.clear()
  document.documentElement.lang = ''
  stubBrowserLanguage('en-US')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('locale resolution', () => {
  it('defaults to English for a non-Vietnamese browser', async () => {
    stubBrowserLanguage('fr-FR')
    mockServer(guest)
    renderApp('/about')
    await screen.findByRole('link', { name: 'Sign In' })
    expect(headerNavLinks()).toEqual(['Home', 'Library', 'Practice', 'Commitments', 'Contact', 'Pricing'])
    expect(document.documentElement.lang).toBe('en')
  })

  it('uses Vietnamese when navigator.language starts with "vi"', async () => {
    stubBrowserLanguage('vi-VN')
    mockServer(guest)
    renderApp('/about')
    expect(await screen.findByRole('link', { name: 'Đăng nhập' })).toBeInTheDocument()
    expect(headerNavLinks()[0]).toBe('Trang chủ')
    expect(document.documentElement.lang).toBe('vi')
  })

  it('the account locale wins over the browser language', async () => {
    stubBrowserLanguage('en-US')
    mockServer({ [SESSION]: { body: { data: makeUser({ locale: 'vi' }) } } })
    renderApp('/about')
    await waitFor(() => expect(headerNavLinks()[0]).toBe('Dashboard'))
    expect(document.documentElement.lang).toBe('vi')
  })

  it('an account locale like "vi-VN" is normalized', async () => {
    mockServer({ [SESSION]: { body: { data: makeUser({ locale: 'vi-VN' }) } } })
    renderApp('/about')
    await waitFor(() => expect(headerNavLinks()[0]).toBe('Dashboard'))
  })

  it('a stored explicit choice wins over the account locale and is saved to the account once', async () => {
    stubBrowserLanguage('vi-VN')
    window.localStorage.setItem('locale', 'en')
    const server = mockServer({
      [SESSION]: { body: { data: makeUser({ locale: 'vi' }) } },
      'PATCH /api/v1/me': (_url, init) => ({ body: { data: makeUser(JSON.parse(String(init?.body))) } }),
    })
    renderApp('/about')
    expect(await screen.findByRole('button', { name: 'Ann, account menu' })).toBeInTheDocument()
    expect(headerNavLinks()[0]).toBe('Dashboard')
    expect(document.documentElement.lang).toBe('en')
    await waitFor(() => expect(server.count('PATCH', '/api/v1/me')).toBe(1))
    expect(server.calls.find((c) => c.method === 'PATCH')!.body).toEqual({ locale: 'en' })
    // The reply updates the account (locale "en"): no second save.
    await new Promise((r) => setTimeout(r, 30))
    expect(server.count('PATCH', '/api/v1/me')).toBe(1)
    expect(document.documentElement.lang).toBe('en')
  })

  it('a stored choice that matches the account locale (normalized) is not saved again', async () => {
    window.localStorage.setItem('locale', 'vi')
    const server = mockServer({ [SESSION]: { body: { data: makeUser({ locale: 'vi-VN' }) } } })
    renderApp('/about')
    expect(await screen.findByRole('button', { name: /^Ann,/ })).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 30))
    expect(server.count('PATCH', '/api/v1/me')).toBe(0)
  })

  it('an invalid stored value is ignored', async () => {
    stubBrowserLanguage('vi')
    window.localStorage.setItem('locale', 'fr')
    mockServer(guest)
    renderApp('/about')
    await screen.findByRole('link', { name: 'Đăng nhập' })
    expect(headerNavLinks()[0]).toBe('Trang chủ')
  })
})

describe('LanguageSwitcher', () => {
  it('switching to Vietnamese changes header nav, html lang and persists the choice', async () => {
    mockServer(guest)
    const user = userEvent.setup()
    renderApp('/about')
    await screen.findByRole('link', { name: 'Sign In' })
    const trigger = screen.getByRole('button', { name: 'EN – Language: English' })
    expect(trigger).toHaveTextContent('EN')
    await user.click(trigger)
    const menu = await screen.findByRole('menu')
    const items = within(menu).getAllByRole('menuitemradio')
    expect(items.map((i) => i.querySelector('[lang]')?.getAttribute('lang'))).toEqual(['en', 'vi'])
    expect(within(menu).getByRole('menuitemradio', { name: 'English' })).toHaveAttribute('aria-checked', 'true')
    await user.click(within(menu).getByRole('menuitemradio', { name: 'Tiếng Việt' }))

    expect(headerNavLinks()).toEqual(['Trang chủ', 'Thư viện', 'Luyện tập', 'Cam kết', 'Liên hệ', 'Bảng giá'])
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('vi')
    expect(window.localStorage.getItem('locale')).toBe('vi')
    expect(screen.getByRole('button', { name: 'VI – Ngôn ngữ: Tiếng Việt' })).toHaveTextContent('VI')
  })

  it('works with the keyboard', async () => {
    mockServer(guest)
    const user = userEvent.setup()
    renderApp('/about')
    await screen.findByRole('link', { name: 'Sign In' })
    screen.getByRole('button', { name: 'EN – Language: English' }).focus()
    await user.keyboard('{Enter}')
    const menu = await screen.findByRole('menu')
    const viItem = within(menu).getByRole('menuitemradio', { name: 'Tiếng Việt' })
    for (let i = 0; i < 5 && document.activeElement !== viItem; i++) await user.keyboard('{ArrowDown}')
    expect(viItem).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(headerNavLinks()[0]).toBe('Trang chủ')
    expect(document.documentElement.lang).toBe('vi')
    // Focus returns to the trigger, now labelled in Vietnamese.
    await waitFor(() => expect(screen.getByRole('button', { name: 'VI – Ngôn ngữ: Tiếng Việt' })).toHaveFocus())
  })

  it('the accessible name starts with the visible language code (WCAG 2.5.3)', async () => {
    mockServer(guest)
    const user = userEvent.setup()
    renderApp('/about')
    await screen.findByRole('link', { name: 'Sign In' })
    const trigger = screen.getByRole('button', { name: 'EN – Language: English' })
    expect(trigger.textContent?.trim()).toBe('EN')
    expect(trigger.getAttribute('aria-label')?.startsWith(trigger.textContent!.trim())).toBe(true)
    await chooseLanguage(user, /^EN – Language:/, 'Tiếng Việt')
    const viTrigger = await screen.findByRole('button', { name: 'VI – Ngôn ngữ: Tiếng Việt' })
    expect(viTrigger.getAttribute('aria-label')?.startsWith(viTrigger.textContent!.trim())).toBe(true)
  })

  it('switching back to English restores English text', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer(guest)
    const user = userEvent.setup()
    renderApp('/about')
    await screen.findByRole('link', { name: 'Đăng nhập' })
    await chooseLanguage(user, /^VI – Ngôn ngữ:/, 'English')
    expect(headerNavLinks()[0]).toBe('Home')
    expect(window.localStorage.getItem('locale')).toBe('en')
    expect(document.documentElement.lang).toBe('en')
  })

  it('localizes the overview hero', async () => {
    mockServer({ ...guest, 'GET /api/v1/settings/public': { body: { data: {} } } })
    const user = userEvent.setup()
    renderApp('/')
    expect(
      await screen.findByText('Your online IELTS test room: sit realistic mock tests, see your estimated band and know what to improve next.'),
    ).toBeInTheDocument()
    await chooseLanguage(user, /^EN – Language:/, 'Tiếng Việt')
    expect(
      screen.getByText('Phòng thi IELTS trực tuyến của bạn: làm đề như thi thật, biết band ước tính và biết cần cải thiện điều gì tiếp theo.'),
    ).toBeInTheDocument()
    const hero = screen.getByRole('heading', { level: 1 }).closest('section')!
    expect(within(hero).getByRole('link', { name: 'Xem các Plan' })).toHaveAttribute('href', '/packages')
  })

  it('localizes the sign-in dialog labels, including the close button', async () => {
    mockServer(guest)
    renderApp('/?auth=login')
    const dialog = await screen.findByRole('dialog', { name: 'Sign In' })
    expect(within(dialog).getByLabelText('Password')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument()
    // The page under the modal dialog is inert, so the language changes from another tab here.
    switchLocaleFromAnotherTab('vi')
    expect(await within(dialog).findByRole('heading', { level: 2, name: 'Đăng nhập' })).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Mật khẩu')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Đăng nhập' })).toHaveAttribute('type', 'submit')
    expect(within(dialog).getByRole('button', { name: 'Quên mật khẩu?' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Đóng' })).toBeInTheDocument()
  })

  it('syncs from a storage event (another tab) and ignores unrelated or invalid values', async () => {
    mockServer(guest)
    renderApp('/about')
    await screen.findByRole('link', { name: 'Sign In' })
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'theme', newValue: 'vi' }))
      window.dispatchEvent(new StorageEvent('storage', { key: 'locale', newValue: 'fr' }))
    })
    expect(headerNavLinks()[0]).toBe('Home')
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'locale', newValue: 'vi' }))
    })
    expect(headerNavLinks()[0]).toBe('Trang chủ')
    expect(document.documentElement.lang).toBe('vi')
  })
})

describe('account sync (PATCH /api/v1/me)', () => {
  it('a guest choice is not sent to the server', async () => {
    const server = mockServer(guest)
    const user = userEvent.setup()
    renderApp('/about')
    await screen.findByRole('link', { name: 'Sign In' })
    await chooseLanguage(user, /^EN – Language:/, 'Tiếng Việt')
    expect(headerNavLinks()[0]).toBe('Trang chủ')
    expect(server.count('PATCH', '/api/v1/me')).toBe(0)
  })

  it('a signed-in choice sends PATCH /api/v1/me with {locale}', async () => {
    const server = mockServer({
      [SESSION]: { body: { data: makeUser() } },
      'PATCH /api/v1/me': (_url, init) => ({ body: { data: makeUser(JSON.parse(String(init?.body))) } }),
    })
    const user = userEvent.setup()
    renderApp('/about')
    await screen.findByRole('button', { name: 'Ann, account menu' })
    await chooseLanguage(user, /^EN – Language:/, 'Tiếng Việt')
    await waitFor(() => expect(server.count('PATCH', '/api/v1/me')).toBe(1))
    const patch = server.calls.find((c) => c.method === 'PATCH')!
    expect(patch.path).toBe('/api/v1/me')
    expect(patch.body).toEqual({ locale: 'vi' })
    expect(headerNavLinks()[0]).toBe('Dashboard')
  })

  it('a failing PATCH shows no error toast and keeps the chosen language', async () => {
    const server = mockServer({
      [SESSION]: { body: { data: makeUser() } },
      'PATCH /api/v1/me': serverError,
    })
    const user = userEvent.setup()
    renderApp('/about')
    await screen.findByRole('button', { name: 'Ann, account menu' })
    await chooseLanguage(user, /^EN – Language:/, 'Tiếng Việt')
    await waitFor(() => expect(server.count('PATCH', '/api/v1/me')).toBe(1))
    await new Promise((r) => setTimeout(r, 30))
    expect(document.querySelector('.toasts')?.textContent).toBe('')
    expect(screen.queryByText('req-i18n-0001')).toBeNull()
    expect(headerNavLinks()[0]).toBe('Dashboard')
    expect(document.documentElement.lang).toBe('vi')
    expect(window.localStorage.getItem('locale')).toBe('vi')
    // Still signed in.
    expect(screen.getByRole('button', { name: /^Ann,/ })).toBeInTheDocument()
  })
})

describe('localized auth validation', () => {
  it('shows English messages for an empty login submit by default', async () => {
    mockServer(guest)
    const user = userEvent.setup()
    renderApp('/?auth=login')
    const dialog = await screen.findByRole('dialog', { name: 'Sign In' })
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    expect((await within(dialog).findAllByText('Enter your email address.')).length).toBeGreaterThan(0)
    expect(within(dialog).getAllByText('Enter your password.').length).toBeGreaterThan(0)
    expect(within(dialog).getByText('Please fix the following')).toBeInTheDocument()
  })

  it('shows Vietnamese messages for an empty login submit when the locale is vi', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer(guest)
    const user = userEvent.setup()
    renderApp('/?auth=login')
    const dialog = await screen.findByRole('dialog', { name: 'Đăng nhập' })
    await user.click(within(dialog).getByRole('button', { name: 'Đăng nhập' }))
    expect((await within(dialog).findAllByText('Hãy nhập địa chỉ email của bạn.')).length).toBeGreaterThan(0)
    expect(within(dialog).getAllByText('Hãy nhập mật khẩu của bạn.').length).toBeGreaterThan(0)
    expect(within(dialog).getByText('Vui lòng sửa các lỗi sau')).toBeInTheDocument()
    expect(screen.queryByText('Enter your email address.')).toBeNull()
  })

  it('re-validates visible errors in the new language when the locale changes', async () => {
    mockServer(guest)
    const user = userEvent.setup()
    renderApp('/?auth=login')
    const dialog = await screen.findByRole('dialog', { name: 'Sign In' })
    await user.click(within(dialog).getByRole('button', { name: 'Sign In' }))
    expect((await screen.findAllByText('Enter your email address.')).length).toBeGreaterThan(0)
    switchLocaleFromAnotherTab('vi')
    expect((await screen.findAllByText('Hãy nhập địa chỉ email của bạn.')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Hãy nhập mật khẩu của bạn.').length).toBeGreaterThan(0)
    expect(screen.queryByText('Enter your email address.')).toBeNull()
    expect(screen.queryByText('Enter your password.')).toBeNull()
  })
})

describe('LanguageSwitcher flags', () => {
  // Flags are decorative inline SVGs (aria-hidden) tagged with the locale they stand for.
  const UK = 'en'
  const VN = 'vi'
  const flagOf = (el: Element) => {
    const svg = el.querySelector('svg.flag')
    expect(svg).not.toBeNull()
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('focusable', 'false')
    return svg!.getAttribute('data-locale')
  }

  it('the trigger shows the UK flag for English and the menu items each carry their flag', async () => {
    mockServer(guest)
    const user = userEvent.setup()
    renderApp('/about')
    await screen.findByRole('link', { name: 'Sign In' })
    const trigger = screen.getByRole('button', { name: 'EN – Language: English' })
    expect(trigger.querySelectorAll('svg.flag')).toHaveLength(1)
    expect(flagOf(trigger)).toBe(UK)
    await user.click(trigger)
    const menu = await screen.findByRole('menu')
    expect(flagOf(within(menu).getByRole('menuitemradio', { name: 'English' }))).toBe(UK)
    expect(flagOf(within(menu).getByRole('menuitemradio', { name: 'Tiếng Việt' }))).toBe(VN)
  })

  it('choosing Vietnamese swaps the trigger flag to Vietnam, and back to the UK flag for English', async () => {
    mockServer(guest)
    const user = userEvent.setup()
    renderApp('/about')
    await screen.findByRole('link', { name: 'Sign In' })
    await chooseLanguage(user, /^EN – Language:/, 'Tiếng Việt')
    const viTrigger = await screen.findByRole('button', { name: 'VI – Ngôn ngữ: Tiếng Việt' })
    expect(flagOf(viTrigger)).toBe(VN)
    expect(viTrigger.querySelector('polygon')).not.toBeNull() // the star
    await chooseLanguage(user, /^VI – Ngôn ngữ:/, 'English')
    expect(flagOf(await screen.findByRole('button', { name: 'EN – Language: English' }))).toBe(UK)
  })

  it('flags are circular: a square viewBox clipped to a circle with a ring, each with its own clip id', async () => {
    mockServer(guest)
    const user = userEvent.setup()
    renderApp('/about')
    await screen.findByRole('link', { name: 'Sign In' })
    await user.click(screen.getByRole('button', { name: 'EN – Language: English' }))
    await screen.findByRole('menu')
    const flags = Array.from(document.querySelectorAll<SVGSVGElement>('svg.flag'))
    expect(flags.length).toBeGreaterThanOrEqual(3) // trigger + two menu items
    const ids = flags.map((svg) => {
      const [, , w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number)
      expect(w).toBe(h)
      const clip = svg.querySelector('clipPath')!
      expect(clip.querySelector('circle')).not.toBeNull()
      expect(svg.querySelector('g[clip-path]')!.getAttribute('clip-path')).toBe(`url(#${clip.id})`)
      expect(svg.querySelector('.flag__ring')).not.toBeNull()
      return clip.id
    })
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('a stored Vietnamese choice shows the Vietnam flag on first render', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer(guest)
    renderApp('/about')
    await screen.findByRole('link', { name: 'Đăng nhập' })
    expect(flagOf(screen.getByRole('button', { name: 'VI – Ngôn ngữ: Tiếng Việt' }))).toBe(VN)
  })
})
