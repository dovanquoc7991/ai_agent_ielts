import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockApi, renderApp } from '../../test/renderApp'
import { resetViewport, setViewport } from '../../test/helpers'

beforeEach(() => {
  setViewport(1440)
  window.localStorage.setItem('locale', 'en')
  mockApi({
    '/api/v1/me': {
      body: {
        data: {
          id: 1,
          name: 'Ann Lee',
          email: 'ann@example.test',
          phone: null,
          locale: 'en',
          role: 'CUSTOMER',
          email_verified: true,
          email_verified_at: '2026-11-28T10:00:00+00:00',
          created_at: '2026-11-28T10:00:00+00:00',
        },
      },
    },
    '/api/v1/account/overview': { body: { data: null } },
    '/api/v1/account/orders': {
      body: { data: [], links: {}, meta: { current_page: 1, per_page: 15, total: 0, last_page: 1 } },
    },
  })
})

afterEach(() => {
  window.localStorage.clear()
  resetViewport()
  vi.unstubAllGlobals()
})

describe('Progress page', () => {
  it('shows overview sample metrics and applies the time range only to the overview', async () => {
    const user = userEvent.setup()
    renderApp('/dashboard/progress')

    const title = await screen.findByRole('heading', { level: 1, name: 'Progress' })
    expect(title).toHaveClass('visually-hidden')
    const overview = screen.getByRole('region', { name: 'Progress Overview' })
    expect(within(overview).getByText('13')).toBeInTheDocument()
    expect(within(overview).getByText('6.5')).toBeInTheDocument()
    expect(within(overview).getByText('+0.5')).toBeInTheDocument()
    expect(within(overview).getByText('vs previous test (6.0)')).toBeInTheDocument()
    expect(within(overview).getByText('22h 50m')).toBeInTheDocument()
    const overviewEmojiSources = Array.from(
      overview.querySelectorAll<HTMLImageElement>('.pr-stat__icon .emoji'),
      (icon) => icon.getAttribute('src'),
    )
    expect(overviewEmojiSources).toHaveLength(3)
    expect(overviewEmojiSources[0]).toContain('scroll.svg')
    expect(overviewEmojiSources[1]).toContain('trophy.svg')
    expect(overviewEmojiSources[2]).toContain('stopwatch.svg')
    expect(screen.getByRole('region', { name: 'Skills Overview' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Course Progress' })).getAllByRole('article')).toHaveLength(3)

    await user.selectOptions(screen.getByRole('combobox', { name: 'Time range' }), 'week')
    expect(within(overview).getByText('4')).toBeInTheDocument()
    expect(within(overview).getByText('6h 20m')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Performance' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Learning Activity' })).toBeInTheDocument()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Time range' }), 'all')
    expect(within(overview).getByText('126')).toBeInTheDocument()
    expect(within(overview).getByText('184h 30m')).toBeInTheDocument()
    expect(within(overview).getAllByText('No comparison')).toHaveLength(2)
  })

  it('shows one performance line at a time and toggles the target band separately', async () => {
    const user = userEvent.setup()
    renderApp('/dashboard/progress')

    const performance = await screen.findByRole('region', { name: 'Performance' })
    const reading = within(performance).getByRole('radio', { name: /Reading/ })
    expect(reading).not.toBeChecked()
    expect(within(performance).getByRole('radio', { name: /Overall/ })).toBeChecked()
    await user.click(reading)
    expect(reading).toBeChecked()
    expect(within(performance).getByRole('radio', { name: /Overall/ })).not.toBeChecked()
    expect(within(performance).getByText('+2.2')).toBeInTheDocument()
    const targetSwitch = within(performance).getByRole('switch', { name: 'Target Band' })
    expect(performance.querySelector('.pr-performance__chart')?.firstElementChild).toHaveClass('pr-target-switch')
    expect(targetSwitch).not.toBeChecked()
    await user.click(targetSwitch)
    expect(targetSwitch).toBeChecked()
  })

  it('opens one shared details dialog on the requested tab and keeps the other tabs available', async () => {
    const user = userEvent.setup()
    renderApp('/dashboard/progress')

    const skills = await screen.findByRole('region', { name: 'Skills Overview' })
    expect(within(skills).getAllByRole('button', { name: 'View details' })).toHaveLength(1)
    await user.click(within(skills).getByRole('button', { name: 'View details' }))
    const dialog = await screen.findByRole('dialog', { name: 'Progress details' })
    expect(within(dialog).getByRole('tab', { name: 'Skills' })).toHaveClass('is-active')
    expect(within(dialog).getByRole('tab', { name: 'Skills' })).toHaveAttribute('aria-selected', 'true')
    expect(within(dialog).getByRole('tab', { name: 'Skills' })).toHaveFocus()
    expect(within(dialog).getByRole('tab', { name: 'Activity' })).not.toHaveFocus()
    expect(within(dialog).getByRole('heading', { name: 'Skills Overview' })).toBeInTheDocument()
    const skillTrends = within(dialog).getByRole('figure', { name: 'Skill band trends' })
    expect(skillTrends.querySelectorAll('.pr-skill-history-legend__item')).toHaveLength(4)
    expect(skillTrends.querySelectorAll('.recharts-bar')).toHaveLength(4)
    expect(skillTrends.querySelector('.recharts-line')).toBeNull()
    expect(within(dialog).queryByRole('table')).toBeNull()
    expect(within(dialog).getAllByText('Improving steadily')).toHaveLength(3)

    await user.click(within(dialog).getByRole('tab', { name: 'Test history' }))
    expect(within(dialog).getByText('Cue Cards: People & Experiences')).toBeInTheDocument()
    expect(within(dialog).getByText('Writing Task 2 Assessment')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('tab', { name: 'Activity' }))
    expect(within(dialog).getByRole('heading', { name: 'Study activity' })).toBeInTheDocument()
    expect(within(dialog).getByText('184h 30m')).toBeInTheDocument()
    expect(within(dialog).getByRole('combobox', { name: 'Time range' }).querySelectorAll('option')).toHaveLength(4)
    expect(within(dialog).queryByRole('combobox', { name: 'Activity type' })).toBeNull()
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Time range' }), 'week')
    expect(within(dialog).getByText('6h 20m')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('tab', { name: 'Courses' }))
    expect(within(dialog).getByText('IELTS Writing Task 2 Masterclass')).toBeInTheDocument()
    expect(within(dialog).getByText('Academic Vocabulary Builder')).toBeInTheDocument()
    expect(within(dialog).getByText('IELTS Speaking Confidence')).toBeInTheDocument()
    expect(within(dialog).getByText('Final assessment: 94%')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    const courses = screen.getByRole('region', { name: 'Course Progress' })
    await user.click(within(courses).getByRole('button', { name: 'View all' }))
    const courseDialog = await screen.findByRole('dialog', { name: 'Progress details' })
    expect(within(courseDialog).getByRole('tab', { name: 'Courses' })).toHaveAttribute('aria-selected', 'true')

    await user.click(within(courseDialog).getByRole('button', { name: 'Close' }))
    const history = screen.getByRole('region', { name: 'Test History' })
    await user.click(within(history).getByRole('button', { name: 'View all' }))
    const historyDialog = await screen.findByRole('dialog', { name: 'Progress details' })
    expect(within(historyDialog).getByRole('tab', { name: 'Test history' })).toHaveAttribute('aria-selected', 'true')
    expect(within(historyDialog).getByRole('region', { name: 'Test History' }).querySelector('.pr-table-scroll--dialog')).not.toBeNull()

    await user.click(within(historyDialog).getByRole('button', { name: 'Close' }))
    const activity = screen.getByRole('region', { name: 'Learning Activity' })
    await user.click(within(activity).getByRole('button', { name: 'See all your activity' }))
    const activityDialog = await screen.findByRole('dialog', { name: 'Progress details' })
    expect(within(activityDialog).getByRole('tab', { name: 'Activity' })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows the progress-only rail with a flame streak and selectable goal periods', async () => {
    const user = userEvent.setup()
    renderApp('/dashboard/progress')

    const streak = await screen.findByRole('region', { name: 'Study streak' })
    expect(streak.querySelector('.lucide-flame')).not.toBeNull()
    expect(within(streak).getByText('5-day streak')).toBeInTheDocument()

    const goal = screen.getByRole('region', { name: 'My goal' })
    expect(within(goal).getByRole('progressbar', { name: 'Daily study goal progress' })).toHaveAttribute('aria-valuenow', '75')
    const weekGoal = within(goal).getByRole('button', { name: 'Weekly' })
    await user.click(weekGoal)
    expect(weekGoal).toHaveAttribute('aria-pressed', 'true')
    expect(within(goal).getByRole('progressbar', { name: 'Weekly study goal progress' })).toHaveAttribute('aria-valuenow', '79')
    expect(within(goal).getByText('380 / 480 min')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'For you next' })).toBeInTheDocument()
  })

  it('keeps Progress widgets off other signed-in pages', async () => {
    renderApp('/dashboard/orders')
    await screen.findByRole('heading', { level: 1, name: 'Orders' })
    expect(screen.queryByRole('region', { name: 'Study streak' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'My goal' })).toBeNull()
  })

  it('translates the Progress page and its rail to Vietnamese', async () => {
    const user = userEvent.setup()
    renderApp('/dashboard/progress')
    await screen.findByRole('heading', { level: 1, name: 'Progress' })

    const rail = screen.getByRole('complementary')
    await user.click(within(rail).getByRole('button', { name: 'EN – Language: English' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Tiếng Việt' }))

    expect(await screen.findByRole('heading', { name: 'Tổng quan tiến độ' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Hiệu suất' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Chuỗi ngày học' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hằng tuần' })).toBeInTheDocument()
  })
})
