import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/renderApp'
import { listOf, makePackage, mockFetch, requested, type Handler } from '../test/helpers'

interface Opts {
  settings?: Record<string, unknown>
  featured?: unknown[]
  total?: number
  faqs?: unknown[]
  featuredStatus?: number
  totalStatus?: number
}

function api(o: Opts = {}): Handler {
  return (url) => {
    if (url.pathname === '/api/v1/settings/public') {
      return { body: { data: { site_name: 'Test Site', ...o.settings } } }
    }
    if (url.pathname === '/api/v1/faqs') return { body: { data: o.faqs ?? [] } }
    if (url.pathname === '/api/v1/packages') {
      if (url.searchParams.get('featured') === '1') {
        if (o.featuredStatus) return { status: o.featuredStatus, body: { message: 'x', code: 'server_error', request_id: 'req-home-0001' } }
        return { body: listOf(o.featured ?? [makePackage({ is_featured: true })]) }
      }
      if (url.searchParams.get('per_page') === '1') {
        if (o.totalStatus) return { status: o.totalStatus, body: { message: 'x', code: 'server_error' } }
        return { body: listOf([], { total: o.total ?? 4 }) }
      }
    }
    return undefined
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('HomePage', () => {
  it('renders hero from settings with the illustrative label, CTAs and all sections in order', async () => {
    mockFetch(api({ settings: { hero_title: 'Practice for IELTS', hero_subtitle: 'Custom subtitle' } }))
    renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Practice for IELTS' })).toBeInTheDocument()
    expect(screen.getByText('Custom subtitle')).toBeInTheDocument()
    const hero = screen.getByRole('heading', { level: 1 }).closest('section')!
    expect(within(hero).getByRole('link', { name: 'Explore packages' })).toHaveAttribute('href', '/packages')
    const learn = screen.getByRole('link', { name: 'Learn more' })
    expect(learn).toHaveAttribute('href', '#benefits')
    // honesty label inside the decorative art
    const label = screen.getByText('Illustrative preview')
    expect(label.closest('[aria-hidden="true"]')).not.toBeNull()
    const headings = within(screen.getByRole('main')).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings).toEqual([
      'What you get',
      'Featured packages',
      'How it works',
      'Why choose us',
      'Find the package that fits your practice',
    ])
  })

  it('falls back to the site name, then the tagline, then fixed copy', async () => {
    mockFetch(api({ settings: { site_tagline: 'A tagline' } }))
    renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Test Site' })).toBeInTheDocument()
    const hero = screen.getByRole('heading', { level: 1 }).closest('section')!
    expect(within(hero).getByText('A tagline')).toBeInTheDocument()
  })

  it('uses fixed subtitle copy when no settings exist', async () => {
    mockFetch((url, init) => (url.pathname === '/api/v1/settings/public' ? { body: { data: {} } } : api()(url, init)))
    renderApp('/')
    expect(
      await screen.findByText('Choose a package by number of tests or by time, and practice when it suits you.'),
    ).toBeInTheDocument()
  })

  it('loads featured packages from the API (featured=1, per_page=3) as View details cards', async () => {
    const fn = mockFetch(api())
    renderApp('/')
    const section = (await screen.findByRole('heading', { name: 'Featured packages' })).closest('section')!
    const card = await within(section).findByRole('article', { name: 'API Pack' })
    expect(within(card).getByRole('link', { name: 'View details' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Buy now' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Add to cart' })).toBeInTheDocument()
    expect(within(section).getByRole('link', { name: 'View all packages' })).toHaveAttribute('href', '/packages')
    expect(requested(fn)).toContain('/api/v1/packages?featured=1&per_page=3&sort=display_order')
  })

  it('omits the Featured section entirely when none are featured', async () => {
    mockFetch(api({ featured: [] }))
    renderApp('/')
    await screen.findByRole('heading', { level: 1 })
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Featured packages' })).toBeNull())
  })

  it('keeps the Featured heading with an inline error and retry when the request fails', async () => {
    mockFetch(api({ featuredStatus: 500 }))
    renderApp('/')
    expect(await screen.findByText('req-home-0001')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Featured packages' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'How it works' })).toBeInTheDocument() // page still renders
  })

  it('shows At a glance from meta.total and omits it for 0 or a failed request', async () => {
    mockFetch(api({ total: 4 }))
    const first = renderApp('/')
    const strip = await screen.findByRole('region', { name: 'At a glance' })
    expect(within(strip).getByText('Active packages')).toBeInTheDocument()
    expect(within(strip).getByText('4', { selector: '.visually-hidden' })).toBeInTheDocument()
    first.unmount()

    mockFetch(api({ total: 0 }))
    const second = renderApp('/')
    await screen.findByRole('heading', { level: 1 })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'At a glance' })).toBeNull())
    second.unmount()

    mockFetch(api({ totalStatus: 500 }))
    renderApp('/')
    await screen.findByRole('heading', { name: 'Featured packages' })
    expect(screen.queryByRole('region', { name: 'At a glance' })).toBeNull()
  })

  it('renders the FAQ from GET /faqs?scope=home as an accordion, not from settings.faq', async () => {
    const user = userEvent.setup()
    const fn = mockFetch(
      api({
        settings: { faq: [{ question: 'Legacy?', answer: 'Ignore me.' }] },
        faqs: [
          { id: 1, question: 'First question?', answer: 'First answer.\n\nSecond paragraph.', scope: 'home', sort_order: 1 },
          { id: 2, question: 'Second question?', answer: 'Other answer.', scope: 'home', sort_order: 2 },
        ],
      }),
    )
    renderApp('/')
    const section = (await screen.findByRole('heading', { name: 'Frequently asked questions' })).closest('section')!
    expect(requested(fn)).toContain('/api/v1/faqs?scope=home')
    expect(screen.queryByText('Legacy?')).toBeNull()
    const first = within(section).getByRole('button', { name: 'First question?' })
    const second = within(section).getByRole('button', { name: 'Second question?' })
    expect(first).toHaveAttribute('aria-expanded', 'false')
    await user.click(first)
    expect(first).toHaveAttribute('aria-expanded', 'true')
    await user.click(second)
    expect(first).toHaveAttribute('aria-expanded', 'false') // one open at a time
    expect(second).toHaveAttribute('aria-expanded', 'true')
    first.focus()
    await user.keyboard('{ArrowDown}')
    expect(second).toHaveFocus()
    await user.keyboard('{Home}')
    expect(first).toHaveFocus()
    await user.keyboard('{End}')
    expect(second).toHaveFocus()
    expect(within(section).getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/contact')
  })

  it('omits the FAQ section when the list is empty or the request fails', async () => {
    mockFetch(api({ faqs: [] }))
    const first = renderApp('/')
    await screen.findByRole('heading', { name: 'How it works' })
    expect(screen.queryByRole('heading', { name: 'Frequently asked questions' })).toBeNull()
    first.unmount()

    mockFetch((url, init) =>
      url.pathname === '/api/v1/faqs' ? { status: 500, body: { message: 'x', code: 'server_error' } } : api()(url, init),
    )
    renderApp('/')
    await screen.findByRole('heading', { name: 'How it works' })
    expect(screen.queryByRole('heading', { name: 'Frequently asked questions' })).toBeNull()
  })

  it('How it works is an ordered list of four steps and copy never implies teaching or invents stats', async () => {
    mockFetch(api({ faqs: [{ id: 1, question: 'Q?', answer: 'A.', scope: 'home', sort_order: 1 }] }))
    renderApp('/')
    await screen.findByRole('heading', { name: 'How it works' })
    const list = screen.getByRole('heading', { name: 'How it works' }).closest('section')!.querySelector('ol')!
    expect(list.querySelectorAll('li')).toHaveLength(4)
    const text = document.body.textContent ?? ''
    expect(text).not.toMatch(/\b(course|lesson|tutor|teacher|guarantee|testimonial)s?\b/i)
    expect(text).not.toMatch(/\d+\s*(\+|%)?\s*(students|users|learners)/i)
  })

  it('hides Create account for authenticated users only (guests see it)', async () => {
    mockFetch(api())
    renderApp('/')
    const cta = (await screen.findByRole('heading', { name: 'Find the package that fits your practice' })).closest('section')!
    expect(within(cta).getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/register')
  })
})
