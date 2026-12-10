import userEvent from '@testing-library/user-event'
import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/renderApp'
import { mockFetch, resetViewport } from '../test/helpers'

const settings = { body: { data: { site_name: 'Test Site' } } }

afterEach(() => {
  vi.unstubAllGlobals()
  resetViewport()
  document.head.querySelectorAll('meta[name="robots"]').forEach((m) => m.remove())
})

describe('About', () => {
  it('renders the requested English copy without an illustration', async () => {
    mockFetch((url) => (url.pathname === '/api/v1/settings/public' ? settings : undefined))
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
    mockFetch((url) => (url.pathname === '/api/v1/settings/public' ? settings : undefined))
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
  it.each(['/terms', '/privacy', '/refund-policy'])('%s falls through to the not-found page', async (path) => {
    mockFetch((url) => (url.pathname === '/api/v1/settings/public' ? settings : undefined))
    renderApp(path)
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse plans' })).toHaveAttribute('href', '/packages')
    expect(screen.queryByRole('article')).toBeNull()
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex,follow')
  })
})
