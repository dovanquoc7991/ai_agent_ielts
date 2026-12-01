import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { listOf, makePackage, mockFetch, type Handler } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'

const api: Handler = (url) => {
  if (url.pathname === '/api/v1/settings/public') {
    return { body: { data: { site_name: 'Test Site', hero_title: 'Practice for IELTS' } } }
  }
  if (url.pathname === '/api/v1/faqs') return { body: { data: [] } }
  if (url.pathname === '/api/v1/packages') return { body: listOf([makePackage({ is_featured: true })]) }
  return undefined
}

async function renderSection() {
  mockFetch(api)
  const utils = renderApp('/')
  const heading = await screen.findByRole('heading', { level: 2, name: 'Latest IELTS tests' })
  return { ...utils, heading, section: document.getElementById('latest-tests')! }
}

afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('LatestTests', () => {
  it('renders the heading with a highlighted part and the subtitle', async () => {
    mockFetch(api)
    renderApp('/')
    const heading = await screen.findByRole('heading', { level: 2, name: 'Latest IELTS tests' })
    expect(heading).toHaveAttribute('id', 'latest-tests-heading')
    expect(heading.querySelector('.section__hl')).toHaveTextContent(/^IELTS tests$/)
    const section = heading.closest('section')!
    expect(section).toHaveAttribute('id', 'latest-tests')
    expect(section).toHaveAttribute('aria-labelledby', 'latest-tests-heading')
    expect(within(section).getByText('Boost your practice with real questions and mock tests')).toBeInTheDocument()
  })

  it('shows 4 sample cards that link to /packages with a title and meta, and decorative covers', async () => {
    const { section } = await renderSection()
    const cards = within(section).getAllByRole('link')
    expect(cards).toHaveLength(4)
    cards.forEach((card) => expect(card).toHaveAttribute('href', '/packages'))
    expect(cards.map((c) => within(c).getByRole('heading', { level: 3 }).textContent)).toEqual([
      'IELTS Academic full mock test',
      'IELTS General Training full mock test',
      'IELTS Listening practice set',
      'IELTS Academic Reading practice set',
    ])
    expect(within(cards[0]).getByText('4 skills')).toBeInTheDocument()
    expect(within(cards[0]).getByText('85 questions')).toBeInTheDocument()
    expect(within(cards[0]).getByText('165 min')).toBeInTheDocument()
    expect(within(cards[2]).getByText('Listening')).toBeInTheDocument()
    expect(within(cards[2]).getByText('30 min')).toBeInTheDocument()
    cards.forEach((card) => expect(card.querySelector('.lt-card__art')).toHaveAttribute('aria-hidden', 'true'))
    // no ratings or vote counts
    expect(section.textContent).not.toMatch(/rating|votes?|★/i)
  })

  it('each cover keeps only the orb circle and the tile rect: no dot pattern, no wave path', async () => {
    const { section } = await renderSection()
    const cards = within(section).getAllByRole('link')
    expect(cards).toHaveLength(4)
    expect(section.querySelector('pattern')).toBeNull()
    cards.forEach((card) => {
      const art = card.querySelector('.lt-card__art')!
      expect(art.querySelector('pattern')).toBeNull()
      expect(art.querySelector('path')).toBeNull()
      expect(art.querySelector('[class*="wave"], [class*="dots"], [fill^="url("]')).toBeNull()
      expect(art.querySelectorAll('circle.lt-card__orb')).toHaveLength(1)
      expect(art.querySelectorAll('rect.lt-card__tile')).toHaveLength(1)
    })
  })

  it('the Explore button is Coming soon: focusable, aria-disabled, described, and does nothing', async () => {
    const user = userEvent.setup()
    const { section, router } = await renderSection()
    const button = within(section).getByRole('button', { name: 'Explore the test library' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).not.toBeDisabled()
    expect(button).toHaveAccessibleDescription('Coming soon')
    const before = router.state.location.pathname
    await user.click(button)
    button.focus()
    await user.keyboard('{Enter}')
    await user.keyboard(' ')
    expect(button).toHaveFocus()
    expect(router.state.location.pathname).toBe(before)
    expect(within(section).getAllByText('Coming soon').length).toBeGreaterThan(0)
  })

  it('renders the Vietnamese copy with "Đề IELTS" highlighted', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockFetch(api)
    renderApp('/')
    const heading = await screen.findByRole('heading', { level: 2, name: 'Đề IELTS mới nhất' })
    expect(heading.querySelector('.section__hl')).toHaveTextContent(/^Đề IELTS$/)
    const section = heading.closest('section')!
    expect(within(section).getByText('Tăng cường ôn luyện với bộ câu hỏi thật & đề thi thử')).toBeInTheDocument()
    const button = within(section).getByRole('button', { name: 'Khám phá kho đề' })
    expect(button).toHaveAccessibleDescription('Sắp ra mắt')
    const first = within(section).getAllByRole('link')[0]
    expect(within(first).getByText('85 câu hỏi')).toBeInTheDocument()
    expect(within(first).getByText('165 phút')).toBeInTheDocument()
  })

  it('shows the cards in place, with no staggered entrance (no Reveal)', async () => {
    const { section } = await renderSection()
    const items = [...section.querySelectorAll('ul.lt__grid > li')]
    expect(items).toHaveLength(4)
    items.forEach((li) => {
      expect(li).not.toHaveClass('reveal')
      expect(li).not.toHaveAttribute('style')
    })
  })
})
