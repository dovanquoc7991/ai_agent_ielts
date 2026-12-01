import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockServer } from '../test/authHelpers'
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

  it('shows Free, Plus and Premium with the approved USD monthly prices and sample features', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US'])
    mockServer({ 'GET /api/v1/me': guest })
    renderApp('/packages')

    expect(await screen.findByRole('heading', { level: 1, name: 'The right plan for your IELTS journey' })).toBeInTheDocument()
    const free = screen.getByRole('article', { name: 'Free' })
    const plus = screen.getByRole('article', { name: 'Plus' })
    const premium = screen.getByRole('article', { name: 'Premium' })
    expect(within(free).getByText('Free feature placeholder 01')).toBeInTheDocument()
    expect(within(plus).getByText('Plus feature placeholder 01')).toBeInTheDocument()
    expect(within(premium).getByText('Premium feature placeholder 01')).toBeInTheDocument()
    expect(within(plus).getByText('$4.99')).toBeInTheDocument()
    expect(within(premium).getByText('$9.99')).toBeInTheDocument()
  })

  it('switches billing period, compares sample features and shows the FAQ below', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['vi-VN'])
    const server = mockServer({ 'GET /api/v1/me': guest })
    const user = userEvent.setup()
    renderApp('/packages')

    const plus = await screen.findByRole('article', { name: 'Plus' })
    await user.click(screen.getByRole('button', { name: /Yearly/ }))
    expect(within(plus).getByText(/990[.]000/)).toBeInTheDocument()
    expect(screen.getByText('Save 2 months')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Compare plans' })).toBeInTheDocument()
    const table = screen.getByRole('table')
    expect(within(table).getByRole('columnheader', { name: 'Premium' })).toBeInTheDocument()
    expect(within(table).getByRole('rowheader', { name: 'Feature placeholder 01' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Frequently asked questions' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'What is included in each plan?' }))
    expect(screen.getByText(/The feature lists and usage limits are placeholders/)).toBeInTheDocument()

    const paidActions = screen.getAllByRole('button', { name: 'Coming soon' })
    expect(paidActions).toHaveLength(2)
    expect(paidActions.every((button) => (button as HTMLButtonElement).disabled)).toBe(true)
    expect(screen.getByRole('link', { name: 'Create a free account' })).toHaveAttribute('href', '/register')
    expect(screen.getByText('Paid plan checkout is not available yet. No payment will be collected from these buttons.')).toBeInTheDocument()
    expect(server.count('POST', '/api/v1/checkout')).toBe(0)
    expect(server.count('GET', '/api/v1/packages')).toBe(0)
  })
})
