import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/renderApp'
import { makePackage, mockFetch, requested, type Handler } from '../test/helpers'

const detail = (over: Record<string, unknown> = {}) => ({
  ...makePackage({
    original_price: { amount: 7900, currency: 'USD' },
    discount_percent: 25,
    is_featured: true,
    features: [
      { label: 'Plain feature', feature_key: null, is_highlight: false },
      { label: 'Highlighted feature', feature_key: null, is_highlight: true },
    ],
    ...over,
  }),
  description: 'Line one.\nLine two.',
  usage_restrictions: 'One device at a time.',
  meta_title: null,
  meta_description: null,
  updated_at: '2026-11-28T00:00:00+00:00',
})

function api(over: { faqs?: unknown[]; related?: unknown[]; pkg?: Record<string, unknown> } = {}): Handler {
  return (url) => {
    if (url.pathname === '/api/v1/settings/public') return { body: { data: { site_name: 'Test Site' } } }
    if (url.pathname === '/api/v1/faqs') return { body: { data: over.faqs ?? [] } }
    if (url.pathname === '/api/v1/packages/api-pack') {
      return { body: { data: detail(over.pkg), related: over.related ?? [] } }
    }
    return undefined
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.head.querySelectorAll('meta[name="robots"]').forEach((m) => m.remove())
})

describe('PackageDetailPage', () => {
  it('renders real API data: price block, features (highlight first), description, restrictions', async () => {
    mockFetch(api())
    renderApp('/packages/api-pack')
    expect(await screen.findByRole('heading', { level: 1, name: 'API Pack' })).toBeInTheDocument()
    const price = screen.getAllByRole('group', { name: 'Price: $59.00, was $79.00' })[0]
    expect(within(price).getByText('$59.00')).toBeInTheDocument()
    expect(within(price).getByText('$79.00')).toBeInTheDocument()
    expect(screen.getAllByText('-25%').length).toBeGreaterThan(0)
    expect(screen.getByText('You save $20.00')).toBeInTheDocument()

    const included = screen.getByRole('heading', { name: 'What is included' }).parentElement!
    const items = within(included).getAllByRole('listitem').map((li) => li.textContent)
    expect(items).toEqual(['Highlighted feature', 'Plain feature'])
    expect(screen.getByRole('heading', { name: 'About this package' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Usage restrictions' })).toBeInTheDocument()
    expect(screen.getByText('One device at a time.')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument()
    expect(document.title).toBe('API Pack | IELTS Packages | Test Site')
  })

  it('derives validity conditions from API fields only', async () => {
    mockFetch(api())
    renderApp('/packages/api-pack')
    await screen.findByRole('heading', { name: 'Validity conditions' })
    expect(
      screen.getByText('Access runs for 1 month, counted from the date your package is activated.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Access ends when all tests are used or the validity period ends, whichever comes first.'),
    ).toBeInTheDocument()
  })

  it('hides optional sections when their data is empty', async () => {
    mockFetch(api({ pkg: { features: [], validity: null, unlimited_tests: true, tests_total: null } }))
    renderApp('/packages/api-pack')
    await screen.findByRole('heading', { level: 1, name: 'API Pack' })
    expect(screen.queryByRole('heading', { name: 'What is included' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Validity conditions' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Related packages' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Frequently asked questions' })).toBeNull()
  })

  it('offers Buy now only (no cart, no "not open yet" note); a guest gets the sign-in dialog over the page, then checkout for this package', async () => {
    const user = userEvent.setup()
    window.localStorage.clear()
    mockFetch(api())
    const { router } = renderApp('/packages/api-pack')
    await screen.findByRole('heading', { level: 1, name: 'API Pack' })
    const card = screen.getByRole('complementary', { name: 'Price and purchase' })
    expect(within(card).getByRole('button', { name: 'Buy now' })).toBeInTheDocument()
    expect(screen.queryByText(/not open yet/i)).toBeNull()
    expect(within(card).getByText(/Access activates once your payment is confirmed/)).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Refund policy' })).toHaveAttribute('href', '/refund-policy')

    expect(within(card).queryByRole('button', { name: 'Add to cart' })).toBeNull()
    expect(within(card).queryByRole('link', { name: 'Go to cart' })).toBeNull()

    await user.click(within(card).getByRole('button', { name: 'Buy now' }))
    // The sign-in dialog opens over this page; checkout follows after sign-in.
    await waitFor(() => expect(router.state.location.search).toBe('?auth=login&next=%2Fcheckout%3Fpackage%3Dapi-pack'))
    expect(router.state.location.pathname).toBe('/packages/api-pack')
    expect(await screen.findByRole('dialog', { name: 'Sign In' })).toBeInTheDocument()
    expect(window.localStorage.getItem('cart.v1')).toBeNull()
  })

  it('renders the sticky bar markup hidden until the price block scrolls away', async () => {
    mockFetch(api())
    renderApp('/packages/api-pack')
    await screen.findByRole('heading', { level: 1, name: 'API Pack' })
    const bar = document.querySelector('.sticky-bar') as HTMLElement
    expect(bar).toHaveAttribute('hidden')
    expect(bar).toHaveAttribute('aria-label', 'Purchase')
    expect(bar).not.toHaveTextContent('Not open for purchase yet')
  })

  it('shows related packages from the response, as View details cards', async () => {
    mockFetch(api({ related: [makePackage({ id: 9, slug: 'rel', name: 'Related One' })] }))
    renderApp('/packages/api-pack')
    const section = (await screen.findByRole('heading', { name: 'Related packages' })).closest('section')!
    const card = within(section).getByRole('article', { name: 'Related One' })
    expect(within(card).getByRole('link', { name: 'View details' })).toHaveAttribute('href', '/packages/rel')
  })

  it('shows packages-scope FAQs and omits the section when the list is empty', async () => {
    const fn = mockFetch(
      api({ faqs: [{ id: 1, question: 'Can I share it?', answer: 'No.', scope: 'packages', sort_order: 1 }] }),
    )
    renderApp('/packages/api-pack')
    const faq = await screen.findByRole('heading', { name: 'Frequently asked questions' })
    expect(faq).toBeInTheDocument()
    const trigger = screen.getByRole('button', { name: 'Can I share it?' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(requested(fn)).toContain('/api/v1/faqs?scope=packages')
  })

  it('unknown or non-public slug: in-page 404, noindex, no purchase UI', async () => {
    mockFetch(api())
    renderApp('/packages/draft-slug')
    expect(await screen.findByRole('heading', { name: 'Package not found' })).toBeInTheDocument()
    expect(screen.getByText("This package doesn't exist or is no longer available.")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse packages' })).toHaveAttribute('href', '/packages')
    await waitFor(() =>
      expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex,follow'),
    )
    expect(document.title).toBe('Package not found | Test Site')
    expect(screen.queryByRole('button', { name: 'Add to cart' })).toBeNull()
  })

  it('a server error keeps the shell and offers retry (not the 404 state)', async () => {
    mockFetch((url, init) =>
      url.pathname === '/api/v1/packages/api-pack'
        ? { status: 500, body: { message: 'Boom', code: 'server_error', request_id: 'req-detail-0001' } }
        : api()(url, init),
    )
    renderApp('/packages/api-pack')
    expect(await screen.findByText('req-detail-0001')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Package not found' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Packages' })).toBeInTheDocument()
  })
})
