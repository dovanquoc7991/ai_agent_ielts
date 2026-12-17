import { render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Course, StudentExam, VocabDeck } from '../../api'
import { I18nProvider } from '../../i18n'
import { mockServer, setXsrfCookie } from '../../test/authHelpers'
import { listOf, resetViewport, setViewport } from '../../test/helpers'
import { LibraryBlock } from './LibraryBlock'
import { VocabularyBlock } from './StudyBlocks'

const wait = { timeout: 5000 }

function exam(id: string, title: string, seconds: number): StudentExam {
  return {
    id,
    slug: id.toLowerCase(),
    title,
    kind: 'SKILL_TEST',
    skill: 'READING',
    module: 'ACADEMIC',
    version: 1,
    question_count: 40,
    access: null,
    active_attempt_id: null,
    thumbnail_url: id === 'NEWEST' ? 'https://cdn.example.test/newest.jpg' : null,
    first_published_at: new Date().toISOString(),
    is_new: true,
    time_limit_seconds: seconds,
  }
}

function course(id: string, title: string, hoursAhead: number): Course {
  return {
    id,
    title,
    description: null,
    enrolled: false,
    sessions_count: 4,
    next_session_at: new Date(Date.now() + hoursAhead * 60 * 60_000).toISOString(),
  }
}

function deck(id: string, title: string, kind: VocabDeck['kind'], daysAgo: number, topic: string | null = null): VocabDeck {
  return {
    id,
    title,
    description: null,
    kind,
    topic,
    level: 'B2',
    word_count: 30,
    cover_url: null,
    created_at: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
  }
}

function renderBlock(block: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <I18nProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter>{block}</MemoryRouter>
      </QueryClientProvider>
    </I18nProvider>,
  )
}

