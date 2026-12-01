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

describe('Library page', () => {
  it('shows the full sample catalog, plan requirements, new labels and existing progress', async () => {
    renderApp('/dashboard/library')

    const pageTitle = await screen.findByRole('heading', { level: 1, name: 'Your learning library' })
    expect(pageTitle).toHaveClass('visually-hidden')
    const catalog = screen.getByRole('region', { name: 'Library resources' })
    expect(within(catalog).getAllByRole('article')).toHaveLength(8)
    expect(within(catalog).getByRole('article', { name: 'Cambridge IELTS Academic Practice 07' })).toBeInTheDocument()
    const premiumBadge = within(catalog).getByText('Premium').closest('.lib-cover-badge--premium')
    expect(premiumBadge).not.toBeNull()
    expect(premiumBadge?.querySelector('svg')).not.toBeNull()
    expect(within(catalog).getAllByText('Plus')).toHaveLength(3)
    expect(within(catalog).getByText('Premium')).toBeInTheDocument()
    expect(within(catalog).getAllByText('New')).toHaveLength(4)
    const newBadge = within(catalog).getAllByText('New')[0].closest('.lib-cover-badge--new')
    expect(newBadge).not.toBeNull()
    expect(newBadge?.querySelector('svg')).toBeNull()
    expect(
      within(catalog)
        .getAllByText('Plus')
        .every((badge) => badge.closest('.lib-cover-badge--plus')),
    ).toBe(true)
    const course = within(catalog).getByRole('article', { name: 'IELTS Writing: Build a Better Task 2' })
    const includesTestFlag = within(course).getByText('Includes test')
    expect(includesTestFlag.closest('.lib-card__tag-row')).not.toBeNull()
    expect(includesTestFlag.querySelector('svg')).toBeNull()
    expect(within(course).getByText('Includes test').closest('.lib-card__meta')).toBeNull()
    const noTestCourse = within(catalog).getByRole('article', { name: 'Build Your IELTS Vocabulary Habit' })
    expect(within(noTestCourse).queryByText('No test')).toBeNull()
    expect(within(catalog).getByRole('progressbar', { name: 'Learning progress: 68%' })).toHaveAttribute(
      'aria-valuenow',
      '68',
    )
  })

  it('keeps Library-only widgets off other dashboard pages', async () => {
    renderApp('/dashboard/orders')

    await screen.findByRole('heading', { level: 1, name: 'Orders' })
    expect(screen.queryByRole('region', { name: 'New in Library' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Learning activity' })).toBeNull()
  })

  it('filters by category and search text, and sorts the visible results', async () => {
    const user = userEvent.setup()
    renderApp('/dashboard/library')
    await screen.findByRole('heading', { level: 1, name: 'Your learning library' })

    await user.click(screen.getByRole('button', { name: 'Courses' }))
    let catalog = screen.getByRole('region', { name: 'Library resources' })
    expect(within(catalog).getAllByRole('article')).toHaveLength(2)
    expect(within(catalog).queryByText('Cambridge IELTS Academic Practice 07')).toBeNull()

    await user.clear(screen.getByRole('searchbox', { name: 'Search library' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search library' }), 'Vocabulary')
    catalog = screen.getByRole('region', { name: 'Library resources' })
    expect(within(catalog).getAllByRole('article')).toHaveLength(1)
    expect(within(catalog).getByRole('heading', { name: 'Build Your IELTS Vocabulary Habit' })).toBeInTheDocument()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'name')
    expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveValue('name')
    expect(
      within(screen.getByRole('heading', { name: 'All tests & courses' }).parentElement as HTMLElement).getByRole(
        'combobox',
        { name: 'Sort by' },
      ),
    ).toBeInTheDocument()
  })

  it('filters by required plan and new status from the Filter control', async () => {
    const user = userEvent.setup()
    renderApp('/dashboard/library')
    await screen.findByRole('heading', { level: 1, name: 'Your learning library' })

    await user.click(screen.getByRole('button', { name: 'Filters' }))
    const filterPanel = screen.getByRole('region', { name: 'Additional filters' })
    await user.selectOptions(within(filterPanel).getByRole('combobox', { name: 'Required plan' }), 'plus')
    let catalog = screen.getByRole('region', { name: 'Library resources' })
    expect(within(catalog).getAllByRole('article')).toHaveLength(3)

    await user.click(within(filterPanel).getByRole('checkbox', { name: 'New resources only' }))
    catalog = screen.getByRole('region', { name: 'Library resources' })
    expect(within(catalog).getAllByRole('article')).toHaveLength(2)
    expect(within(catalog).getByRole('article', { name: 'IELTS Writing: Build a Better Task 2' })).toBeInTheDocument()
    expect(within(catalog).getByRole('article', { name: 'Reading Passage 1: Matching Information' })).toBeInTheDocument()
  })

  it('shows capped cover thumbnails and circular day/week/month goal progress in the Library rail', async () => {
    renderApp('/dashboard/library')

    const newPanel = await screen.findByRole('region', { name: 'New in Library' })
    expect(within(newPanel).getAllByRole('listitem')).toHaveLength(3)
    expect(within(newPanel).queryByRole('button', { name: /see all/i })).toBeNull()
    expect(within(newPanel).queryByText('New')).toBeNull()
    expect(
      within(newPanel)
        .getAllByRole('listitem')
        .every((item) => item.querySelector('.lib-new-list__thumb')),
    ).toBe(true)
    expect(newPanel.querySelector('.lib-new-list__icon')).toBeNull()

    const activity = screen.getByRole('region', { name: 'Learning activity' })
    expect(within(activity).getAllByRole('progressbar')).toHaveLength(3)
    expect(within(activity).getByRole('progressbar', { name: 'Today study goal progress' })).toHaveAttribute(
      'aria-valuenow',
      '71',
    )
    expect(within(activity).getByRole('progressbar', { name: 'This week study goal progress' })).toHaveAttribute(
      'aria-valuenow',
      '42',
    )
    expect(within(activity).getByRole('progressbar', { name: 'This month study goal progress' })).toHaveAttribute(
      'aria-valuenow',
      '32',
    )
    expect(within(activity).getByText('2 tests')).toBeInTheDocument()
    expect(within(activity).getByText('1h 25m of 2h')).toBeInTheDocument()
    expect(within(activity).getByText('4h 10m of 10h')).toBeInTheDocument()
    expect(within(activity).getByText('12h 45m of 40h')).toBeInTheDocument()
  })
})
