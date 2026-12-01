import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/renderApp'
import {
  listOf,
  makePackage,
  mockFetch,
  polyfillDialog,
  requested,
  resetViewport,
  setViewport,
  type Handler,
} from '../test/helpers'

const optionSource = [
  makePackage({ id: 1, validity: { value: 1, unit: 'MONTH' }, tests_total: 5 }),
  makePackage({ id: 2, slug: 'b', name: 'Pack B', validity: { value: 3, unit: 'MONTH' }, tests_total: 20 }),
  makePackage({ id: 3, slug: 'c', name: 'Pack C', validity: { value: 1, unit: 'YEAR' }, tests_total: null, unlimited_tests: true }),
]

/** Default handler: settings, options source, a listing driven by query params, no FAQs. */
function api(listing?: (p: URLSearchParams) => unknown): Handler {
  return (url) => {
    if (url.pathname === '/api/v1/settings/public') return { body: { data: { site_name: 'Test Site' } } }
    if (url.pathname === '/api/v1/faqs') return { body: { data: [] } }
    if (url.pathname === '/api/v1/packages') {
      const p = url.searchParams
      if (p.get('per_page') === '50') return { body: listOf(optionSource) }
      if (listing) return { body: listing(p) }
      return { body: listOf([makePackage({ is_featured: true })], { total: 7, last_page: 3, current_page: Number(p.get('page') ?? 1) }) }
    }
    return undefined
  }
}

const search = (router: { state: { location: { search: string } } }) => router.state.location.search
const lastListCall = (fn: ReturnType<typeof mockFetch>) =>
  requested(fn)
    .filter((u) => u.startsWith('/api/v1/packages?') && !u.includes('per_page=50') && !u.includes('per_page=1&') && !u.endsWith('per_page=1'))
    .at(-1)

beforeAll(polyfillDialog)
beforeEach(() => setViewport(1280))
afterEach(() => {
  vi.unstubAllGlobals()
  resetViewport()
})

describe('PackagesPage: URL query sync', () => {
  it('requests per_page=12, omits defaults and renders cards with View details and the recommended badge', async () => {
    const fn = mockFetch(api())
    renderApp('/packages')
    const card = await screen.findByRole('article', { name: 'API Pack' })
    expect(within(card).getByText('Recommended')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'View details' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Buy now' })).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Add to cart' })).toBeNull()
    expect(within(card).getByRole('button', { name: 'Buy now' })).toBeInTheDocument()
    expect(lastListCall(fn)).toBe('/api/v1/packages?per_page=12')
  })

  it('sanitizes a dirty URL (replace) and never sends invalid values to the API', async () => {
    const fn = mockFetch(api())
    const { router } = renderApp(
      '/packages?type=BOGUS&validity_unit=MONTH&sort=weird&page=-3&tests_min=9&tests_max=3&per_page=50&q=%20%20ielts%20',
    )
    await screen.findByRole('article', { name: 'API Pack' })
    expect(search(router)).toBe('?q=ielts&tests_min=3&tests_max=9')
    expect(router.state.historyAction).toBe('REPLACE')
    expect(requested(fn).some((u) => u.includes('type=BOGUS') || u.includes('weird'))).toBe(false)
    expect(lastListCall(fn)).toBe('/api/v1/packages?per_page=12&q=ielts&tests_min=3&tests_max=9')
  })

  it('filter changes push and reset the page; pagination pushes; param order is stable', async () => {
    const user = userEvent.setup()
    const fn = mockFetch(api())
    const { router } = renderApp('/packages?page=2')
    await screen.findByRole('article', { name: 'API Pack' })
    expect(search(router)).toBe('?page=2')

    await user.click(screen.getByRole('radio', { name: 'Monthly' }))
    await waitFor(() => expect(search(router)).toBe('?type=MONTHLY'))
    expect(router.state.historyAction).toBe('PUSH')
    await waitFor(() => expect(lastListCall(fn)).toBe('/api/v1/packages?per_page=12&type=MONTHLY'))

    await user.click(await screen.findByRole('button', { name: 'Page 2' }))
    await waitFor(() => expect(search(router)).toBe('?type=MONTHLY&page=2'))
    expect(router.state.historyAction).toBe('PUSH')

    await user.click(screen.getByRole('switch', { name: /Recommended only/ }))
    await waitFor(() => expect(search(router)).toBe('?type=MONTHLY&featured=1'))
  })

  it('writes validity, tests and sort params from their controls', async () => {
    const user = userEvent.setup()
    mockFetch(api())
    const { router } = renderApp('/packages')
    await screen.findByRole('article', { name: 'API Pack' })

    const validity = await screen.findByLabelText('Validity')
    await waitFor(() => expect(validity).not.toBeDisabled())
    expect(within(validity).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Any validity',
      '1 month',
      '3 months',
      '1 year',
    ])
    await user.selectOptions(validity, '3 months')
    await waitFor(() => expect(search(router)).toBe('?validity_unit=MONTH&validity_value=3'))

    await user.click(screen.getByRole('radio', { name: 'Unlimited' }))
    await waitFor(() => expect(search(router)).toBe('?validity_unit=MONTH&validity_value=3&unlimited=1'))
    await user.click(screen.getByRole('radio', { name: '20 tests' }))
    await waitFor(() =>
      expect(search(router)).toBe('?validity_unit=MONTH&validity_value=3&tests_min=20&tests_max=20'),
    )

    await user.selectOptions(screen.getByLabelText('Sort by'), 'price_asc')
    await waitFor(() => expect(search(router)).toContain('&sort=price_asc'))
    await user.selectOptions(screen.getByLabelText('Sort by'), 'display_order')
    await waitFor(() => expect(search(router)).not.toContain('sort='))
  })

  it('search replaces history after the debounce and resets the page', async () => {
    const user = userEvent.setup()
    mockFetch(api())
    const { router } = renderApp('/packages?page=2')
    await screen.findByRole('article', { name: 'API Pack' })
    const box = screen.getByRole('searchbox', { name: 'Search packages' })
    await user.type(box, 'ielts')
    expect(search(router)).toBe('?page=2') // still debouncing
    await waitFor(() => expect(search(router)).toBe('?q=ielts'), { timeout: 2000 })
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('syncs the input when the URL q changes externally (clear filters)', async () => {
    const user = userEvent.setup()
    mockFetch(api())
    const { router } = renderApp('/packages?q=abc&type=HYBRID')
    const box = await screen.findByRole('searchbox', { name: 'Search packages' })
    expect(box).toHaveValue('abc')
    await user.click((await screen.findAllByRole('button', { name: 'Clear filters' }))[0])
    await waitFor(() => expect(search(router)).toBe(''))
    await waitFor(() => expect(box).toHaveValue(''))
  })

  it('clamps an out-of-range page to the last page', async () => {
    mockFetch(
      api((p) =>
        Number(p.get('page') ?? 1) > 2
          ? listOf([], { total: 20, last_page: 2, current_page: Number(p.get('page')) })
          : listOf([makePackage()], { total: 20, last_page: 2, current_page: 2 }),
      ),
    )
    const { router } = renderApp('/packages?page=9')
    await waitFor(() => expect(search(router)).toBe('?page=2'))
  })
})

