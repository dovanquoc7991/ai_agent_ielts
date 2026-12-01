import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/renderApp'
import { listOf, mockFetch, requested, resetViewport, setViewport, type Handler } from '../test/helpers'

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
  resetViewport()
  document.documentElement.classList.remove('js-reveal')
  window.localStorage.clear()
})

/*
 * Fake IntersectionObserver (as in components/motion/motion.test.tsx). Reveal caches one
 * module-level observer, so instances are kept for the whole file and never reset.
 */
type IOCallback = (entries: Array<Partial<IntersectionObserverEntry>>) => void
const observers: Array<{ cb: IOCallback; targets: Set<Element> }> = []
class FakeIO {
  cb: IOCallback
  targets = new Set<Element>()
  constructor(cb: IOCallback) {
    this.cb = cb
    observers.push(this)
  }
  observe(el: Element) {
    this.targets.add(el)
  }
  unobserve(el: Element) {
    this.targets.delete(el)
  }
  disconnect() {
    this.targets.clear()
  }
}
const intersect = (el: Element) =>
  act(() => {
    for (const o of observers) if (o.targets.has(el)) o.cb([{ target: el, isIntersecting: true }])
  })

const precedes = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

/** The four "How it works" cards, in DOM order. */
async function stepCards(title: string) {
  const heading = await screen.findByRole('heading', { level: 2, name: title })
  const section = heading.closest('section')!
  const list = section.querySelector('ol')!
  expect(list).not.toBeNull()
  return { section, list, cards: within(list).getAllByRole('listitem') }
}

