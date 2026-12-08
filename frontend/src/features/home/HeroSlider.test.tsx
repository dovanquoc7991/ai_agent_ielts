import { act, fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listOf, makePackage, mockFetch, type Handler } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'

const EN = [
  {
    title: 'Practice for IELTS',
    sub: 'Custom subtitle',
    buttons: ['Explore packages', 'Learn more'],
  },
  {
    title: 'Examiner-style feedback on every essay and answer',
    sub: 'See an estimated band score for each IELTS criterion and clear comments on what to fix next. Planned for a future update.',
    buttons: ['Explore packages', 'Create account'],
  },
  {
    title: 'Build the vocabulary that lifts your band score',
    sub: 'Learn topic-based IELTS words with spaced repetition that brings each word back just before you forget it. Planned for a future update.',
    buttons: ['Explore packages', 'Create account'],
  },
  {
    title: 'Make practice a daily habit with short games',
    sub: 'Multiple choice, word matching, typing and fill-the-gap rounds with your own words. Earn XP and build a streak.',
    buttons: ['Play word games', 'Explore packages'],
  },
]

function api(total = 4): Handler {
  return (url) => {
    if (url.pathname === '/api/v1/settings/public') {
      return { body: { data: { site_name: 'Test Site', hero_title: 'Practice for IELTS', hero_subtitle: 'Custom subtitle' } } }
    }
    if (url.pathname === '/api/v1/faqs') return { body: { data: [] } }
    if (url.pathname === '/api/v1/packages') {
      if (url.searchParams.get('per_page') === '1') return { body: listOf([], { total }) }
      return { body: listOf([makePackage({ is_featured: true })]) }
    }
    return undefined
  }
}

async function renderHome(total = 4) {
  mockFetch(api(total))
  const utils = renderApp('/')
  await screen.findByRole('heading', { level: 1, name: 'Practice for IELTS' })
  const carousel = screen.getByRole('region', { name: 'Highlights' })
  const slides = Array.from(carousel.querySelectorAll<HTMLElement>('[aria-roledescription="slide"]'))
  const activeIndex = () => slides.findIndex((s) => s.getAttribute('data-active') === 'true')
  const live = carousel.querySelector<HTMLElement>('[aria-live]')!
  return { ...utils, carousel, slides, activeIndex, live }
}

function mockReducedMotion(reduce: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

const originalMatchMedia = window.matchMedia
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  window.matchMedia = originalMatchMedia
  window.localStorage.clear()
})

describe('HeroSlider content', () => {
  it('renders every slide with its title, subtitle and buttons', async () => {
    const { slides } = await renderHome()
    expect(slides).toHaveLength(4)
    slides.forEach((slide, i) => {
      const s = within(slide)
      // hidden slides are aria-hidden, so query with hidden: true
      expect(s.getByRole('heading', { name: EN[i].title, hidden: true })).toBeInTheDocument()
      expect(s.getByText(EN[i].sub)).toBeInTheDocument()
      const labels = s.getAllByRole('link', { hidden: true }).map((a) => a.textContent)
      expect(labels).toEqual(EN[i].buttons)
    })
  })


  it('slide art is decorative: a band score card on the test sheet, an AI chip on the essay, no flip arrow on the flashcards', async () => {
    const { slides } = await renderHome()
    slides.forEach((slide) => expect(slide.querySelector('svg.sart')).toHaveAttribute('aria-hidden', 'true'))
    expect(slides[0].querySelector('svg.sart')).toHaveTextContent('Band 7.5')
    expect(slides[0].querySelector('.sart__spin')).not.toBeNull()
    expect(slides[1].querySelector('svg.sart')).toHaveTextContent('AI')
    expect(slides[1].querySelector('.sart__scan')).not.toBeNull()
    expect(slides[1].querySelector('.sart__cursor')).not.toBeNull()
    expect(slides[2].querySelector('path[d^="M118 258"]')).toBeNull()
  })

  it('only slides 2-3 are "Coming soon" and they link only to /packages and the sign-up dialog; the games slide is live', async () => {
    const { slides } = await renderHome()
    slides.forEach((slide, i) => {
      const badge = within(slide).queryByText('Coming soon')
      if (i === 3) {
        expect(badge).toBeNull()
        const hrefs = within(slide).getAllByRole('link', { hidden: true }).map((a) => a.getAttribute('href'))
        expect(hrefs).toEqual(['/dashboard/vocabulary/games', '/packages'])
      } else if (i >= 1 && i <= 2) {
        expect(badge).toBeInTheDocument()
        const hrefs = within(slide).getAllByRole('link', { hidden: true }).map((a) => a.getAttribute('href'))
        expect(hrefs).toEqual(['/packages', '/?auth=register'])
      } else {
        expect(badge).toBeNull()
      }
    })
  })

  it('every slide action targets an existing route, the auth dialog or an in-page anchor', async () => {
    const { slides } = await renderHome()
    const hrefs = slides.flatMap((s) => within(s).getAllByRole('link', { hidden: true }).map((a) => a.getAttribute('href')))
    for (const href of hrefs) expect(['/packages', '/?auth=register', '/?auth=login', '/about', '/contact', '#latest-tests', '/dashboard/vocabulary/games']).toContain(href)
  })

  it('has exactly one h1 (the intro slide); the other slide titles are h2', async () => {
    const { slides } = await renderHome()
    expect(document.querySelectorAll('h1')).toHaveLength(1)
    expect(slides[0].querySelector('h1')).toHaveTextContent('Practice for IELTS')
    slides.slice(1).forEach((s) => expect(s.querySelector('h2')).not.toBeNull())
  })

  it('hidden slides are inert and aria-hidden; the active one is neither', async () => {
    const user = userEvent.setup()
    const { slides, carousel } = await renderHome()
    const check = (active: number) =>
      slides.forEach((s, i) => {
        if (i === active) {
          expect(s).not.toHaveAttribute('inert')
          expect(s).not.toHaveAttribute('aria-hidden')
        } else {
          expect(s).toHaveAttribute('inert')
          expect(s).toHaveAttribute('aria-hidden', 'true')
        }
      })
    check(0)
    await user.click(within(carousel).getByRole('button', { name: 'Go to slide 4' }))
    check(3)
  })
})

