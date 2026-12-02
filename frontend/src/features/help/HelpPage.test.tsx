import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockApi, renderApp } from '../../test/renderApp'
import { resetViewport, setViewport } from '../../test/helpers'

beforeEach(() => {
  setViewport(1440)
  window.localStorage.setItem('locale', 'en')
  mockApi({
    '/api/v1/me': {
      body: {
        data: {
          id: 1,
          name: 'Ann Lee',
          email: 'ann@example.test',
          phone: null,
          locale: 'en',
          role: 'CUSTOMER',
          email_verified: true,
          email_verified_at: '2026-11-28T10:00:00+00:00',
          created_at: '2026-11-28T10:00:00+00:00',
        },
      },
    },
    '/api/v1/settings/public': {
      body: { data: { contact_email: 'help@example.test', support_hours: 'Mon-Fri, 9am-5pm' } },
    },
    '/api/v1/account/overview': { body: { data: null } },
    '/api/v1/account/orders': {
      body: { data: [], links: {}, meta: { current_page: 1, per_page: 15, total: 0, last_page: 1 } },
    },
  })
})

afterEach(() => {
  window.localStorage.clear()
  resetViewport()
  vi.unstubAllGlobals()
})

describe('Help page', () => {
  it('shows only the FAQ list and opens the contact form in a dialog', async () => {
    const user = userEvent.setup()
    renderApp('/dashboard/help')

    expect(await screen.findByRole('heading', { level: 1, name: 'Frequently asked questions' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Help' })).toHaveAttribute('aria-current', 'page')
    const rightRail = screen.getByRole('complementary')
    expect(within(rightRail).getByRole('heading', { name: 'Helpful links' })).toBeInTheDocument()
    expect(within(rightRail).getByRole('link', { name: /Practice IELTS/ })).toHaveAttribute('href', '/dashboard/library')
    expect(within(rightRail).getByRole('link', { name: /Review your progress/ })).toHaveAttribute('href', '/dashboard/progress')
    expect(within(rightRail).getByRole('link', { name: /Manage your plan/ })).toHaveAttribute('href', '/dashboard/packages')
    const faq = screen.getByRole('region', { name: 'Frequently asked questions' })
    const questions = within(faq).getAllByRole('button')
    expect(questions).toHaveLength(6)

    const profileQuestion = screen.getByRole('button', { name: 'How do I set up my learning profile?' })
    expect(profileQuestion).toHaveAttribute('aria-expanded', 'true')
    await user.click(profileQuestion)
    expect(profileQuestion).toHaveAttribute('aria-expanded', 'false')
    const testQuestion = screen.getByRole('button', { name: 'Where can I start a practice test?' })
    await user.click(testQuestion)
    expect(testQuestion).toHaveAttribute('aria-expanded', 'true')

    expect(screen.getByText('Have another question?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Contact support' }))
    const dialog = await screen.findByRole('dialog', { name: 'Contact support' })
    expect(within(dialog).getByRole('heading', { name: 'Send us a message' })).toBeInTheDocument()
    expect(within(dialog).getByLabelText(/Full name/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Contact support' })).toBeNull()
  })

  it('translates the FAQ and contact dialog to Vietnamese', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('locale', 'vi')
    renderApp('/dashboard/help')

    expect(await screen.findByRole('heading', { level: 1, name: 'Câu hỏi thường gặp' })).toBeInTheDocument()
    expect(screen.getByText('Bạn có thắc mắc khác?')).toBeInTheDocument()
    expect(within(screen.getByRole('complementary')).getByRole('heading', { name: 'Liên kết hữu ích' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Liên hệ hỗ trợ' }))
    expect(await screen.findByRole('dialog', { name: 'Liên hệ hỗ trợ' })).toBeInTheDocument()
  })
})