describe('OverviewPage', () => {
  it('renders the hero slider from settings with its CTAs and all sections in order', async () => {
    mockFetch(api({ settings: { hero_title: 'Practice for IELTS', hero_subtitle: 'Custom subtitle' } }))
    renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Practice for IELTS' })).toBeInTheDocument()
    expect(screen.getByText('Custom subtitle')).toBeInTheDocument()
    const hero = screen.getByRole('heading', { level: 1 }).closest('section')!
    expect(within(hero).getByRole('link', { name: 'Explore packages' })).toHaveAttribute('href', '/packages')
    const learn = screen.getByRole('link', { name: 'Learn more' })
    expect(learn).toHaveAttribute('href', '#latest-tests')
    // the slide art is decorative
    expect(hero.querySelector('.hslide[data-active="true"] svg')).toHaveAttribute('aria-hidden', 'true')
    const headings = within(screen.getByRole('main')).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings).toEqual([
      '4 steps to master IELTS with us',
      'Latest IELTS tests',
      'Learn smarter with flashcards and games',
      'Get instant feedback on your Writing and Speaking',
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
    expect(within(carousel).getByRole('heading', { level: 2, name: 'Examiner-style feedback on every essay and answer' })).toBeInTheDocument()
    expect(within(slides[1] as HTMLElement).getByText('Coming soon')).toBeInTheDocument()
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
      await screen.findByText('Choose a package by number of tests or by time, and practice when it suits you.'),
    ).toBeInTheDocument()
  })

  it('has no featured packages section and never requests featured packages', async () => {
    const fn = mockFetch(api())
    renderApp('/')
    await screen.findByRole('heading', { name: '4 steps to master IELTS with us' })
    expect(screen.queryByRole('heading', { name: 'Featured packages' })).toBeNull()
    expect(document.getElementById('featured')).toBeNull()
    expect(requested(fn).some((u) => u.includes('featured=1'))).toBe(false)
  })

  it('has no "At a glance" strip below the slider', async () => {
    mockFetch(api({ total: 4 }))
    renderApp('/')
    await screen.findByRole('heading', { name: '4 steps to master IELTS with us' })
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
    expect(within(section).getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/contact')
  })

  it('omits the FAQ section when the list is empty or the request fails', async () => {
    mockFetch(api({ faqs: [] }))
    const first = renderApp('/')
    await screen.findByRole('heading', { name: '4 steps to master IELTS with us' })
    expect(screen.queryByRole('heading', { name: 'Frequently asked questions' })).toBeNull()
    first.unmount()

    mockFetch((url, init) =>
      url.pathname === '/api/v1/faqs' ? { status: 500, body: { message: 'x', code: 'server_error' } } : api()(url, init),
    )
    renderApp('/')
    await screen.findByRole('heading', { name: '4 steps to master IELTS with us' })
    expect(screen.queryByRole('heading', { name: 'Frequently asked questions' })).toBeNull()
  })

  it('How it works is an ordered list of four steps and copy never implies teaching or invents stats', async () => {
    mockFetch(api({ faqs: [{ id: 1, question: 'Q?', answer: 'A.', scope: 'home', sort_order: 1 }] }))
    renderApp('/')
    await screen.findByRole('heading', { name: '4 steps to master IELTS with us' })
    const list = screen.getByRole('heading', { name: '4 steps to master IELTS with us' }).closest('section')!.querySelector('ol')!
    expect(list.querySelectorAll('li')).toHaveLength(4)
    const text = document.body.textContent ?? ''
    expect(text).not.toMatch(/\b(course|lesson|tutor|teacher|guarantee|testimonial)s?\b/i)
    expect(text).not.toMatch(/\d+\s*(\+|%)?\s*(students|users|learners)/i)
  })

  it('places How it works after the hero and before the Latest IELTS tests section', async () => {
    mockFetch(api({ settings: { hero_title: 'Practice for IELTS' } }))
    renderApp('/')
    const hero = (await screen.findByRole('heading', { level: 1, name: 'Practice for IELTS' })).closest('section')!
    const how = screen.getByRole('heading', { level: 2, name: '4 steps to master IELTS with us' })
    const latest = screen.getByRole('heading', { level: 2, name: 'Latest IELTS tests' })
    expect(hero.contains(how)).toBe(false)
    expect(precedes(hero, how)).toBe(true)
    expect(precedes(how, latest)).toBe(true)
    expect(precedes(how.closest('section')!, latest.closest('section')!)).toBe(true)
  })

  it('renders four step cards with numeral, hidden step label, h3 title, body text and decorative art', async () => {
    mockFetch(api())
    renderApp('/')
    const { cards } = await stepCards('4 steps to master IELTS with us')
    expect(cards).toHaveLength(4)
    const titles = ['Create an account', 'Select a package', 'Pay', 'Access']
    const texts = [
      'Register with your email so your purchases stay in one place.',
      'Compare packages and choose the one that fits how you practice.',
      'Check out and pay. Your order shows its payment status at every step.',
      'Once payment is confirmed, your package is activated on your account.',
    ]
    cards.forEach((card, i) => {
      const n = i + 1
      const numeral = within(card).getByText(`0${n}`, { selector: '.step-card__num > span' })
      expect(numeral).toHaveAttribute('aria-hidden', 'true')
      const label = within(card).getByText(`Step ${n}`)
      expect(label).toHaveClass('visually-hidden')
      expect(within(card).getByRole('heading', { level: 3, name: titles[i] })).toBeInTheDocument()
      expect(within(card).getByText(texts[i])).toBeInTheDocument()
      const art = card.querySelector('.step-card__art svg')
      expect(art).not.toBeNull()
      expect(art).toHaveAttribute('aria-hidden', 'true')
      // every svg in the card is decorative
      card.querySelectorAll(':scope > svg, .step-card__art > svg').forEach((svg) => expect(svg).toHaveAttribute('aria-hidden', 'true'))
      // the visually hidden label is announced before the title
      expect(precedes(label, within(card).getByRole('heading', { level: 3 }))).toBe(true)
    })
  })

  it('alternates the step card tones a, b, a, b', async () => {
    mockFetch(api())
    renderApp('/')
    const { cards } = await stepCards('4 steps to master IELTS with us')
    const tones = cards.map((c) => (c.classList.contains('step-card--a') ? 'a' : c.classList.contains('step-card--b') ? 'b' : '?'))
    expect(tones).toEqual(['a', 'b', 'a', 'b'])
    cards.forEach((c) => expect(c).toHaveClass('step-card'))
  })

  it('renders the How it works copy in Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockFetch(api())
    renderApp('/')
    const { section, cards } = await stepCards('4 bước để chinh phục IELTS cùng chúng tôi')
    // no overline above the title
    expect(section.querySelector('.section__overline')).toBeNull()
    expect(within(section).getByText('IELTS', { selector: '.section__hl' })).toBeInTheDocument()
    expect(within(section).getByText('Từ đăng ký đến khi gói được kích hoạt chỉ với bốn bước đơn giản')).toHaveClass('section__tagline')
    const titles = ['Tạo tài khoản', 'Chọn gói', 'Thanh toán', 'Truy cập']
    cards.forEach((card, i) => {
      expect(within(card).getByText(`Bước ${i + 1}`)).toHaveClass('visually-hidden')
      expect(within(card).getByRole('heading', { level: 3, name: titles[i] })).toBeInTheDocument()
    })
    expect(within(cards[0]).getByText('Đăng ký bằng email để mọi giao dịch mua của bạn được lưu ở cùng một nơi.')).toBeInTheDocument()
    // status pills drawn inside the decorative art (aria-hidden svg text)
    expect(within(cards[2]).getByText('Đã thanh toán').closest('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(within(cards[3]).getByText('Đã kích hoạt').closest('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(within(section).queryByText(/^Step \d$/)).toBeNull()
    expect(within(section).queryByText('Paid')).toBeNull()
    expect(within(section).queryByText('Active')).toBeNull()
  })

  it('renders the English art pills Paid and Active inside decorative svgs', async () => {
    mockFetch(api())
    renderApp('/')
    const { cards } = await stepCards('4 steps to master IELTS with us')
    expect(within(cards[2]).getByText('Paid').closest('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(within(cards[3]).getByText('Active').closest('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('alternates the section band tones: how default, latest subtle, play default, ai subtle, faq default, contact subtle', async () => {
    mockFetch(api({ faqs: [{ id: 1, question: 'Q?', answer: 'A.', scope: 'home', sort_order: 1 }] }))
    renderApp('/')
    await screen.findByRole('heading', { name: 'Frequently asked questions' })
    const ids = ['how-it-works', 'latest-tests', 'play-learn', 'ai-feedback', 'faq', 'get-advice']
    const sections = ids.map((id) => document.getElementById(id)!)
    sections.forEach((s) => expect(s).not.toBeNull())
    // DOM order
    for (let i = 1; i < sections.length; i++) expect(precedes(sections[i - 1], sections[i])).toBe(true)
    const tone = (s: Element) => [...s.classList].filter((c) => c.startsWith('section--'))
    expect(sections.map(tone)).toEqual([
      ['section--default'],
      ['section--subtle'],
      ['section--default'],
      ['section--subtle'],
      ['section--default'],
      ['section--subtle'],
    ])
  })

  it('step cards: only the art svg (no decorative background), art after the body text', async () => {
    mockFetch(api())
    renderApp('/')
    const { list, cards } = await stepCards('4 steps to master IELTS with us')
    expect(list).toHaveClass('steps')
    cards.forEach((card) => {
      const svgs = card.querySelectorAll('svg')
      const art = card.querySelector('.step-card__art')!
      // the art svg is the only svg, and it is not nested (no background decor svg)
      expect(svgs).toHaveLength(1)
      expect(art.contains(svgs[0])).toBe(true)
      expect(svgs[0].parentElement).toBe(art)
      expect(card.querySelector('.step-card__decor, .step-decor')).toBeNull()
      const text = card.querySelector('.step-card__text')!
      expect(precedes(text, art)).toBe(true)
      expect(card.querySelector('.step-card__body')!.lastElementChild).toBe(art)
    })
  })

  it('each step card is its own Reveal, so every card rises when it scrolls into view', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    mockFetch(api())
    renderApp('/')
    const { list, cards } = await stepCards('4 steps to master IELTS with us')
    expect(list).not.toHaveClass('reveal')
    cards.forEach((c) => {
      expect(c).toHaveClass('reveal')
      expect(c).not.toHaveClass('is-in')
    })
    // revealing one card leaves the others hidden until they scroll in
    intersect(cards[2])
    expect(cards.map((c) => c.classList.contains('is-in'))).toEqual([false, false, true, false])
    cards.forEach((c) => intersect(c))
    cards.forEach((c) => expect(c).toHaveClass('is-in'))
  })

  it('only How it works staggers its cards: panels 3-5 have no Reveal', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    mockFetch(api())
    renderApp('/')
    const { cards } = await stepCards('4 steps to master IELTS with us')
    cards.forEach((c) => expect(c).toHaveClass('reveal'))
    for (const id of ['latest-tests', 'play-learn', 'ai-feedback']) {
      const section = document.getElementById(id)!
      expect(section).not.toBeNull()
      expect(section.querySelectorAll('.reveal')).toHaveLength(0)
    }
  })

  it('under prefers-reduced-motion the step cards have no reveal class', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    setViewport(1280, true)
    mockFetch(api())
    renderApp('/')
    const { list, cards } = await stepCards('4 steps to master IELTS with us')
    expect(list).not.toHaveClass('reveal')
    cards.forEach((c) => expect(c).not.toHaveClass('reveal'))
    expect(list).toHaveClass('steps')
    expect(document.documentElement).not.toHaveClass('js-reveal')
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