describe('HeroSlider navigation', () => {
  it('Next and Previous arrows move the slide and wrap at both ends', async () => {
    const user = userEvent.setup()
    const { carousel, activeIndex } = await renderHome()
    const next = within(carousel).getByRole('button', { name: 'Next slide' })
    const prev = within(carousel).getByRole('button', { name: 'Previous slide' })
    await user.click(prev)
    expect(activeIndex()).toBe(3) // wraps backwards from the first
    await user.click(next)
    expect(activeIndex()).toBe(0) // wraps forwards from the last
    await user.click(next)
    expect(activeIndex()).toBe(1)
  })

  it('dots jump to a slide and mark it with aria-current', async () => {
    const user = userEvent.setup()
    const { carousel, activeIndex } = await renderHome()
    const dots = within(within(carousel).getByRole('group', { name: 'Choose a slide' })).getAllByRole('button')
    expect(dots).toHaveLength(4)
    expect(dots[0]).toHaveAttribute('aria-current', 'true')
    await user.click(dots[3])
    expect(activeIndex()).toBe(3)
    expect(dots[3]).toHaveAttribute('aria-current', 'true')
    expect(dots.filter((d) => d.hasAttribute('aria-current'))).toHaveLength(1)
  })

  it('Left/Right arrow keys move the slide and wrap', async () => {
    const user = userEvent.setup()
    const { carousel, activeIndex } = await renderHome()
    within(carousel).getByRole('button', { name: 'Next slide' }).focus()
    await user.keyboard('{ArrowLeft}')
    expect(activeIndex()).toBe(3)
    await user.keyboard('{ArrowRight}')
    expect(activeIndex()).toBe(0)
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(activeIndex()).toBe(2)
  })

  it('arrow keys with a modifier are ignored and not prevented', async () => {
    const { carousel, activeIndex } = await renderHome()
    for (const mod of ['altKey', 'metaKey', 'ctrlKey', 'shiftKey'] as const) {
      const notPrevented = fireEvent.keyDown(carousel, { key: 'ArrowRight', [mod]: true })
      expect(notPrevented).toBe(true)
      expect(activeIndex()).toBe(0)
    }
    expect(fireEvent.keyDown(carousel, { key: 'ArrowRight' })).toBe(false)
    expect(activeIndex()).toBe(1)
  })

  it('moves focus into the new active slide when an arrow key is pressed on a slide CTA', async () => {
    const user = userEvent.setup()
    const { carousel, slides, activeIndex } = await renderHome()
    within(slides[0]).getByRole('link', { name: 'Explore packages' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(activeIndex()).toBe(1)
    expect(slides[1]).toContainElement(document.activeElement as HTMLElement)
    // focus is still inside the carousel, so it stays paused
    expect(carousel).toContainElement(document.activeElement as HTMLElement)
    await user.keyboard('{ArrowLeft}')
    expect(activeIndex()).toBe(0)
    expect(slides[0]).toContainElement(document.activeElement as HTMLElement)
  })

  it('keeps focus on a control (not a slide) when navigating with the arrow buttons', async () => {
    const user = userEvent.setup()
    const { carousel, activeIndex } = await renderHome()
    const next = within(carousel).getByRole('button', { name: 'Next slide' })
    await user.click(next)
    expect(activeIndex()).toBe(1)
    expect(document.activeElement).toBe(next)
  })

  it('has no Pause/Play control', async () => {
    const { carousel } = await renderHome()
    expect(within(carousel).queryByRole('button', { name: /pause|play/i })).toBeNull()
  })
})

describe('HeroSlider swipe', () => {
  const track = (carousel: HTMLElement) => carousel.querySelector<HTMLElement>('.hslider__track')!
  const drag = (el: HTMLElement, from: [number, number], to: [number, number], end: 'pointerUp' | 'pointerCancel' = 'pointerUp') => {
    fireEvent.pointerDown(el, { pointerId: 1, button: 0, clientX: from[0], clientY: from[1] })
    fireEvent.pointerMove(el, { pointerId: 1, clientX: to[0], clientY: to[1] })
    fireEvent[end](el, { pointerId: 1, clientX: to[0], clientY: to[1] })
  }

  it('a horizontal drag of at least 50px moves the slide; shorter drags do not', async () => {
    const { carousel, activeIndex } = await renderHome()
    drag(track(carousel), [200, 100], [151, 100])
    expect(activeIndex()).toBe(0)
    drag(track(carousel), [200, 100], [150, 100])
    expect(activeIndex()).toBe(1)
    drag(track(carousel), [150, 100], [210, 110])
    expect(activeIndex()).toBe(0)
  })

  it('ignores mostly-vertical drags, non-primary buttons and cancelled gestures', async () => {
    const { carousel, activeIndex } = await renderHome()
    drag(track(carousel), [200, 100], [140, 200])
    expect(activeIndex()).toBe(0)
    fireEvent.pointerDown(track(carousel), { pointerId: 1, button: 2, clientX: 200, clientY: 100 })
    fireEvent.pointerUp(track(carousel), { pointerId: 1, clientX: 100, clientY: 100 })
    expect(activeIndex()).toBe(0)
    drag(track(carousel), [200, 100], [100, 100], 'pointerCancel')
    fireEvent.pointerUp(track(carousel), { pointerId: 1, clientX: 100, clientY: 100 })
    expect(activeIndex()).toBe(0)
  })

  it('suppresses the click that ends a swipe, but not a later plain click', async () => {
    const { carousel, slides, activeIndex } = await renderHome()
    const link = within(slides[0]).getByRole('link', { name: 'Explore packages' })
    drag(link, [200, 100], [100, 100])
    expect(activeIndex()).toBe(1)
    expect(fireEvent.click(link)).toBe(false) // default (navigation) prevented
    expect(carousel).toBeInTheDocument()
    const next = within(carousel).getByRole('button', { name: 'Next slide' })
    fireEvent.pointerDown(next, { pointerId: 1, button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(next, { pointerId: 1, clientX: 10, clientY: 10 })
    expect(fireEvent.click(next)).toBe(true)
  })
})

describe('HeroSlider autoplay', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })
  const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms))

  it('advances every 7 seconds and wraps after the last slide', async () => {
    const { activeIndex } = await renderHome()
    expect(activeIndex()).toBe(0)
    tick(6900)
    expect(activeIndex()).toBe(0)
    tick(100)
    expect(activeIndex()).toBe(1)
    tick(7000)
    expect(activeIndex()).toBe(2)
    tick(7000)
    expect(activeIndex()).toBe(3)
    tick(7000)
    expect(activeIndex()).toBe(0)
  })

  it('pauses while hovered and resumes when the pointer leaves', async () => {
    const { carousel, activeIndex } = await renderHome()
    fireEvent.pointerEnter(carousel, { pointerType: 'mouse' })
    tick(21000)
    expect(activeIndex()).toBe(0)
    fireEvent.pointerLeave(carousel, { pointerType: 'mouse' })
    tick(7000)
    expect(activeIndex()).toBe(1)
  })

  it('a touch or pen pointer entering does not pause rotation', async () => {
    const { carousel, activeIndex } = await renderHome()
    fireEvent.pointerEnter(carousel, { pointerType: 'touch' })
    tick(7000)
    expect(activeIndex()).toBe(1)
    fireEvent.pointerEnter(carousel, { pointerType: 'pen' })
    tick(7000)
    expect(activeIndex()).toBe(2)
  })

  it('a touch or pen press inside the slider stops autoplay for the rest of the visit', async () => {
    const { carousel, slides, activeIndex } = await renderHome()
    tick(7000)
    expect(activeIndex()).toBe(1)
    fireEvent.pointerDown(slides[1], { pointerId: 1, pointerType: 'touch', button: 0, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(slides[1], { pointerId: 1, pointerType: 'touch', clientX: 10, clientY: 10 })
    tick(35000)
    expect(activeIndex()).toBe(1)
    // manual navigation still works, and does not restart rotation
    fireEvent.click(within(carousel).getByRole('button', { name: 'Next slide' }))
    expect(activeIndex()).toBe(2)
    tick(35000)
    expect(activeIndex()).toBe(2)
  })

  it('a pen press stops autoplay too', async () => {
    const { carousel, activeIndex } = await renderHome()
    fireEvent.pointerDown(within(carousel).getByRole('button', { name: 'Go to slide 2' }), { pointerType: 'pen', button: 0 })
    tick(21000)
    expect(activeIndex()).toBe(0)
  })

  it('a mouse click on an arrow does not stop autoplay', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { carousel, activeIndex } = await renderHome()
    await user.click(within(carousel).getByRole('button', { name: 'Next slide' }))
    expect(activeIndex()).toBe(1)
    fireEvent.pointerLeave(carousel, { pointerType: 'mouse' })
    tick(7000)
    expect(activeIndex()).toBe(2)
    tick(7000)
    expect(activeIndex()).toBe(3)
  })

  it('pauses while focus is inside and resumes on blur', async () => {
    const { carousel, activeIndex } = await renderHome()
    const dot = within(carousel).getByRole('button', { name: 'Go to slide 3' })
    act(() => dot.focus())
    tick(21000)
    expect(activeIndex()).toBe(0)
    act(() => dot.blur())
    tick(7000)
    expect(activeIndex()).toBe(1)
  })

  it('pauses while the document is hidden', async () => {
    const { activeIndex } = await renderHome()
    let hidden = true
    const spy = vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    tick(21000)
    expect(activeIndex()).toBe(0)
    hidden = false
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    tick(7000)
    expect(activeIndex()).toBe(1)
    spy.mockRestore()
  })

  it('manual navigation restarts the 7s timer instead of stopping autoplay', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { carousel, activeIndex } = await renderHome()
    tick(5000)
    await user.click(within(carousel).getByRole('button', { name: 'Next slide' }))
    expect(activeIndex()).toBe(1)
    // the click leaves the pointer over the carousel (hover pause); move it away
    fireEvent.pointerLeave(carousel, { pointerType: 'mouse' })
    tick(6900)
    expect(activeIndex()).toBe(1)
    tick(100)
    expect(activeIndex()).toBe(2)
  })

  it('a dot jump also restarts the timer: no advance before 7s after the jump, then it continues rotating', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { carousel, activeIndex } = await renderHome()
    tick(6000)
    await user.click(within(carousel).getByRole('button', { name: 'Go to slide 3' }))
    fireEvent.pointerLeave(carousel, { pointerType: 'mouse' })
    expect(activeIndex()).toBe(2)
    tick(1500) // past the original 7s deadline: the old timer must not fire
    expect(activeIndex()).toBe(2)
    tick(5400)
    expect(activeIndex()).toBe(2)
    tick(100)
    expect(activeIndex()).toBe(3)
    tick(7000)
    expect(activeIndex()).toBe(0)
  })

  it('focus caused by a click (the clicked arrow keeps focus) does not pause rotation', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { carousel, activeIndex } = await renderHome()
    const next = within(carousel).getByRole('button', { name: 'Next slide' })
    await user.click(next)
    expect(next).toHaveFocus()
    fireEvent.pointerLeave(carousel, { pointerType: 'mouse' })
    tick(7000)
    expect(activeIndex()).toBe(2)
    expect(next).toHaveFocus()
    tick(7000)
    expect(activeIndex()).toBe(3)
  })

  it('keyboard focus (no recent press) pauses rotation even after an earlier click', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { carousel, activeIndex } = await renderHome()
    const next = within(carousel).getByRole('button', { name: 'Next slide' })
    await user.click(next)
    fireEvent.pointerLeave(carousel, { pointerType: 'mouse' })
    act(() => next.blur())
    tick(2000) // more than 1s after the press
    const dot = within(carousel).getByRole('button', { name: 'Go to slide 1' })
    act(() => dot.focus())
    tick(21000)
    expect(activeIndex()).toBe(1)
    act(() => dot.blur())
    tick(7000)
    expect(activeIndex()).toBe(2)
  })

  it('does not autoplay under reduced motion; the arrows still navigate', async () => {
    mockReducedMotion(true)
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { carousel, activeIndex } = await renderHome()
    tick(21000)
    expect(activeIndex()).toBe(0)
    await user.click(within(carousel).getByRole('button', { name: 'Next slide' }))
    expect(activeIndex()).toBe(1)
    fireEvent.pointerLeave(carousel, { pointerType: 'mouse' })
    tick(21000)
    expect(activeIndex()).toBe(1)
  })
})