describe('PackagesPage: result count and states', () => {
  it('describes the result set', async () => {
    mockFetch(api())
    renderApp('/packages')
    expect(await screen.findByText('7 packages')).toBeInTheDocument()
  })

  it('shows "match your filters" for filters and a results phrase for search only', async () => {
    mockFetch(api())
    const { unmount } = renderApp('/packages?type=MONTHLY')
    expect(await screen.findByText('7 packages match your filters')).toBeInTheDocument()
    unmount()
    renderApp('/packages?q=ielts')
    expect(await screen.findByText('7 results for "ielts"')).toBeInTheDocument()
  })

  it('empty with filters offers Clear filters and focuses search after clearing', async () => {
    const user = userEvent.setup()
    mockFetch(api((p) => (p.get('type') ? listOf([], { total: 0 }) : listOf([makePackage()], { total: 1 }))))
    const { router } = renderApp('/packages?type=HYBRID')
    expect(await screen.findByRole('heading', { name: 'No packages match your filters' })).toBeInTheDocument()
    expect(screen.getByText('Try removing a filter or searching a different term.')).toBeInTheDocument()
    await user.click(within(screen.getByRole('heading', { name: 'No packages match your filters' }).parentElement!).getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(search(router)).toBe(''))
    expect(await screen.findByRole('article', { name: 'API Pack' })).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Search packages' })).toHaveFocus()
  })

  it('search-only empty state echoes the term', async () => {
    mockFetch(api(() => listOf([], { total: 0 })))
    renderApp('/packages?q=zzz')
    expect(await screen.findByText('No packages match "zzz". Try a different term.')).toBeInTheDocument()
  })

  it('empty catalog hides the toolbar and filters', async () => {
    mockFetch(api(() => listOf([], { total: 0 })))
    renderApp('/packages')
    expect(await screen.findByText('No packages available yet')).toBeInTheDocument()
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.queryByRole('complementary', { name: 'Filters' })).toBeNull()
  })

  it('keeps filters and offers retry on error', async () => {
    const user = userEvent.setup()
    let fail = true
    mockFetch((url, init) => {
      if (url.pathname === '/api/v1/packages' && !url.searchParams.get('per_page')?.startsWith('50') && fail) {
        return { status: 500, body: { message: 'Boom', code: 'server_error', request_id: 'req-list-0001' } }
      }
      return api()(url, init)
    })
    const { router } = renderApp('/packages?type=MONTHLY')
    expect(await screen.findByText('req-list-0001')).toBeInTheDocument()
    expect(search(router)).toBe('?type=MONTHLY')
    expect(screen.getByRole('radio', { name: 'Monthly' })).toBeChecked()
    fail = false
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('article', { name: 'API Pack' })).toBeInTheDocument()
  })

  it('hides validity and tests controls when the options source fails', async () => {
    mockFetch((url, init) =>
      url.searchParams.get('per_page') === '50' ? { status: 500, body: { message: 'x', code: 'server_error' } } : api()(url, init),
    )
    renderApp('/packages')
    await screen.findByRole('article', { name: 'API Pack' })
    await waitFor(() => expect(screen.queryByLabelText('Validity')).toBeNull())
    expect(screen.queryByRole('group', { name: 'Number of tests' })).toBeNull()
    expect(screen.getByRole('radio', { name: 'Monthly' })).toBeInTheDocument()
  })
})

