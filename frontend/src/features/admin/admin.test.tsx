import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeUser, mockServer } from '../../test/authHelpers'
import { renderApp } from '../../test/renderApp'

describe('admin overview', () => {
  it('shows user figures without legacy commerce statistics', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } },
      'GET /api/v1/admin/overview': {
        body: {
          data: {
            range: '30d',
            from: null,
            to: '2026-11-28T00:00:00Z',
            users: { total: 12, new_in_range: 3 },
          },
        },
      },
    })

    renderApp('/admin')

    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument()
    expect(await screen.findByLabelText('Users: 12')).toBeInTheDocument()
    // The page itself: the site footer links to "Payment methods".
    expect(within(screen.getByRole('main')).queryByText(/revenue|payment|order/i)).not.toBeInTheDocument()
  })
})
