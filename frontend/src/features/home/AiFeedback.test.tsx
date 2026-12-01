import { act, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, resetViewport, setViewport, type Handler } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'

/*
 * Section order (ai-feedback after play-learn, before faq) and the subtle band tone are covered in
 * pages/OverviewPage.test.tsx; this file covers the panel content, i18n and motion hooks.
 */

const api: Handler = (url) => {
  if (url.pathname === '/api/v1/settings/public') return { body: { data: { site_name: 'Test Site' } } }
  if (url.pathname === '/api/v1/faqs') {
    return { body: { data: [{ id: 1, question: 'Q?', answer: 'A.', scope: 'home', sort_order: 1 }] } }
  }
  return undefined
}

/* Fake IntersectionObserver (pattern from pages/OverviewPage.test.tsx). */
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
const setIntersecting = (el: Element, isIntersecting: boolean) =>
  act(() => {
    for (const o of observers) if (o.targets.has(el)) o.cb([{ target: el, isIntersecting }])
  })

async function renderSection(title = 'Get instant feedback on your Writing and Speaking') {
  mockFetch(api)
  renderApp('/')
  const heading = await screen.findByRole('heading', { level: 2, name: title })
  const section = document.getElementById('ai-feedback')!
  expect(section).not.toBeNull()
  return { heading, section, body: section.querySelector('.ai__body')! }
}

afterEach(() => {
  vi.unstubAllGlobals()
  resetViewport()
  document.documentElement.classList.remove('js-reveal')
  window.localStorage.clear()
})

const CARDS = [
  {
    title: 'Writing feedback',
    text: 'Submit a Task 1 or Task 2 essay and see an estimated band, with comments right next to your sentences.',
  },
  {
    title: 'Speaking feedback',
    text: 'Record your answer and get notes on fluency and pronunciation, with a transcript of what you said.',
  },
]

const STEPS = [
  { title: 'Submit', text: 'Upload an essay or record a spoken answer.' },
  { title: 'AI analyses', text: 'AI reviews your work against the IELTS marking criteria.' },
  { title: 'Get your report', text: 'See an estimated band, highlights and what to work on next.' },
]

