import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer } from '../test/authHelpers'
import { makePlan, planReply } from '../test/planHelpers'
import { renderApp } from '../test/renderApp'

const guest = { status: 401, body: { message: 'Unauthenticated.', code: 'unauthenticated' } }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Pricing page', () => {
  it('defaults to VND for a Vietnamese browser locale', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['vi-VN'])
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/packages')

    const plus = await screen.findByRole('article', { name: 'Plus' })
    expect(within(plus).getByText(/99[.]000/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Price currency' })).toBeNull()
  })

  it('shows Basic, Plus and Premium with the approved USD monthly prices and the monthly test quotas', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US'])
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/packages')

    expect(await screen.findByRole('heading', { level: 1, name: 'Choose the plan that fits your IELTS journey' })).toBeInTheDocument()
    const free = screen.getByRole('article', { name: 'Basic' })
    const plus = screen.getByRole('article', { name: 'Plus' })
    const premium = screen.getByRole('article', { name: 'Premium' })
    expect(within(free).getByText('Full tests: 1 per month')).toBeInTheDocument()
    expect(within(free).getByText('Skill tests: 3 per month')).toBeInTheDocument()
    expect(within(free).getByText('Part tests: 5 per month')).toBeInTheDocument()
    expect(within(plus).getByText('Full tests: 30 per month')).toBeInTheDocument()
    expect(within(plus).getByText('Skill tests: 50 per month')).toBeInTheDocument()
    expect(within(plus).getByText('Part tests: 70 per month')).toBeInTheDocument()
    expect(screen.queryByText(/Includes all (Basic|Plus) benefits/)).toBeNull()
    expect(within(plus).getByText('Unlimited vocabulary review and practice')).toBeInTheDocument()
    expect(within(premium).getByText('Unlimited full tests')).toBeInTheDocument()
    expect(within(premium).getByText('Unlimited part tests')).toBeInTheDocument()
    expect(within(premium).queryByText('Unlimited monthly exam quotas')).toBeNull()
    expect(within(premium).getByText('Unlimited vocabulary review and practice')).toBeInTheDocument()
    expect(within(plus).getByRole('button', { name: /Start 7-day free trial/ })).toBeEnabled()
    expect(within(premium).getByRole('button', { name: /Start 7-day free trial/ })).toBeEnabled()
    expect(within(free).queryByText(/free trial/)).toBeNull()
    expect(screen.queryByText(/placeholder/i)).toBeNull()
    // No eyebrow pill above the title.
    expect(screen.queryByText('IELTS learning plans')).toBeNull()
    expect(document.querySelector('.pricing__eyebrow')).toBeNull()
    // Plus carries the "Most popular" badge on its card (and its table column header).
    expect(within(plus).getByText('Most popular')).toBeInTheDocument()
    expect(within(free).queryByText('Most popular')).toBeNull()
    // A guest has no current plan.
    expect(screen.queryByText('Current plan')).toBeNull()
    expect(within(plus).getByText('$4.99')).toBeInTheDocument()
    expect(within(premium).getByText('$9.99')).toBeInTheDocument()
  })

  it('switches billing period, compares the monthly quotas and shows the FAQ below', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['vi-VN'])
    const server = mockServer({ 'GET /api/v1/me': guest })
    const user = userEvent.setup()
    const { router } = renderApp('/packages')

    const plus = await screen.findByRole('article', { name: 'Plus' })
    await user.click(screen.getByRole('button', { name: /Yearly/ }))
    expect(within(plus).getByText(/990[.]000/)).toBeInTheDocument()
    expect(within(plus).getByText('Save 2 months with yearly billing')).toBeInTheDocument()
    expect(within(plus).queryByText(/Card required/)).toBeNull()
    expect(screen.getAllByText('Save 2 months')).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'Compare plans' })).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Compare plans' })
    expect(within(table).getByRole('columnheader', { name: /Premium/ })).toBeInTheDocument()
    expect(within(table).getByText('Tests')).toBeInTheDocument()
    expect(within(table).getByText('Vocabulary practice')).toBeInTheDocument()
    const partRow = within(table).getByRole('rowheader', { name: 'Part tests' }).closest('tr') as HTMLElement
    expect(within(partRow).getAllByRole('cell').map((c) => c.textContent)).toEqual(['5 / month', '70 / month', 'Unlimited'])
    expect(within(partRow).getAllByRole('cell')[0].querySelector('strong')).toHaveTextContent('5')
    expect(within(partRow).getAllByRole('cell')[2].querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    const vocabularyRow = within(table).getByRole('rowheader', { name: 'Vocabulary practice & review' }).closest('tr') as HTMLElement
    expect(within(vocabularyRow).getAllByRole('cell').map((c) => c.textContent)).toEqual(['5 / day', 'Unlimited', 'Unlimited'])
    expect(within(table).queryByText(/heart/i)).toBeNull()
    expect(screen.queryByText('Plan inheritance')).toBeNull()
    expect(screen.queryByText(/Includes all/)).toBeNull()
    expect(screen.getByRole('heading', { name: 'Frequently asked questions' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'What is included in each plan?' }))
    expect(screen.getByText(/Basic keeps 1 full test, 3 skill tests and 5 part tests per month, with 5 vocabulary hearts per day/)).toBeInTheDocument()
    expect(screen.queryByText(/includes all Basic benefits/i)).toBeNull()
    expect(screen.getByText(/A payment method is required to start the 7-day free trial/)).toBeInTheDocument()
    expect(screen.getByText(/Trial start and automatic charging are not active yet because checkout is unavailable/)).toBeInTheDocument()

    expect(screen.queryByRole('button', { name: 'Coming soon' })).toBeNull()
    expect(document.querySelector('.pricing-page')).not.toHaveTextContent('Coming soon')
    const paidActions = screen.getAllByRole('button', { name: /Start 7-day free trial/ })
    expect(paidActions).toHaveLength(2)
    for (const button of paidActions) {
      expect(button).toBeEnabled()
      await user.click(button)
    }
    expect(router.state.location.pathname).toBe('/packages')
    expect(screen.getByRole('link', { name: 'Create a free account' })).toHaveAttribute('href', '/register')
    expect(screen.getByText('Paid checkout is unavailable, so trial start and automatic charging are not active yet. No payment will be collected from these buttons.')).toBeInTheDocument()
    expect(server.count('POST', '/api/v1/checkout')).toBe(0)
    expect(server.count('GET', '/api/v1/packages')).toBe(0)
    expect(server.count('POST', '/api/v1/subscriptions')).toBe(0)
  })

  it('marks the signed-in learner\'s current plan from /me/plan', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US'])
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } }, 'GET /api/v1/me/plan': planReply(makePlan('PLUS')) })
    renderApp('/packages')
    const plus = await screen.findByRole('article', { name: 'Plus' })
    expect(await within(plus).findByRole('button', { name: 'Current plan' })).toBeDisabled()
    expect(within(screen.getByRole('article', { name: 'Basic' })).queryByText('Current plan')).toBeNull()
  })

  it('sends /pricing (the API upgrade link) to the plans page', async () => {
    mockServer({ 'GET /api/v1/me': guest })
    const { router } = renderApp('/pricing')
    expect(await screen.findByRole('heading', { level: 1, name: 'Choose the plan that fits your IELTS journey' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/packages')
    expect(await screen.findByRole('link', { name: 'Sign In' })).toBeInTheDocument()
  })

  it('reads the full Vietnamese heading', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/packages')
    expect(await screen.findByRole('heading', { level: 1, name: 'Chọn plan phù hợp cho hành trình IELTS của bạn' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'So sánh các Plan' })).toBeInTheDocument()
    expect(await screen.findByRole('article', { name: 'Basic' })).toBeInTheDocument()
    const table = screen.getByRole('table')
    const vocabularyRow = within(table).getByRole('rowheader', { name: 'Luyện tập và ôn tập từ vựng' }).closest('tr') as HTMLElement
    expect(within(vocabularyRow).getAllByRole('cell').map((c) => c.textContent)).toEqual(['5 / ngày', 'Không giới hạn', 'Không giới hạn'])
    const plus = screen.getByRole('article', { name: 'Plus' })
    expect(within(plus).getByText('Ôn từ vựng, luyện tập không giới hạn')).toBeInTheDocument()
    expect(within(plus).getByRole('button', { name: /Dùng thử miễn phí 7 ngày/ })).toBeEnabled()
    expect(within(plus).queryByText(/Cần thẻ thanh toán/)).toBeNull()
    // Let the guest session settle before the test ends (no React update after the environment is torn down).
    expect(await screen.findByRole('link', { name: 'Đăng nhập' })).toBeInTheDocument()
    window.localStorage.clear()
  })
})
