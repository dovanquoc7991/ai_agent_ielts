import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/renderApp'
import { listOf, mockFetch, requested, type Handler } from '../test/helpers'

interface Opts {
  settings?: Record<string, unknown>
  total?: number
  faqs?: unknown[]
}

function api(o: Opts = {}): Handler {
  return (url) => {
    if (url.pathname === '/api/v1/settings/public') {
      return { body: { data: { site_name: 'Test Site', ...o.settings } } }
    }
    if (url.pathname === '/api/v1/faqs') return { body: { data: o.faqs ?? [] } }
    if (url.pathname === '/api/v1/packages') {
      if (url.searchParams.get('per_page') === '1') {
        return { body: listOf([], { total: o.total ?? 4 }) }
      }
    }
    return undefined
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

const precedes = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

describe('OverviewPage', () => {
  it('renders the hero slider from settings with its CTAs and all sections in order', async () => {
    mockFetch(api({ settings: { hero_title: 'Practice for IELTS', hero_subtitle: 'Custom subtitle' } }))
    renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Practice for IELTS' })).toBeInTheDocument()
    expect(screen.getByText('Custom subtitle')).toBeInTheDocument()
    const hero = screen.getByRole('heading', { level: 1 }).closest('section')!
    expect(within(hero).getByRole('link', { name: 'Explore plans' })).toHaveAttribute('href', '/packages')
    const learn = screen.getByRole('link', { name: 'Learn more' })
    expect(learn).toHaveAttribute('href', '#library')
    // the slide art is decorative
    expect(hero.querySelector('.hslide[data-active="true"] svg')).toHaveAttribute('aria-hidden', 'true')
    const headings = within(screen.getByRole('main')).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings).toEqual([
      'The latest test library',
      'Practice that becomes a habit',
      'Our commitment to quality',
      'Get advice today',
    ])
    // The contact panel replaced the old package CTA and is the last top-level section (its contact
    // card is a nested region).
    const sections = within(screen.getByRole('main'))
      .getAllByRole('region')
      .filter((r) => !r.parentElement?.closest('section'))
    expect(sections.at(-1)).toHaveAttribute('id', 'get-advice')
    expect(screen.queryByText('Find the package that fits your practice')).toBeNull()
  })

  it('hero slider smoke: a labelled 4-slide carousel with one active slide, controls and a single h1', async () => {
    const user = userEvent.setup()
    mockFetch(api({ settings: { hero_title: 'Practice for IELTS' } }))
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'Practice for IELTS' })
    const carousel = screen.getByRole('region', { name: 'Highlights' })
    expect(carousel).toHaveAttribute('aria-roledescription', 'carousel')
    const slides = carousel.querySelectorAll('[aria-roledescription="slide"]')
    expect(slides).toHaveLength(4)
    expect(slides[0]).toHaveAttribute('aria-label', '1 of 4')
    expect(slides[0]).not.toHaveAttribute('inert')
    expect(slides[1]).toHaveAttribute('inert')
    expect(document.querySelectorAll('h1')).toHaveLength(1)
    expect(within(carousel).queryByRole('button', { name: /pause|play/i })).toBeNull()
    await user.click(within(carousel).getByRole('button', { name: 'Next slide' }))
    expect(slides[1]).not.toHaveAttribute('inert')
    expect(within(carousel).getByRole('heading', { level: 2, name: 'Mock tests built around the real exam' })).toBeInTheDocument()
    expect(within(carousel).getByRole('button', { name: 'Go to slide 2' })).toHaveAttribute('aria-current', 'true')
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
      await screen.findByText('Your online IELTS test room: sit realistic mock tests, see your estimated band and know what to improve next.'),
    ).toBeInTheDocument()
  })

  it('has no featured packages section and never requests featured packages', async () => {
    const fn = mockFetch(api())
    renderApp('/')
    await screen.findByRole('heading', { name: 'The latest test library' })
    expect(screen.queryByRole('heading', { name: 'Featured packages' })).toBeNull()
    expect(document.getElementById('featured')).toBeNull()
    expect(requested(fn).some((u) => u.includes('featured=1'))).toBe(false)
  })

  it('has no "At a glance" strip below the slider', async () => {
    mockFetch(api({ total: 4 }))
    renderApp('/')
    await screen.findByRole('heading', { name: 'The latest test library' })
    expect(screen.queryByRole('region', { name: 'At a glance' })).toBeNull()
    expect(screen.queryByText('Active packages')).toBeNull()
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
    // The header offers the FAQ panel only when there is one.
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'FAQ' })).toHaveAttribute('href', '/#faq')
  })

  it('omits the FAQ section when the list is empty or the request fails', async () => {
    mockFetch(api({ faqs: [] }))
    const first = renderApp('/')
    await screen.findByRole('heading', { name: 'The latest test library' })
    expect(screen.queryByRole('heading', { name: 'Frequently asked questions' })).toBeNull()
    first.unmount()

    mockFetch((url, init) =>
      url.pathname === '/api/v1/faqs' ? { status: 500, body: { message: 'x', code: 'server_error' } } : api()(url, init),
    )
    renderApp('/')
    await screen.findByRole('heading', { name: 'The latest test library' })
    expect(screen.queryByRole('heading', { name: 'Frequently asked questions' })).toBeNull()
  })

  it('gives every header tab a panel to scroll to, in page order, on alternating bands', async () => {
    mockFetch(api({ faqs: [{ id: 1, question: 'Q?', answer: 'A.', scope: 'home', sort_order: 1 }] }))
    renderApp('/')
    await screen.findByRole('heading', { name: 'Frequently asked questions' })
    const ids = ['top', 'library', 'practice', 'commitments', 'faq', 'get-advice']
    const panels = ids.map((id) => document.getElementById(id)!)
    panels.slice(1).forEach((panel, i) => expect(precedes(panels[i], panel)).toBe(true))
    expect(panels.slice(1).map((p) => p.classList.contains('section--subtle'))).toEqual([true, false, true, false, true])
  })

  it('shows one recording beside the text in the library and practice panels, and a card per commitment', async () => {
    mockFetch(api())
    renderApp('/')
    await screen.findByRole('heading', { name: 'The latest test library' })
    for (const id of ['library', 'practice']) {
      expect(document.getElementById(id)!.querySelectorAll('.showcase__media > *')).toHaveLength(1)
    }
    const commitments = within(document.getElementById('commitments')!)
    expect(commitments.getAllByRole('listitem')).toHaveLength(6)
    expect(commitments.getByRole('heading', { level: 3, name: 'True to the IELTS format' })).toBeInTheDocument()
  })

  it('choosing a header tab moves to that panel and marks focus on its heading', async () => {
    const user = userEvent.setup()
    mockFetch(api())
    const { router } = renderApp('/')
    await screen.findByRole('heading', { name: 'The latest test library' })
    const nav = screen.getByRole('navigation', { name: 'Main' })
    await user.click(within(nav).getByRole('link', { name: 'Commitments' }))
    expect(router.state.location.hash).toBe('#commitments')
    expect(screen.getByRole('heading', { name: 'Our commitment to quality' })).toHaveFocus()
  })

  it('arriving from another page with a panel in the address focuses that panel', async () => {
    mockFetch(api())
    renderApp('/#practice')
    const heading = await screen.findByRole('heading', { name: 'Practice that becomes a habit' })
    expect(heading).toHaveFocus()
  })

  it('keeps focus on the panel heading when a header tab is chosen on another page', async () => {
    const user = userEvent.setup()
    mockFetch(api())
    renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    const nav = screen.getByRole('navigation', { name: 'Main' })
    await user.click(within(nav).getByRole('link', { name: 'Library' }))
    expect(await screen.findByRole('heading', { name: 'The latest test library' })).toHaveFocus()
  })

  it('renders the panels in Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockFetch(api())
    renderApp('/')
    expect(await screen.findByRole('heading', { name: 'Thư viện đề thi mới nhất' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cam kết về chất lượng' })).toBeInTheDocument()
  })

  it('ends with the contact panel and its form, with no old package CTA', async () => {
    mockFetch(api())
    renderApp('/')
    const panel = (await screen.findByRole('heading', { level: 2, name: 'Get advice today' })).closest('section')!
    expect(within(panel).getByRole('form', { name: 'Send us your question' })).toBeInTheDocument()
    expect(document.getElementById('get-started')).toBeNull()
    expect(panel.parentElement?.lastElementChild).toBe(panel)
  })
})
