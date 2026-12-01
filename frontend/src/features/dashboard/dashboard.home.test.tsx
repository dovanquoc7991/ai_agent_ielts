import { render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Emoji } from '../../components/ui/Emoji'
import { I18nProvider } from '../../i18n'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import { GreetingHero } from './GreetingHero'

const SESSION = 'GET /api/v1/auth/session'

function customer() {
  return mockServer({ [SESSION]: { body: { data: makeUser() } } })
}

const hello = () => screen.findByRole('heading', { level: 1, name: 'Hi Ann' })
const region = (name: string) => screen.getByRole('region', { name })

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.localStorage.clear()
  window.sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  resetViewport()
  window.localStorage.clear()
})

describe('Dashboard home: greeting banner', () => {
  it('greets the signed-in user by first name in an h1', async () => {
    customer()
    renderApp('/dashboard')
    const h1 = await hello()
    expect(screen.getAllByRole('heading', { level: 1 })).toEqual([h1])
    expect(region('Hi Ann')).toContainElement(h1)
  })

  it('shows the banner illustration as a decorative image', async () => {
    customer()
    renderApp('/dashboard')
    await hello()
    const art = region('Hi Ann').querySelector('img.dh-hero__art')
    expect(art).not.toBeNull()
    expect(art).toHaveAttribute('alt', '')
    expect(art).toHaveAttribute('aria-hidden', 'true')
    expect(art?.getAttribute('src')).toMatch(/hero-student-640/)
    expect(within(region('Hi Ann')).queryByRole('img')).toBeNull()
  })

  it('shows only the welcome banner on Home', async () => {
    customer()
    renderApp('/dashboard')
    await hello()
    const stack = document.querySelector<HTMLElement>('.dh__stack')!
    expect(stack.children).toHaveLength(1)
    expect(stack.firstElementChild).toHaveClass('dh-hero')
    expect(stack.querySelector('.card')).toBeNull()
  })

  it('falls back to a generic greeting without a user (or without a usable name)', () => {
    const auth = (user: unknown) => ({ user, status: 'authenticated' }) as unknown as AuthContextValue
    const { rerender } = render(
      <I18nProvider>
        <AuthContext.Provider value={auth(null)}>
          <GreetingHero />
        </AuthContext.Provider>
      </I18nProvider>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Hi there' })).toBeInTheDocument()
    rerender(
      <I18nProvider>
        <AuthContext.Provider value={auth(makeUser({ name: '   ' }))}>
          <GreetingHero />
        </AuthContext.Provider>
      </I18nProvider>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Hi there' })).toBeInTheDocument()
  })

  it('localizes the greeting banner in Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    customer()
    renderApp('/dashboard')
    await screen.findByRole('heading', { level: 1, name: 'Chào Ann' })
    expect(document.querySelector('.dh__stack')?.children).toHaveLength(1)
  })
})

describe('Sidebar line icons', () => {
  const navItems = () =>
    [
      ...screen
        .getByRole('navigation', { name: 'Dashboard navigation' })
        .querySelectorAll<HTMLElement>('.snav__item:not(.snav__item--sub)'),
    ]

  function expectDecorativeIcon(items: HTMLElement[]) {
    expect(items.length).toBeGreaterThan(0)
    for (const item of items) {
      expect(item.querySelector('img')).toBeNull()
      const icon = item.querySelector('svg.lucide:not(.snav__chev)')
      expect(icon).not.toBeNull()
      expect(icon).toHaveAttribute('aria-hidden', 'true')
      expect(item).toHaveAccessibleName(item.querySelector('.snav__label')!.textContent!)
    }
  }

  it('uses a house icon for Home and decorative line icons for customer tabs', async () => {
    setViewport(1280)
    customer()
    renderApp('/dashboard')
    await hello()
    const items = navItems()
    expectDecorativeIcon(items)
    const home = within(screen.getByRole('navigation', { name: 'Dashboard navigation' })).getByRole('link', {
      name: 'Home',
    })
    expect(home.querySelector('svg')).toHaveClass('lucide-house')
  })

  it('admin tabs render decorative line icons', async () => {
    setViewport(1280)
    mockServer({
      [SESSION]: { body: { data: makeUser({ role: 'ADMIN' }) } },
      'GET /api/v1/admin/overview': {
        body: {
          data: {
            range: '30d',
            from: null,
            to: '2026-11-28T00:00:00Z',
            users: { total: 1, new_in_range: 0 },
            packages: { active: 0, total: 0 },
            orders: { total: 0, by_status: {} },
            revenue: {
              gross: { amount: 0, currency: 'USD' },
              refunded: { amount: 0, currency: 'USD' },
              net: { amount: 0, currency: 'USD' },
            },
            pending_payments: { count: 0, amount: { amount: 0, currency: 'USD' } },
            recent_transactions: [],
          },
        },
      },
    })
    renderApp('/admin')
    await screen.findByRole('heading', { level: 1, name: 'Overview' }, { timeout: 5000 })
    const items = navItems()
    expect(items).toHaveLength(10)
    expectDecorativeIcon(items)
  })
})

describe('Emoji component', () => {
  it('is decorative (empty alt, aria-hidden) without a label', () => {
    const { container } = render(<Emoji name="sparkles" size={20} />)
    const img = container.querySelector('img')!
    expect(img).toHaveAttribute('alt', '')
    expect(img).toHaveAttribute('aria-hidden', 'true')
    expect(img).toHaveAttribute('width', '20')
    expect(img).toHaveAttribute('height', '20')
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('is a named image with a label', () => {
    render(<Emoji name="sparkles" label="Sparkles" />)
    const img = screen.getByRole('img', { name: 'Sparkles' })
    expect(img).not.toHaveAttribute('aria-hidden')
    expect(img).toHaveAttribute('alt', 'Sparkles')
    expect(img).toHaveAttribute('width', '24')
  })
})
