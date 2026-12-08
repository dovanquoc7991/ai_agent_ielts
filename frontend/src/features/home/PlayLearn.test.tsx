import { act, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, resetViewport, setViewport, type Handler } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'

/*
 * Section order (play-learn after latest-tests, before faq) and the band tone are covered in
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

async function renderSection(title = 'Learn smarter with flashcards and games') {
  mockFetch(api)
  renderApp('/')
  const heading = await screen.findByRole('heading', { level: 2, name: title })
  const section = document.getElementById('play-learn')!
  expect(section).not.toBeNull()
  return { heading, section, body: section.querySelector('.play__body')! }
}

afterEach(() => {
  vi.unstubAllGlobals()
  resetViewport()
  document.documentElement.classList.remove('js-reveal')
  window.localStorage.clear()
})

const GAMES = [
  { title: 'Word Match', text: 'Pair six words with their meanings on one board.', skill: 'Vocabulary', live: true },
  { title: 'Spell It', text: 'Read a meaning, then type the word that fits.', skill: 'Vocabulary', live: true },
  { title: 'Sentence Builder', text: 'Choose the word that completes the sentence.', skill: 'Vocabulary', live: true },
  { title: 'Speed Quiz', text: 'Answer quick reading questions and keep your streak going.', skill: 'Reading', live: false },
]

describe('PlayLearn', () => {
  it('replaces the Why choose us section', async () => {
    await renderSection()
    expect(screen.queryByRole('heading', { name: /why choose us/i })).toBeNull()
    expect(document.body.textContent).not.toMatch(/why choose us/i)
  })

  it('is a labelled section with a highlighted h2, a Coming soon badge and the tagline', async () => {
    const { heading, section } = await renderSection()
    expect(section.tagName).toBe('SECTION')
    expect(section).toHaveAttribute('aria-labelledby', 'play-heading')
    expect(heading).toHaveAttribute('id', 'play-heading')
    expect(section.contains(heading)).toBe(true)
    expect(heading.querySelector('.section__hl')).toHaveTextContent(/^flashcards and games$/)
    expect(within(section).getByText('Coming soon')).toHaveClass('badge')
    expect(
      within(section).getByText(
        'Build vocabulary every day, play short games and climb the leaderboard. Speed Quiz and the leaderboard are planned for a future update.',
      ),
    ).toHaveClass('section__tagline')
  })

  it('renders the Flashcards card with three check points and the Leaderboard card', async () => {
    const { section } = await renderSection()
    const flash = within(section).getByRole('heading', { level: 3, name: 'Flashcards (coming soon)' }).closest('.play-card')! as HTMLElement
    expect(
      within(flash).getByText(
        'Save the words you meet while practising. Spaced repetition is planned to bring each one back just before you forget it.',
      ),
    ).toBeInTheDocument()
    const points = within(flash).getAllByRole('listitem')
    expect(points.map((li) => li.textContent)).toEqual(['Spaced review', 'Audio pronunciation', 'Your own decks'])
    points.forEach((li) => expect(li.querySelector('svg')).toHaveAttribute('aria-hidden', 'true'))

    const board = within(section).getByRole('heading', { level: 3, name: 'Leaderboard (coming soon)' }).closest('.play-card')! as HTMLElement
    expect(board).not.toBe(flash)
    expect(
      within(board).getByText('Earn XP from reviews and games, and see where you rank among other learners each week.'),
    ).toBeInTheDocument()
  })

  it('lists four game cards: three are live (Available now), Speed Quiz keeps the visually hidden coming-soon suffix', async () => {
    const { section } = await renderSection()
    const list = section.querySelector('ul.play__games')!
    expect(list).not.toBeNull()
    const cards = within(list as HTMLElement).getAllByRole('listitem')
    expect(cards).toHaveLength(4)
    cards.forEach((card, i) => {
      if (GAMES[i].live) {
        const h3 = within(card).getByRole('heading', { level: 3, name: GAMES[i].title + ' Available now' })
        expect(h3.querySelector('.badge')).toHaveTextContent('Available now')
        expect(h3.querySelector('.visually-hidden')).toBeNull()
      } else {
        const h3 = within(card).getByRole('heading', { level: 3, name: GAMES[i].title + ' (coming soon)' })
        expect(h3.querySelector('.visually-hidden')).toHaveTextContent('(coming soon)')
      }
      const text = card.querySelectorAll('.play-game__text')
      expect(text).toHaveLength(1)
      expect(text[0]).toHaveTextContent(GAMES[i].text)
      expect(within(card).getByText(GAMES[i].skill)).toHaveClass('badge')
    })
  })

  it('marks every svg in the panel as decorative', async () => {
    const { section } = await renderSection()
    const svgs = section.querySelectorAll('svg')
    // 2 bento arts + 4 game arts + 3 check icons at least
    expect(svgs.length).toBeGreaterThanOrEqual(9)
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

  it('renders the Vietnamese copy and keeps the game names in English', async () => {
    window.localStorage.setItem('locale', 'vi')
    const { heading, section } = await renderSection('Học thông minh hơn với flashcard và trò chơi')
    expect(heading.querySelector('.section__hl')).toHaveTextContent(/^flashcard và trò chơi$/)
    expect(within(section).getByText('Sắp ra mắt')).toHaveClass('badge')
    expect(within(section).queryByText('Coming soon')).toBeNull()
    expect(
      within(section).getByText(
        'Học từ vựng mỗi ngày, chơi các trò chơi ngắn và thăng hạng trên bảng xếp hạng. Speed Quiz và bảng xếp hạng dự kiến có trong bản cập nhật sau.',
      ),
    ).toHaveClass('section__tagline')
    expect(within(section).getByRole('heading', { level: 3, name: 'Flashcard (sắp ra mắt)' })).toBeInTheDocument()
    expect(within(section).getByRole('heading', { level: 3, name: 'Bảng xếp hạng (sắp ra mắt)' })).toBeInTheDocument()
    expect(within(section).getByText('Ôn tập ngắt quãng')).toBeInTheDocument()
    expect(within(section).getByText('Nghe phát âm chuẩn')).toBeInTheDocument()
    const cards = within(section.querySelector('ul.play__games') as HTMLElement).getAllByRole('listitem')
    const vi = [
      { text: 'Ghép sáu từ với nghĩa của chúng trên một bảng.', skill: 'Từ vựng' },
      { text: 'Đọc nghĩa rồi gõ từ phù hợp.', skill: 'Từ vựng' },
      { text: 'Chọn từ hoàn thành câu.', skill: 'Từ vựng' },
      { text: 'Trả lời nhanh các câu hỏi đọc hiểu và giữ chuỗi trả lời đúng.', skill: 'Đọc' },
    ]
    cards.forEach((card, i) => {
      expect(
        within(card).getByRole('heading', { level: 3, name: GAMES[i].title + (GAMES[i].live ? ' Đã có' : ' (sắp ra mắt)') }),
      ).toBeInTheDocument()
      expect(within(card).getByText(vi[i].text)).toBeInTheDocument()
      expect(within(card).getByText(vi[i].skill)).toBeInTheDocument()
    })
    const links = within(section).getAllByRole('link')
    expect(links.map((a) => a.textContent)).toEqual(['Tạo tài khoản', 'Xem các gói'])
  })

  it('toggles data-in-view as the panel enters and leaves the viewport, animated by default', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    const { body } = await renderSection()
    expect(body).toHaveClass('play--animated')
    expect(body).toHaveAttribute('data-in-view', 'false')
    setIntersecting(body, true)
    expect(body).toHaveAttribute('data-in-view', 'true')
    setIntersecting(body, false)
    expect(body).toHaveAttribute('data-in-view', 'false')
  })

  it('sets data-seen once, when the panel is first in view, for the leaderboard entrance', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    const { body } = await renderSection()
    expect(body).not.toHaveAttribute('data-seen')
    setIntersecting(body, true)
    expect(body).toHaveAttribute('data-seen', '')
    setIntersecting(body, false)
    expect(body).toHaveAttribute('data-seen', '')
  })

  it('has no per-card staggered entrance (no Reveal in the panel)', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    const { section } = await renderSection()
    expect(section.querySelectorAll('.play-card, .play-game')).toHaveLength(6)
    expect(section.querySelectorAll('.reveal')).toHaveLength(0)
    expect(section.querySelectorAll('[style*="--reveal-delay"]')).toHaveLength(0)
  })

  it('under prefers-reduced-motion the panel is never animated', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    setViewport(1280, true)
    const { body } = await renderSection()
    expect(body).not.toHaveClass('play--animated')
    setIntersecting(body, true)
    expect(body).toHaveAttribute('data-in-view', 'true')
    expect(body).not.toHaveClass('play--animated')
    expect(document.documentElement).not.toHaveClass('js-reveal')
  })
})
