import userEvent from '@testing-library/user-event'
import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/renderApp'
import { mockFetch, resetViewport } from '../test/helpers'

const settings = { body: { data: { site_name: 'Test Site' } } }

function mockPublicSite() {
  mockFetch((url) => {
    if (url.pathname === '/api/v1/settings/public') return settings
    if (url.pathname === '/sanctum/csrf-cookie') return { status: 204 }
    if (url.pathname === '/api/v1/progress/heartbeat') return { body: {} }
    return undefined
  })
}

beforeEach(() => {
  window.localStorage.removeItem('locale')
})

afterEach(() => {
  vi.unstubAllGlobals()
  resetViewport()
  document.head.querySelectorAll('meta[name="robots"]').forEach((m) => m.remove())
})

describe('About', () => {
  it('renders the requested English copy without an illustration', async () => {
    mockPublicSite()
    renderApp('/about')
    expect(await screen.findByRole('heading', { level: 1, name: 'About Us' })).toBeInTheDocument()
    expect(screen.getByText('Your IELTS Journey Starts Here')).toBeInTheDocument()
    expect(
      screen.getByText(
        "We believe that everyone deserves the opportunity to achieve their IELTS goals. That's why we created a platform designed to make IELTS preparation more accessible, practical, and effective.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Our Mission' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'What We Value' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '4. Learner-Centered Experience' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'What We Provide' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'IELTS Practice Tests' })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Start Practicing. Keep Improving. Achieve Your Goals.' }),
    ).toBeInTheDocument()
    const main = screen.getByRole('main')
    expect(main.querySelector('img, svg')).toBeNull()
    expect(screen.queryByText(/not affiliated/)).toBeNull()
    expect(within(main).getByRole('link', { name: 'Get Started' })).toHaveAttribute('href', '/packages')
  })

  it('shows the provided Vietnamese copy after switching languages', async () => {
    mockPublicSite()
    const user = userEvent.setup()
    renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: 'About Us' })
    await user.click(screen.getByRole('button', { name: 'EN – Language: English' }))
    const menu = await screen.findByRole('menu')
    await user.click(within(menu).getByRole('menuitemradio', { name: 'Tiếng Việt' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Về chúng tôi' })).toBeInTheDocument()
    expect(screen.getByText('Hành trình chinh phục IELTS bắt đầu từ đây')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Sứ mệnh của chúng tôi' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '2. Không ngừng cải thiện' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Ngân hàng đề thi thử IELTS' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Bắt đầu luyện tập. Không ngừng tiến bộ. Chinh phục mục tiêu.' })).toBeInTheDocument()
    const main = within(screen.getByRole('main'))
    expect(main.getByRole('link', { name: 'Bắt đầu ngay' })).toHaveAttribute('href', '/packages')
    expect(main.getAllByRole('heading').every((heading) => !heading.textContent?.includes('('))).toBe(true)
  })
})

describe('Removed Legal pages', () => {
  it.each(['/terms', '/privacy'])('%s falls through to the not-found page', async (path) => {
    mockPublicSite()
    renderApp(path)
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse plans' })).toHaveAttribute('href', '/packages')
    expect(screen.queryByRole('article')).toBeNull()
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex,follow')
  })
})

describe('Billing information pages', () => {
  it('explains planned payment methods and links both pages from the footer', async () => {
    mockPublicSite()
    renderApp('/payment-methods')

    expect(await screen.findByRole('heading', { level: 1, name: 'Payment methods' })).toBeInTheDocument()
    expect(screen.getByText(/The app does not currently accept paid subscriptions or collect payments/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'MoMo e-wallet' })).toBeInTheDocument()
    expect(document.querySelector<HTMLImageElement>('img[src="/brand/momo-logo.png"]')).not.toBeNull()
    expect(screen.getByRole('heading', { name: 'Domestic and international bank cards' })).toBeInTheDocument()
    expect(document.querySelector<HTMLImageElement>('img[src="/brand/bank-card-logo.png"]')).not.toBeNull()

    const footer = within(screen.getByRole('contentinfo'))
    expect(footer.getByRole('link', { name: 'Payment methods' })).toHaveAttribute('href', '/payment-methods')
    expect(footer.getByRole('link', { name: 'Refund policy' })).toHaveAttribute('href', '/refund-policy')
  })

  it('describes the agreed refund process without promising a processing time', async () => {
    mockPublicSite()
    renderApp('/refund-policy')

    expect(await screen.findByRole('heading', { level: 1, name: 'Refund policy' })).toBeInTheDocument()
    expect(screen.getByText(/You may request a full or partial refund of the remaining refundable amount\./)).toBeInTheDocument()
    expect(screen.getByText('Every request is reviewed by an administrator; approval is not automatic.')).toBeInTheDocument()
    expect(screen.getByText('If a refund is completed, access remains available until the end of the current paid period.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Contact support' })).toHaveAttribute('href', '/contact')
  })

  it('renders the refund policy in Vietnamese', async () => {
    mockPublicSite()
    const user = userEvent.setup()
    renderApp('/refund-policy')
    await screen.findByRole('heading', { level: 1, name: 'Refund policy' })

    await user.click(screen.getByRole('button', { name: 'EN – Language: English' }))
    const menu = await screen.findByRole('menu')
    await user.click(within(menu).getByRole('menuitemradio', { name: 'Tiếng Việt' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Chính sách hoàn tiền' })).toBeInTheDocument()
  })
})
