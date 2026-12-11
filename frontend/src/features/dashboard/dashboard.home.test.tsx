import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AttemptSummary, ProgressHistoryItem } from '../../api'
import { Emoji } from '../../components/ui/Emoji'
import { I18nProvider } from '../../i18n'
import { makeUser, mockServer, setXsrfCookie } from '../../test/authHelpers'
import { listOf, polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'
import { AuthContext, type AuthContextValue } from '../auth/authContext'
import { GreetingHero } from './GreetingHero'
import { examKeys } from '../exam-player/hooks'

const SESSION = 'GET /api/v1/auth/session'

/** The dashboard's "today" is the server timezone's calendar day, so the fixture must follow the real clock. */
const todayInTimezone = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())

function makeAttempt(id: string, title: string, slug: string): AttemptSummary {
  return {
    id,
    mode: 'SKILL_TEST',
    status: 'IN_PROGRESS',
    result_status: 'PENDING',
    exam: { id: `exam-${id}`, slug, title, kind: 'SKILL_TEST', skill: 'LISTENING', module: 'ACADEMIC', version: 1 },
    started_at: '2026-12-09T10:00:00+07:00',
    deadline_at: null,
    submitted_at: null,
    expired_at: null,
    score: null,
    progress: null,
  }
}

function makeHistoryItem(
  id: string,
  title: string,
  daysAgo: number,
  status: ProgressHistoryItem['status'],
  band: number | null,
): ProgressHistoryItem {
  const date = new Date(Date.now() - daysAgo * 86_400_000).toISOString()
  return {
    attempt_id: id,
    status,
    mode: 'SKILL_TEST',
    started_at: date,
    submitted_at: status === 'SUBMITTED' ? date : null,
    raw_score: null,
    raw_max: null,
    band,
    exam: { title, slug: id, skill: 'READING', kind: 'SKILL_TEST', thumbnail_url: null },
  }
}

function customer(
  attempts: AttemptSummary[] = [],
  history: ProgressHistoryItem[] = [],
  studySeconds = 0,
  dailyGoal?: number,
) {
  const baseUser = makeUser()
  const user = dailyGoal === undefined
    ? baseUser
    : {
        ...baseUser,
        learning_goals: {
          ...baseUser.learning_goals,
          daily_study_minutes: dailyGoal,
        },
      }
  return mockServer({
    [SESSION]: { body: { data: user } },
    'GET /api/v1/attempts': { body: listOf(attempts.slice(0, 1), { per_page: 1, total: attempts.length }) },
    'GET /api/v1/progress/summary': {
      body: {
        data: {
          range: 'week',
          from: null,
          to: `${todayInTimezone('Asia/Ho_Chi_Minh')}T16:05:00+07:00`,
          timezone: 'Asia/Ho_Chi_Minh',
          tests_taken: { count: 0, previous: null },
          latest_band: null,
          skills: [
            { skill: 'LISTENING', attempts: 2, latest_band: 7, average_band: 6.5, average_accuracy: 0.8, trend: [] },
            { skill: 'READING', attempts: 1, latest_band: 6, average_band: 6, average_accuracy: 0.75, trend: [] },
            { skill: 'WRITING', attempts: 1, latest_band: 5.5, average_band: 5.5, average_accuracy: null, trend: [] },
            { skill: 'SPEAKING', attempts: 1, latest_band: 6, average_band: null, average_accuracy: null, trend: [] },
          ],
          study: {
            total_seconds: 0,
            streak: { current: 0, longest: 0, freezes_available: 0 },
            by_day: studySeconds > 0 ? [{ date: todayInTimezone('Asia/Ho_Chi_Minh'), seconds: studySeconds }] : [],
          },
          history,
        },
      },
    },
    'GET /api/v1/vocabulary/review/queue': {
      body: {
        data: [],
        meta: {
          counts: { due: 0, new_available: 0, new_today: 0, reviewed_today: 0, goal: 10 },
          has_more: false,
          next_offset: null,
        },
        accent: 'en-GB',
        show_vi: true,
      },
    },
    'GET /api/v1/me/schedule': { body: { data: [] } },
    'GET /api/v1/me/study-sessions': { body: { data: [] } },
    'GET /api/v1/exams': { body: listOf([]) },
    'GET /api/v1/courses': { body: { data: [] } },
    'GET /api/v1/vocabulary/decks': { body: listOf([]) },
    'GET /api/v1/account/overview': {
      body: {
        data: {
          active_packages_count: 0,
          active_package: null,
          tests_remaining: { limited: 0, has_unlimited: false },
          nearest_expiry: null,
          total_orders: 0,
          recent_transactions: [],
          vocabulary: { due_today: 0, new: 0, learning: 0, reviewing: 0, mastered: 0, total: 0 },
        },
      },
    },
  })
}