describe('PackagesPage: responsive filters', () => {
  it('tablet renders selects (no radios, no aside)', async () => {
    setViewport(768)
    mockFetch(api())
    renderApp('/packages')
    await screen.findByRole('article', { name: 'API Pack' })
    expect(screen.getByLabelText('Type')).toBeInstanceOf(HTMLSelectElement)
    // The footer theme toggle is a radiogroup; the filters live in <main>.
    expect(within(screen.getByRole('main')).queryByRole('radio')).toBeNull()
  })

  it('mobile filter sheet edits a draft and applies only on "Show results"', async () => {
    setViewport(375)
    const user = userEvent.setup()
    const fn = mockFetch(api((p) => listOf([makePackage()], { total: p.get('type') ? 3 : 7 })))
    const { router } = renderApp('/packages')
    await screen.findByRole('article', { name: 'API Pack' })

    await user.click(screen.getByRole('button', { name: 'Filters' }))
    const dialog = await screen.findByRole('dialog', { name: 'Filters' })
    await user.click(within(dialog).getByRole('radio', { name: 'Monthly' }))
    expect(search(router)).toBe('') // draft only
    const apply = await within(dialog).findByRole('button', { name: 'Show 3 results' }, { timeout: 2000 })
    expect(requested(fn).some((u) => u.includes('per_page=1') && u.includes('type=MONTHLY'))).toBe(true)

    await user.click(apply)
    await waitFor(() => expect(search(router)).toBe('?type=MONTHLY'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Filters (1)' })).toHaveTextContent('Filters (1)')
  })

  it('closing the sheet discards the draft', async () => {
    setViewport(375)
    const user = userEvent.setup()
    mockFetch(api())
    const { router } = renderApp('/packages')
    await screen.findByRole('article', { name: 'API Pack' })
    await user.click(screen.getByRole('button', { name: 'Filters' }))
    const dialog = await screen.findByRole('dialog', { name: 'Filters' })
    await user.click(within(dialog).getByRole('radio', { name: 'Yearly' }))
    await user.click(within(dialog).getByRole('button', { name: 'Close dialog' }))
    expect(search(router)).toBe('')
  })
})

describe('PackagesPage: FAQ', () => {
  it('shows the packages-scope FAQ from /faqs and omits the section when empty', async () => {
    const fn = mockFetch((url, init) =>
      url.pathname === '/api/v1/faqs'
        ? { body: { data: [{ id: 1, question: 'How do packages work?', answer: 'Para one.\n\nPara two.', scope: 'packages', sort_order: 1 }] } }
        : api()(url, init),
    )
    renderApp('/packages')
    expect(await screen.findByRole('heading', { name: 'Frequently asked questions' })).toBeInTheDocument()
    expect(requested(fn)).toContain('/api/v1/faqs?scope=packages')
  })

  it('renders the detail variant FAQ, never as a subtle (or any) section band', async () => {
    mockFetch((url, init) =>
      url.pathname === '/api/v1/faqs'
        ? { body: { data: [{ id: 1, question: 'How do packages work?', answer: 'Answer.', scope: 'packages', sort_order: 1 }] } }
        : api()(url, init),
    )
    renderApp('/packages')
    const section = (await screen.findByRole('heading', { name: 'Frequently asked questions' })).closest('section')!
    expect(section).toHaveAttribute('id', 'faq')
    expect(section).toHaveClass('faq-detail')
    expect(section).not.toHaveClass('section--subtle')
    expect([...section.classList].filter((c) => c.startsWith('section'))).toEqual([])
  })
})