beforeEach(() => {
  setXsrfCookie()
  window.localStorage.clear()
})
afterEach(() => {
  resetViewport()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('Dashboard library block', () => {
  it('shows newest tests and the two nearest upcoming courses from real API data', async () => {
    mockServer({
      'GET /api/v1/exams': { body: listOf([exam('NEWEST', 'Newest Reading', 3600), exam('NEXT', 'Next Reading', 600), exam('THIRD', 'Third Reading', 9900)]) },
      'GET /api/v1/courses': {
        body: {
          data: [
            course('later', 'Later course', 30),
            course('soon', 'Soon course', 2),
            course('middle', 'Middle course', 12),
          ],
        },
      },
    })
    renderBlock(<LibraryBlock />)

    const library = await screen.findByRole('region', { name: 'Library' }, wait)
    const tests = within(library).getByRole('list', { name: 'Latest tests' })
    const newest = await within(tests).findByRole('link', { name: /Newest Reading/ }, wait)
    expect(newest).toHaveAttribute('href', '/dashboard/exams/newest')
    expect(within(newest).getByText('New')).toBeInTheDocument()
    expect(within(newest).getByText('Skill test · 60 min')).toBeInTheDocument()
    expect(newest.querySelector('img')).toHaveAttribute('src', 'https://cdn.example.test/newest.jpg')
    expect(newest.querySelector('.lib-card__cover')).not.toBeNull()
    expect(await within(tests).findByRole('link', { name: /Next Reading/ }, wait)).toBeInTheDocument()
    expect(within(tests).getByRole('link', { name: /Third Reading/ })).toBeInTheDocument()

    const courses = within(library).getByRole('list', { name: 'Upcoming courses' })
    const courseNames = within(courses)
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.dh-library__course-title')?.textContent)
    expect(courseNames).toEqual(['Soon course', 'Middle course'])
    expect(within(courses).queryByText('Later course')).toBeNull()
    expect(within(library).queryByText('Latest tests')).toBeNull()
  })

  it.each([
    ['upright', 390, 844, 4],
    ['in landscape', 844, 390, 3],
  ])('shows the right number of tests on a phone held %s', async (_, width, height, count) => {
    setViewport(width, false, height)
    mockServer({
      'GET /api/v1/exams': { body: listOf([1, 2, 3, 4].map((n) => exam(`T${n}`, `Test ${n}`, 600))) },
      'GET /api/v1/courses': { body: { data: [] } },
    })
    renderBlock(<LibraryBlock />)
    const library = await screen.findByRole('region', { name: 'Library' }, wait)
    await within(library).findByRole('link', { name: /Test 1/ }, wait)
    expect(within(library).getAllByRole('link', { name: /Test \d/ })).toHaveLength(count)
  })

  it('shows a localized empty state when the test catalog has no entries', async () => {
    mockServer({
      'GET /api/v1/exams': { body: listOf([]) },
      'GET /api/v1/courses': { body: { data: [] } },
    })
    renderBlock(<LibraryBlock />)
    const library = await screen.findByRole('region', { name: 'Library' }, wait)
    expect(await within(library).findByText('No published tests yet.')).toBeInTheDocument()
    expect(within(library).queryByRole('list', { name: 'Upcoming courses' })).toBeNull()
  })
})

describe('Dashboard vocabulary block', () => {
  it('shows four decks on an upright phone, two per row', async () => {
    setViewport(390, false, 844)
    mockServer({
      'GET /api/v1/vocabulary/decks': {
        body: listOf([1, 2, 3, 4, 5].map((n) => deck(`d${n}`, `Deck ${n}`, 'SYSTEM', n))),
      },
    })
    renderBlock(<VocabularyBlock />)
    const vocabulary = await screen.findByRole('region', { name: 'Vocabulary' }, wait)
    expect(await within(vocabulary).findByRole('link', { name: /Deck 4/ }, wait)).toBeInTheDocument()
    expect(within(vocabulary).queryByRole('link', { name: /Deck 5/ })).toBeNull()
  })

  it('shows the first system deck of each topic with its level, and the due review action', async () => {
    mockServer({
      'GET /api/v1/vocabulary/decks': {
        body: listOf([
          { ...deck('newest', 'Education', 'SYSTEM', 1, 'education-learning'), ielts_level: 'BASIC' },
          deck('again', 'Education again', 'SYSTEM', 1, 'education-learning'),
          deck('second', 'Second system deck', 'SYSTEM', 2, 'work-career'),
          deck('third', 'Third system deck', 'SYSTEM', 3, 'technology-media'),
          deck('old', 'Fourth system deck', 'SYSTEM', 4, 'culture-arts'),
          deck('personal', 'Newest personal deck', 'PERSONAL', 0),
        ]),
      },
      'GET /api/v1/account/overview': {
        body: {
          data: {
            active_packages_count: 0,
            active_package: null,
            tests_remaining: { limited: 0, has_unlimited: false },
            nearest_expiry: null,
            total_orders: 0,
            recent_transactions: [],
            vocabulary: { due_today: 24, new: 45, learning: 54, reviewing: 6, mastered: 81, total: 186 },
          },
        },
      },
    })
    renderBlock(<VocabularyBlock />)

    const vocabulary = await screen.findByRole('region', { name: 'Vocabulary' }, wait)
    const newestDeckLink = await within(vocabulary).findByRole('link', { name: /Education.*Basic/ }, wait)
    expect(newestDeckLink).toHaveAttribute('href', '/dashboard/practice/vocabulary/decks/newest')
    const deckTitles = within(vocabulary)
      .getAllByRole('link')
      .map((link) => link.querySelector('.dh-vocab__deck-title')?.textContent)
      .filter(Boolean)
    expect(deckTitles).toEqual(['Education', 'Second system deck', 'Third system deck'])
    expect(within(vocabulary).getByText('Your words: 186')).toBeInTheDocument()
    expect(within(vocabulary).getByText('Mastered 81')).toBeInTheDocument()
    expect(within(vocabulary).getByText('Learning 60')).toBeInTheDocument()
    expect(within(vocabulary).getByText('New 45')).toBeInTheDocument()
    expect(within(vocabulary).queryByText('Reviewing')).toBeNull()
    expect(newestDeckLink.querySelector('.lib-card__cover')).not.toBeNull()
    expect(within(vocabulary).getByRole('link', { name: 'Review 24 cards' })).toHaveAttribute(
      'href',
      '/practice/flashcards',
    )
    expect(within(vocabulary).queryByText('Newest personal deck')).toBeNull()
    expect(within(vocabulary).queryByText('Fourth system deck')).toBeNull()
  })

  it('keeps vocabulary progress available and exposes retry when the deck request fails', async () => {
    mockServer({
      'GET /api/v1/vocabulary/decks': { status: 500, body: { message: 'Unavailable' } },
      'GET /api/v1/account/overview': {
        body: {
          data: {
            active_packages_count: 0,
            active_package: null,
            tests_remaining: { limited: 0, has_unlimited: false },
            nearest_expiry: null,
            total_orders: 0,
            recent_transactions: [],
            vocabulary: { due_today: 2, new: 0, learning: 0, reviewing: 2, mastered: 0, total: 2 },
          },
        },
      },
    })
    renderBlock(<VocabularyBlock />)
    const vocabulary = await screen.findByRole('region', { name: 'Vocabulary' }, wait)
    expect(await within(vocabulary).findByText("Couldn't load vocabulary decks", undefined, wait)).toBeInTheDocument()
    expect(within(vocabulary).getByRole('link', { name: 'Review 2 cards' })).toHaveAttribute(
      'href',
      '/practice/flashcards',
    )
    expect(within(vocabulary).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})