describe('AiFeedback', () => {
  it('is a labelled section with a highlighted h2, a Coming soon badge and the tagline', async () => {
    const { heading, section } = await renderSection()
    expect(section.tagName).toBe('SECTION')
    expect(section).toHaveAttribute('aria-labelledby', 'ai-heading')
    expect(heading).toHaveAttribute('id', 'ai-heading')
    expect(section.contains(heading)).toBe(true)
    expect(heading.querySelector('.section__hl')).toHaveTextContent(/^Writing and Speaking$/)
    expect(within(section).getByText('Coming soon')).toHaveClass('badge')
    expect(
      within(section).getByText(
        'AI reads your essays and listens to your answers, then shows an estimated band and what to improve. Planned for a future update.',
      ),
    ).toHaveClass('section__tagline')
  })

  it('frames scores as estimates, not official results, in the note line', async () => {
    const { section } = await renderSection()
    const note = section.querySelector('.ai__note')!
    expect(note).not.toBeNull()
    expect(note).toHaveTextContent(/^Scores are AI estimates to guide practice, not official IELTS results\.$/)
  })

  it('renders the Writing and Speaking cards with a hidden coming-soon suffix and text, no checklists', async () => {
    const { section } = await renderSection()
    const cards = CARDS.map((c) => {
      const h3 = within(section).getByRole('heading', { level: 3, name: `${c.title} (coming soon)` })
      expect(h3.querySelector('.visually-hidden')).toHaveTextContent(/^\(coming soon\)$/)
      const card = h3.closest('.ai-card')! as HTMLElement
      expect(card).not.toBeNull()
      expect(within(card).getByText(c.text)).toHaveClass('ai-card__text')
      expect(within(card).queryAllByRole('listitem')).toHaveLength(0)
      expect(card.querySelector('ul')).toBeNull()
      return card
    })
    expect(cards[0]).not.toBe(cards[1])
  })

  it('shows two boxed cards (art first, then h3 and text) and the zig-zag rows are gone', async () => {
    const { section } = await renderSection()
    expect(section.querySelector('.ai__rows, .ai-row, .ai-row__stage')).toBeNull()
    const cards = [...section.querySelectorAll('.ai__cards > .ai-card')]
    expect(cards.map((c) => [...c.classList])).toEqual([
      ['ai-card', 'ai-card--writing', 'ai-card--a'],
      ['ai-card', 'ai-card--speaking', 'ai-card--b'],
    ])
    cards.forEach((card) => {
      expect([...card.children].map((c) => c.className)).toEqual(['ai-card__art', 'ai-card__title', 'ai-card__text'])
      const art = card.querySelector('.ai-card__art')!
      expect(art.querySelectorAll('svg')).toHaveLength(1)
      expect(art.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    })
  })

  it('wraps the timeline in one full-width card placed after the two cards', async () => {
    const { section } = await renderSection()
    const timeline = section.querySelector('.ai__timeline')!
    expect(timeline).not.toBeNull()
    expect(timeline.querySelector('ol.ai__steps')).not.toBeNull()
    // a sibling of the cards grid (not one of its columns), and after it
    const grid = section.querySelector('.ai__cards')!
    expect(timeline.parentElement).toBe(grid.parentElement)
    expect(grid.compareDocumentPosition(timeline) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('lists three steps as a timeline: a labelled ordered list with a decorative numeral node each', async () => {
    const { section } = await renderSection()
    const list = section.querySelector('ol.ai__steps')! as HTMLElement
    expect(list).not.toBeNull()
    expect(list).toHaveAttribute('role', 'list')
    expect(list).toHaveAccessibleName('How AI feedback works')
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    items.forEach((item, i) => {
      // the coming-soon suffix is on the two card h3s only, not on the steps
      const h3 = within(item).getByRole('heading', { level: 3, name: STEPS[i].title })
      expect(h3.querySelector('.visually-hidden')).toBeNull()
      const num = item.querySelector('.ai-step__num')!
      // the node comes first, then the art, title and text
      expect(item.firstElementChild).toBe(num)
      expect(item.querySelector('.ai-step__content > .ai-step__art svg')).toHaveAttribute('aria-hidden', 'true')
      expect(num).toHaveAttribute('aria-hidden', 'true')
      expect(num).toHaveTextContent(new RegExp(`^${i + 1}$`))
      const text = item.querySelectorAll('.ai-step__text')
      expect(text).toHaveLength(1)
      expect(text[0]).toHaveTextContent(STEPS[i].text)
    })
    // the connecting line is drawn in CSS: no boxed step cards or arrow connectors remain
    expect(list.querySelector('.ai-step__arrow')).toBeNull()
    items.forEach((item) => expect(item).not.toHaveClass('reveal'))
  })

  it('marks every svg in the panel as decorative', async () => {
    const { section } = await renderSection()
    const svgs = section.querySelectorAll('svg')
    // 2 card arts + 3 step arts + 1 info icon at least
    expect(svgs.length).toBeGreaterThanOrEqual(6)
    svgs.forEach((svg) => expect(svg).toHaveAttribute('aria-hidden', 'true'))
  })

  it('links only to the sign-up dialog (?auth=register over the page) and /packages', async () => {
    const { section } = await renderSection()
    const links = within(section).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/?auth=register', '/packages'])
    expect(links[0]).toHaveAccessibleName('Create account')
    expect(links[1]).toHaveAccessibleName('Explore packages')
    expect(within(section).queryAllByRole('button')).toHaveLength(0)
  })

  it('renders the Vietnamese copy', async () => {
    window.localStorage.setItem('locale', 'vi')
    const { heading, section } = await renderSection('Nhận phản hồi tức thì cho bài Writing và Speaking')
    expect(heading.querySelector('.section__hl')).toHaveTextContent(/^Writing và Speaking$/)
    expect(within(section).getByText('Sắp ra mắt')).toHaveClass('badge')
    expect(within(section).queryByText('Coming soon')).toBeNull()
    const tagline = section.querySelector('.section__tagline')!
    expect(tagline).toHaveTextContent(
      'AI đọc bài viết và nghe câu trả lời của bạn, rồi đưa ra band ước tính và những điểm cần cải thiện. Dự kiến có trong bản cập nhật sau.',
    )
    expect(tagline.textContent).toContain('Dự kiến có trong bản cập nhật sau')
    expect(section.querySelector('.ai__note')).toHaveTextContent(
      /^Điểm là ước tính của AI để hỗ trợ ôn luyện, không phải kết quả IELTS chính thức\.$/,
    )
    expect(within(section).getByRole('heading', { level: 3, name: 'Phản hồi Writing (sắp ra mắt)' })).toBeInTheDocument()
    expect(within(section).getByRole('heading', { level: 3, name: 'Phản hồi Speaking (sắp ra mắt)' })).toBeInTheDocument()
    const list = section.querySelector('ol.ai__steps')! as HTMLElement
    expect(list).toHaveAccessibleName('Quy trình nhận phản hồi từ AI')
    const steps = within(list).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(steps).toEqual(['Nộp bài', 'AI phân tích', 'Nhận báo cáo'])
    expect(within(list).getByText('Tải lên bài viết hoặc ghi âm phần trả lời Speaking.')).toHaveClass('ai-step__text')
    expect(
      within(section).getByText(
        'Ghi âm câu trả lời để được nhận xét về độ trôi chảy và phát âm, kèm bản chép lời những gì bạn nói.',
      ),
    ).toHaveClass('ai-card__text')
    expect(within(section).queryByText('Bản chép lời câu trả lời của bạn')).toBeNull()
    expect(within(section).queryByText(/\(coming soon\)/)).toBeNull()
    const links = within(section).getAllByRole('link')
    expect(links.map((a) => a.textContent)).toEqual(['Tạo tài khoản', 'Xem các gói'])
  })

  it('toggles data-in-view as the panel enters and leaves the viewport, animated by default', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    const { body } = await renderSection()
    expect(body).toHaveClass('ai--animated')
    expect(body).toHaveAttribute('data-in-view', 'false')
    setIntersecting(body, true)
    expect(body).toHaveAttribute('data-in-view', 'true')
    setIntersecting(body, false)
    expect(body).toHaveAttribute('data-in-view', 'false')
  })

  it('sets data-seen once, when the panel is first in view, and keeps it after it leaves', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    const { section, body } = await renderSection()
    const steps = section.querySelector('ol.ai__steps')!
    expect(body).not.toHaveAttribute('data-seen')
    expect(steps).not.toHaveAttribute('data-seen')
    setIntersecting(body, true)
    expect(body).toHaveAttribute('data-seen', '')
    // the timeline has its own first view, so the line draws when the steps are seen
    expect(steps).not.toHaveAttribute('data-seen')
    setIntersecting(steps, true)
    expect(steps).toHaveAttribute('data-seen', '')
    setIntersecting(body, false)
    setIntersecting(steps, false)
    expect(body).toHaveAttribute('data-seen', '')
    expect(steps).toHaveAttribute('data-seen', '')
  })

  it('has no per-card staggered entrance (no Reveal in the panel)', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    const { section } = await renderSection()
    expect(section.querySelectorAll('.reveal')).toHaveLength(0)
    expect(section.querySelectorAll('[style*="--reveal-delay"]')).toHaveLength(0)
  })

  it('under prefers-reduced-motion the panel is never animated', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    setViewport(1280, true)
    const { body } = await renderSection()
    expect(body).not.toHaveClass('ai--animated')
    setIntersecting(body, true)
    expect(body).toHaveAttribute('data-in-view', 'true')
    expect(body).not.toHaveClass('ai--animated')
    expect(document.documentElement).not.toHaveClass('js-reveal')
  })
})
