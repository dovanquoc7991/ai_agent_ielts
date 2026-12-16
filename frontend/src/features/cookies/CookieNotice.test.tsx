import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import en from '../../i18n/messages/en'
import vi_ from '../../i18n/messages/vi'
import { I18nProvider } from '../../i18n'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { mockApi, renderApp } from '../../test/renderApp'
import { ToastProvider } from '../../components/ui/Toast'
import { CookieSettings } from '../settings/CookieSettings'
import { CookieNotice } from './CookieNotice'
import { COOKIE_NOTICE_KEY, COOKIE_NOTICE_VERSION, forgetRejection } from './useCookieNotice'

const site = { '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } }
const notice = () => screen.queryByRole('region', { name: 'Cookie notice' })

beforeEach(() => {
  // These tests start from a first visit.
  window.localStorage.clear()
  forgetRejection()
  mockApi(site)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function Guest({ children }: { children: ReactNode }) {
  return <AuthContext.Provider value={{ status: 'guest' } as AuthContextValue}>{children}</AuthContext.Provider>
}

describe('CookieNotice', () => {
  it('shows on the first visit with a policy link and only the two choices', async () => {
    renderApp('/about')
    const bar = await screen.findByRole('region', { name: 'Cookie notice' })
    expect(within(bar).getByRole('link', { name: 'Cookie policy' })).toHaveAttribute('href', '/cookie-policy')
    expect(within(bar).getAllByRole('button').map((b) => b.textContent)).toEqual(['Reject', 'Accept all'])
  })

  it('does not block the page: it is a region, not a dialog', async () => {
    const user = userEvent.setup()
    const { router } = renderApp('/about')
    await screen.findByRole('region', { name: 'Cookie notice' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Cookie policy' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/cookie-policy'))
    expect(notice()).toBeInTheDocument()
  })

  it('offers the settings link to signed-in users only', async () => {
    renderApp('/about')
    const guestBar = await screen.findByRole('region', { name: 'Cookie notice' })
    expect(within(guestBar).queryByRole('link', { name: 'Cookie settings' })).toBeNull()
    cleanup()

    setXsrfCookie()
    mockServer({ 'GET /api/v1/auth/session': { body: { data: makeUser() } } })
    renderApp('/about')
    expect(await screen.findByRole('link', { name: 'Cookie settings' })).toHaveAttribute('href', '/dashboard/settings#cookies')
  })

  it('"Accept all" stores the answer and hides the bar', async () => {
    const user = userEvent.setup()
    renderApp('/about')
    await user.click(await screen.findByRole('button', { name: 'Accept all' }))
    expect(notice()).toBeNull()
    const stored = JSON.parse(window.localStorage.getItem(COOKIE_NOTICE_KEY) ?? '{}')
    expect(stored).toMatchObject({ version: COOKIE_NOTICE_VERSION, choice: 'accepted' })
    expect(typeof stored.at).toBe('string')
  })

  it('"Reject" hides the bar and stores nothing', async () => {
    const user = userEvent.setup()
    renderApp('/about')
    await user.click(await screen.findByRole('button', { name: 'Reject' }))
    expect(notice()).toBeNull()
    expect(window.localStorage.getItem(COOKIE_NOTICE_KEY)).toBeNull()
  })

  it.each([
    ['Accept all', false],
    ['Reject', true],
  ])('after a reload following "%s" the bar shows again: %s', async (name, asksAgain) => {
    const user = userEvent.setup()
    const first = renderApp('/about')
    await user.click(await screen.findByRole('button', { name }))
    first.unmount()
    forgetRejection() // what a reload does
    mockApi(site)
    renderApp('/about')
    await screen.findByRole('contentinfo')
    expect(notice() !== null).toBe(asksAgain)
  })

  it('the footer links to the policy and has no settings button', async () => {
    renderApp('/about')
    const footer = within(await screen.findByRole('contentinfo'))
    expect(footer.getByRole('link', { name: 'Cookie policy' })).toHaveAttribute('href', '/cookie-policy')
    expect(footer.queryByRole('button', { name: 'Cookie settings' })).toBeNull()
  })

  it('the Settings section changes the choice and hides the bar with it', async () => {
    const user = userEvent.setup()
    render(
      <I18nProvider>
        <ToastProvider>
          <MemoryRouter>
            <CookieSettings />
            <Guest>
              <CookieNotice />
            </Guest>
          </MemoryRouter>
        </ToastProvider>
      </I18nProvider>,
    )
    const choices = within(screen.getByRole('radiogroup', { name: 'Non-essential cookies' }))
    expect(choices.getByRole('radio', { name: 'Reject' })).not.toBeChecked()

    await user.click(within(screen.getByRole('region', { name: 'Cookie notice' })).getByRole('button', { name: 'Accept all' }))
    expect(choices.getByRole('radio', { name: 'Accept all' })).toBeChecked()

    await user.click(choices.getByRole('radio', { name: 'Reject' }))
    expect(choices.getByRole('radio', { name: 'Reject' })).toBeChecked()
    expect(window.localStorage.getItem(COOKIE_NOTICE_KEY)).toBeNull()
    expect(notice()).toBeNull()
  })

  it('asks again when the stored version is older', async () => {
    window.localStorage.setItem(COOKIE_NOTICE_KEY, JSON.stringify({ version: COOKIE_NOTICE_VERSION - 1, at: 'x' }))
    renderApp('/about')
    expect(await screen.findByRole('region', { name: 'Cookie notice' })).toBeInTheDocument()
  })

  it('does not throw when storage is unavailable and hides for this page view', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const user = userEvent.setup()
    renderApp('/about')
    await user.click(await screen.findByRole('button', { name: 'Reject' }))
    expect(notice()).toBeNull()
  })

  it.each(['/exam/attempts/1', '/practice/flashcards', '/practice/games/3'])('is not shown on %s', (path) => {
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={[path]}>
          <Guest>
            <CookieNotice />
          </Guest>
        </MemoryRouter>
      </I18nProvider>,
    )
    expect(notice()).toBeNull()
  })

  it('is shown on the cookie policy page, which shows its date and no draft note', async () => {
    renderApp('/cookie-policy')
    expect(await screen.findByRole('heading', { level: 1, name: 'Cookie policy' })).toBeInTheDocument()
    expect(screen.getByText('Last updated: 16 December 2026')).toBeInTheDocument()
    expect(screen.queryByText(/draft/i)).toBeNull()
  })
})

describe('cookie messages', () => {
  it('has the same keys in en and vi', () => {
    const keys = (o: Record<string, unknown>) => Object.keys(o).sort()
    expect(keys(vi_.cookies as Record<string, unknown>)).toEqual(keys(en.cookies))
    expect(keys(vi_.cookiePolicy as Record<string, unknown>)).toEqual(keys(en.cookiePolicy))
    expect(vi_.footer?.cookiePolicy).toBeTruthy()
  })
})