describe('HeroSlider live region', () => {
  it('is silent and empty while autoplaying', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { live } = await renderHome()
    expect(live).toHaveAttribute('aria-live', 'polite')
    expect(live).toBeEmptyDOMElement()
    act(() => vi.advanceTimersByTime(7000))
    expect(live).toBeEmptyDOMElement()
  })

  it('announces manual changes only', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { carousel, live } = await renderHome()
    await user.click(within(carousel).getByRole('button', { name: 'Next slide' }))
    expect(live).toHaveTextContent('Slide 2 of 4: Examiner-style feedback on every essay and answer')
    fireEvent.pointerLeave(carousel, { pointerType: 'mouse' })
    act(() => vi.advanceTimersByTime(7000))
    expect(live).toBeEmptyDOMElement()
  })
})

describe('HeroSlider localization', () => {
  it('renders translated slide copy and controls in Vietnamese', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockFetch(api(3))
    renderApp('/')
    const carousel = await screen.findByRole('region', { name: 'Điểm nổi bật' })
    const slides = Array.from(carousel.querySelectorAll<HTMLElement>('[aria-roledescription="trang chiếu"]'))
    expect(slides).toHaveLength(4)
    expect(slides[0]).toHaveAttribute('aria-label', '1 trên 4')
    // admin-entered intro copy stays as entered
    expect(within(slides[0]).getByRole('heading', { level: 1, name: 'Practice for IELTS' })).toBeInTheDocument()
    expect(within(slides[1]).getByText('Nhận xét như giám khảo cho từng bài viết và câu trả lời')).toBeInTheDocument()
    expect(within(slides[1]).getByText('Sắp ra mắt')).toBeInTheDocument()
    expect(within(slides[2]).getByText('Xây dựng vốn từ giúp nâng điểm band')).toBeInTheDocument()
    expect(slides[0].closest('[aria-roledescription="trình chiếu"]')).toBe(carousel)
    expect(within(slides[3]).getByText('Biến việc luyện tập thành thói quen với trò chơi ngắn')).toBeInTheDocument()
    expect(within(slides[3]).queryByText('Sắp ra mắt')).toBeNull()
    expect(within(slides[3]).getAllByRole('link', { hidden: true }).map((a) => a.textContent)).toEqual(['Chơi trò chơi từ vựng', 'Xem các gói'])
    expect(within(slides[1]).getAllByRole('link', { hidden: true }).map((a) => a.textContent)).toEqual([
      'Xem các gói',
      'Tạo tài khoản',
    ])
    expect(within(carousel).getByRole('button', { name: 'Trang sau' })).toBeInTheDocument()
    expect(within(carousel).getByRole('button', { name: 'Đến trang 2' })).toBeInTheDocument()
    expect(screen.queryByText('Coming soon')).toBeNull()
  })
})

describe('Header tabs', () => {
  it('marks the Pricing tab current on /packages and no other tab', async () => {
    mockFetch(api())
    renderApp('/packages')
    const nav = await screen.findByRole('navigation', { name: /^Main/ })
    const tab = await within(nav).findByRole('link', { name: 'Pricing' })
    expect(tab).toHaveAttribute('aria-current', 'page')
    const current = within(nav).getAllByRole('link').filter((a) => a.hasAttribute('aria-current'))
    expect(current).toEqual([tab])
  })
})
