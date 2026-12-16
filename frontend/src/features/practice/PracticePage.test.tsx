import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { makeUser, mockServer } from '../../test/authHelpers'
import { renderApp } from '../../test/renderApp'

const wait = { timeout: 5000 }
const me = {
  'GET /api/v1/me': { body: { data: makeUser() } },
  'GET /api/v1/vocabulary/my-words': { body: { data: [], meta: { current_page: 1, per_page: 1, total: 0, last_page: 1 }, counts: { NEW: 0, LEARNING: 0, REVIEWING: 0, MASTERED: 0, total: 5, leech: 0, suspended: 0, due: 3, missed: 1 } } },
  'GET /api/v1/vocabulary/spelling/mistakes': { body: { data: [], count: 2 } },
}

describe('PracticePage', () => {
  afterEach(() => localStorage.removeItem('locale'))

  it('renders the banner, three groups and five cards in order, with the spelling, vocabulary, past-mistakes and games cards linking on', async () => {
    mockServer(me)
    renderApp('/dashboard/practice')
    expect(await screen.findByRole('heading', { level: 1, name: 'Practice' }, wait)).toBeInTheDocument()
    expect(screen.getByText('Practice listening, pronunciation and vocabulary every day')).toBeInTheDocument()
    const groups = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(groups).toEqual(['Spelling practice', 'Pronunciation practice', 'Study corner'])
    const cards = screen.getAllByRole('article')
    expect(cards.map((c) => within(c).getByRole('heading', { level: 3 }).textContent)).toEqual([
      'Spelling practice',
      'Pronunciation practice',
      'Vocabulary',
      'Past mistakes',
      'Practice with games',
    ])
    for (const card of cards) {
      expect(within(card).queryByRole('button')).toBeNull()
      const link = within(card).queryByRole('link')
      if (card === cards[2]) expect(link).toHaveAttribute('href', '/dashboard/practice/vocabulary')
      else if (card === cards[3]) expect(link).toHaveAttribute('href', '/dashboard/practice/vocabulary/review')
      else if (card === cards[0]) expect(link).toHaveAttribute('href', '/dashboard/practice/spelling')
      else if (card === cards[4]) expect(link).toHaveAttribute('href', '/dashboard/practice/games')
      else expect(link).toBeNull()
    }
    // Three words are due and one was answered wrong: the badge counts that one and the two spelling mistakes.
    expect(await within(cards[3]).findByRole('img', { name: '3 mistakes to practise' }, wait)).toHaveTextContent('3')
  })

  it('renders in Vietnamese', async () => {
    localStorage.setItem('locale', 'vi')
    mockServer(me)
    renderApp('/dashboard/practice')
    expect(await screen.findByRole('heading', { level: 1, name: 'Luyện tập' }, wait)).toBeInTheDocument()
    expect(screen.getByText('Luyện tập kỹ năng nghe, phát âm và từ vựng mỗi ngày')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Luyện đánh vần',
      'Luyện phát âm',
      'Góc học tập',
    ])
    expect(screen.getAllByRole('article').map((c) => within(c).getByRole('heading', { level: 3 }).textContent)).toEqual([
      'Luyện đánh vần',
      'Luyện phát âm',
      'Từ vựng',
      'Các lỗi sai cũ',
      'Luyện tập qua trò chơi',
    ])
  })
})