const hello = () => screen.findByRole('heading', { level: 1, name: 'Hi Ann' })
const region = (name: string) => screen.getByRole('region', { name })

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.localStorage.clear()
  window.sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  resetViewport()
  window.localStorage.clear()
})

describe('Dashboard home: greeting banner', () => {
  it('greets the signed-in user by first name in an h1', async () => {
    customer()
    renderApp('/dashboard')
    const h1 = await hello()
    expect(screen.getAllByRole('heading', { level: 1 })).toEqual([h1])
    expect(region('Hi Ann')).toContainElement(h1)
    expect(h1.querySelector('.dh-hero__name')).toHaveTextContent('Ann')
  })

  it('shows the banner illustration as a decorative image', async () => {
    customer()
    renderApp('/dashboard')
    await hello()
    const art = region('Hi Ann').querySelector('img.dh-hero__art')
    expect(art).not.toBeNull()
    expect(art).toHaveAttribute('alt', '')
    expect(art).toHaveAttribute('aria-hidden', 'true')
    expect(art?.getAttribute('src')).toMatch(/hero-student-640/)
    expect(within(region('Hi Ann')).queryByRole('img')).toBeNull()
  })

  it('shows only live tasks on the Today card', async () => {
    customer()
    renderApp('/dashboard')
    await hello()
    expect(await screen.findByRole('region', { name: 'Today' })).toBeInTheDocument()
    const stack = document.querySelector<HTMLElement>('.dh__stack')!
    expect(stack.children).toHaveLength(5)
    expect(stack.firstElementChild).toHaveClass('dh-hero')
    expect(stack.children[1]).toHaveClass('dh-today')
    const today = screen.getByRole('region', { name: 'Today' })
    const summary = await within(today).findByLabelText('Done 0/1')
    expect(summary).toHaveTextContent('Done 0/1')
    expect(summary.querySelector('img.emoji')).toBeNull()
    const tasks = within(today).getAllByRole('listitem')
    expect(tasks).toHaveLength(1)
    expect(within(today).queryByText('Review 8 due words')).not.toBeInTheDocument()
    expect(within(today).queryByText('IELTS Writing class')).not.toBeInTheDocument()

    const pairedCards = stack.children[2]
    expect(pairedCards).toHaveClass('dh__row', 'dh__row--skills-results')
    expect(pairedCards?.children).toHaveLength(2)
    const skills = await screen.findByRole('region', { name: 'Your skills' })
    expect(within(skills).getByRole('link', { name: 'View progress' })).toHaveAttribute('href', '/dashboard/progress')
    expect(skills.querySelector('h2 .dh-card__emoji')).toBeNull()
    const skillRows = within(skills).getAllByRole('listitem')
    expect(skillRows).toHaveLength(4)
    expect(skillRows.map((row) => row.querySelector('.dh-skill-average__label')?.textContent)).toEqual([
      'Listening',
      'Reading',
      'Writing',
      'Speaking',
    ])
    expect(within(skillRows[0]).getByRole('meter', { name: 'Listening' })).toHaveAttribute('aria-valuenow', '6.5')
    expect(within(skillRows[1]).getByRole('meter', { name: 'Reading' })).toHaveAttribute('aria-valuenow', '6')
    expect(within(skillRows[2]).getByRole('meter', { name: 'Writing' })).toHaveAttribute('aria-valuenow', '5.5')
    expect(skillRows[3]).toHaveTextContent('No data')
    expect(within(skillRows[3]).queryByRole('meter')).toBeNull()
    expect(within(skills).queryByText(/goal|target/i)).toBeNull()
    const results = await screen.findByRole('region', { name: 'Recent results' })
    expect(results).toHaveClass('dh-card--results')
    expect(within(results).getByRole('link', { name: 'See all' })).toHaveAttribute('href', '/dashboard/progress')
    expect(within(results).getByText('No completed tests yet.')).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: /Library/ })).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: /Vocabulary/ })).toBeInTheDocument()
  })

  it('shows the configured daily goal and seven-day study bars in the Home rail', async () => {
    setViewport(1440)
    customer([], [], 21 * 60, 30)
    renderApp('/dashboard')
    await hello()

    const rail = within(document.getElementById('dash-rail')!)
    const goal = await rail.findByRole('region', { name: "Today's goal" })
    expect(within(goal).getByRole('progressbar', { name: "Today's study goal progress" })).toHaveAttribute(
      'aria-valuenow',
      '70',
    )
    expect(within(goal).getByText('21 / 30 minutes')).toBeInTheDocument()
    const chart = within(goal).getByRole('list', { name: 'Study minutes over the last 7 days' })
    expect(within(chart).getAllByRole('listitem')).toHaveLength(7)
    expect(goal.querySelectorAll('.today-goal-rail__bar')).toHaveLength(7)
    expect(goal.querySelectorAll('.today-goal-rail__bar.is-today')).toHaveLength(1)
    const weekday = new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${todayInTimezone('Asia/Ho_Chi_Minh')}T00:00:00Z`))
    expect(within(chart).getAllByText(weekday)).toHaveLength(1)
  })

  it('keeps the Home goal card available from the collapsed rail dock', async () => {
    setViewport(1440)
    window.localStorage.setItem('dash.railCollapsed', '1')
    customer()
    renderApp('/dashboard')
    await hello()

    const trigger = await screen.findByRole('button', { name: "Today's goal" })
    await userEvent.click(trigger)
    expect(await screen.findByRole('region', { name: "Today's goal" })).toBeInTheDocument()
  })

  it('fades completed task text without striking it through', async () => {
    customer([], [], 3600)
    renderApp('/dashboard')
    await hello()
    const today = screen.getByRole('region', { name: 'Today' })
    const task = await within(today).findByRole('listitem')

    expect(task).toHaveClass('is-done')
    expect(task.querySelector('.dh-today__label')).not.toHaveStyle({ textDecoration: 'line-through' })
    expect(task.querySelector('del, s')).toBeNull()
  })

  it('shows the newest completed real results and makes missing bands explicit', async () => {
    customer(
      [],
      [
        makeHistoryItem('old', 'Older test', 8, 'SUBMITTED', 5.5),
        makeHistoryItem('second', 'Listening S3', 5, 'SUBMITTED', 7),
        makeHistoryItem('unscored', 'Full mock #4', 3, 'EXPIRED', null),
        makeHistoryItem('newest', 'C18 Reading 2', 1, 'SUBMITTED', 6.5),
        makeHistoryItem('in-progress', 'Still in progress', 0, 'IN_PROGRESS', 8),
      ],
    )
    renderApp('/dashboard')

    const results = await screen.findByRole('region', { name: 'Recent results' })
    await within(results).findByText('C18 Reading 2')
    const rows = within(results).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows.map((row) => row.querySelector('.dh-row__name')?.textContent)).toEqual([
      'C18 Reading 2',
      'Full mock #4',
      'Listening S3',
    ])
    expect(within(rows[0]).getByText('yesterday')).toBeInTheDocument()
    expect(within(rows[0]).getByLabelText('Band 6.5')).toHaveTextContent('6.5')
    expect(within(rows[1]).getByText('3 days ago')).toBeInTheDocument()
    expect(within(rows[1]).getByLabelText('No band score available')).toHaveTextContent('—')
    expect(within(rows[2]).getByText('5 days ago')).toBeInTheDocument()
    expect(within(results).queryByText('Still in progress')).not.toBeInTheDocument()
    expect(within(results).queryByText('Sample data')).not.toBeInTheDocument()
    expect(within(results).getByText('Practice estimate, not an official IELTS score')).toBeInTheDocument()
  })

  it('offers to resume the newest unfinished test with an arrow and direct attempt link', async () => {
    customer([
      makeAttempt('ATT2', 'Listening Practice', 'listening-practice'),
      makeAttempt('ATT1', 'Reading Practice', 'reading-practice'),
    ])
    renderApp('/dashboard')
    const hero = await screen.findByRole('region', { name: 'Hi Ann' })
    expect(await within(hero).findByText('Would you like to continue Listening Practice?')).toBeInTheDocument()
    const continueLink = within(hero).getByRole('link', { name: 'Continue test' })
    expect(continueLink).toHaveAttribute('href', '/exam/attempts/ATT2')
    expect(continueLink.querySelector('svg')).toHaveClass('lucide-arrow-right')
    expect(within(hero).queryByText('Coming soon')).toBeNull()
  })

  it('introduces the test library when there is no unfinished test', async () => {
    customer()
    renderApp('/dashboard')
    const hero = await screen.findByRole('region', { name: 'Hi Ann' })
    expect(await within(hero).findByText('Explore the IELTS test library and choose a test to start practising.')).toBeInTheDocument()
    expect(within(hero).getByRole('link', { name: 'Explore test library' })).toHaveAttribute('href', '/dashboard/library')
    expect(within(hero).queryByText('Coming soon')).toBeNull()
  })

  it('shows an error and recovers when loading unfinished tests succeeds on retry', async () => {
    const user = userEvent.setup()
    let requests = 0
    mockServer({
      [SESSION]: { body: { data: makeUser() } },
      'GET /api/v1/attempts': () =>
        ++requests === 1
          ? { status: 500, body: { message: 'Unavailable' } }
          : { body: listOf([]) },
    })
    renderApp('/dashboard')
    expect(await screen.findByRole('heading', { name: "Couldn't load your test progress" })).toBeInTheDocument()
    await user.click(within(region('Hi Ann')).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'Explore test library' })).toHaveAttribute('href', '/dashboard/library')
  })

  it('falls back to a generic greeting without a user (or without a usable name)', () => {
    const auth = (user: unknown) => ({ user, status: 'authenticated' }) as unknown as AuthContextValue
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    queryClient.setQueryData(examKeys.attempts({ status: 'IN_PROGRESS', per_page: 1 }), {
      data: [],
      meta: { current_page: 1, per_page: 1, total: 0, last_page: 1 },
    })
    const { rerender } = render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <I18nProvider>
            <AuthContext.Provider value={auth(null)}>
              <GreetingHero />
            </AuthContext.Provider>
          </I18nProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Hi there' })).toBeInTheDocument()
    rerender(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <I18nProvider>
            <AuthContext.Provider value={auth(makeUser({ name: '   ' }))}>
              <GreetingHero />
            </AuthContext.Provider>
          </I18nProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Hi there' })).toBeInTheDocument()
  })

  it('localizes the greeting banner in Vietnamese', async () => {
    setViewport(1440)
    window.localStorage.setItem('locale', 'vi')
    customer()
    renderApp('/dashboard')
    const hero = await screen.findByRole('region', { name: 'Chào Ann' })
    expect(await within(hero).findByText('Khám phá thư viện đề thi IELTS và chọn đề phù hợp để bắt đầu luyện tập.')).toBeInTheDocument()
    expect(within(hero).getByRole('link', { name: 'Khám phá thư viện' })).toHaveAttribute('href', '/dashboard/library')
    expect(document.querySelector('.dh__stack')?.children).toHaveLength(5)
    expect(screen.getByRole('region', { name: 'Hôm nay' })).toBeInTheDocument()
    const skills = screen.getByRole('region', { name: 'Kỹ năng' })
    expect(within(skills).getByRole('link', { name: 'Xem tiến độ' })).toHaveAttribute('href', '/dashboard/progress')
    const results = screen.getByRole('region', { name: 'Kết quả gần đây' })
    expect(within(results).getByRole('link', { name: 'Tất cả' })).toHaveAttribute('href', '/dashboard/progress')
    const rail = within(document.getElementById('dash-rail')!)
    const goal = await rail.findByRole('region', { name: 'Mục tiêu hôm nay' })
    expect(within(goal).getByText('0 / 60 phút')).toBeInTheDocument()
    const chart = within(goal).getByRole('list', { name: 'Thời gian học 7 ngày gần nhất' })
    expect(within(chart).getAllByText('T4')).toHaveLength(1)
  })
})

describe('Sidebar line icons', () => {
  const navItems = () =>
    [
      ...screen
        .getByRole('navigation', { name: 'Dashboard navigation' })
        .querySelectorAll<HTMLElement>('.snav__item:not(.snav__item--sub)'),
    ]

  function expectDecorativeIcon(items: HTMLElement[]) {
    expect(items.length).toBeGreaterThan(0)
    for (const item of items) {
      expect(item.querySelector('img')).toBeNull()
      const icon = item.querySelector('svg.lucide:not(.snav__chev)')
      expect(icon).not.toBeNull()
      expect(icon).toHaveAttribute('aria-hidden', 'true')
      expect(item).toHaveAccessibleName(item.querySelector('.snav__label')!.textContent!)
    }
  }

  it('uses a house icon for Home and decorative line icons for customer tabs', async () => {
    setViewport(1280)
    customer()
    renderApp('/dashboard')
    await hello()
    const items = navItems()
    expectDecorativeIcon(items)
    const home = within(screen.getByRole('navigation', { name: 'Dashboard navigation' })).getByRole('link', {
      name: 'Home',
    })
    expect(home.querySelector('svg')).toHaveClass('lucide-house')
  })

  it('admin tabs render decorative line icons', async () => {
    setViewport(1280)
    mockServer({
      [SESSION]: { body: { data: makeUser({ role: 'ADMIN' }) } },
      'GET /api/v1/admin/overview': {
        body: {
          data: {
            range: '30d',
            from: null,
            to: '2026-11-28T00:00:00Z',
            users: { total: 1, new_in_range: 0 },
            packages: { active: 0, total: 0 },
            orders: { total: 0, by_status: {} },
            revenue: {
              gross: { amount: 0, currency: 'USD' },
              refunded: { amount: 0, currency: 'USD' },
              net: { amount: 0, currency: 'USD' },
            },
            pending_payments: { count: 0, amount: { amount: 0, currency: 'USD' } },
            recent_transactions: [],
          },
        },
      },
    })
    renderApp('/admin')
    await screen.findByRole('heading', { level: 1, name: 'Overview' }, { timeout: 5000 })
    const items = navItems()
    expect(items).toHaveLength(10)
    expectDecorativeIcon(items)
  })
})

describe('Emoji component', () => {
  it('is decorative (empty alt, aria-hidden) without a label', () => {
    const { container } = render(<Emoji name="sparkles" size={20} />)
    const img = container.querySelector('img')!
    expect(img).toHaveAttribute('alt', '')
    expect(img).toHaveAttribute('aria-hidden', 'true')
    expect(img).toHaveAttribute('width', '20')
    expect(img).toHaveAttribute('height', '20')
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('is a named image with a label', () => {
    render(<Emoji name="sparkles" label="Sparkles" />)
    const img = screen.getByRole('img', { name: 'Sparkles' })
    expect(img).not.toHaveAttribute('aria-hidden')
    expect(img).toHaveAttribute('alt', 'Sparkles')
    expect(img).toHaveAttribute('width', '24')
  })
})
