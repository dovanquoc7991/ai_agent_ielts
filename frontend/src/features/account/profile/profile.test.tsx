import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../../test/authHelpers'
import { polyfillDialog } from '../../../test/helpers'
import { makePlan, planReply } from '../../../test/planHelpers'
import { renderApp } from '../../../test/renderApp'
import { resetThrottlesForTests } from '../../auth/throttle'

/** Profile overview (header, progress, account rows) and the Edit view, on /dashboard/profile. */

const SUMMARY = 'GET /api/v1/progress/summary'

const summary = (over: Record<string, unknown> = {}) => ({
  data: {
    range: 'all',
    from: null,
    to: '2026-12-08',
    timezone: 'Asia/Ho_Chi_Minh',
    tests_taken: { count: 12, previous: null },
    latest_band: { band: 6.5, skill: 'LISTENING', at: '2026-12-05T10:00:00+07:00', previous: 6 },
    skills: [],
    study: { total_seconds: 5400, streak: { current: 4, longest: 9 }, by_day: [] },
    history: [],
    ...over,
  },
})

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
})

/** PATCH /me echoes the body onto the user (an uploaded photo becomes an avatar URL). */
function server(user = makeUser(), extra: Record<string, ServerReply> = {}) {
  const update = (_u: URL, init: RequestInit | undefined) => {
    const body =
      init?.body instanceof FormData
        ? Object.fromEntries(init.body.entries())
        : (JSON.parse(String(init?.body)) as Record<string, unknown>)
    const next: Record<string, unknown> = { ...user, ...body }
    if (body.avatar_image) {
      next.avatar_id = null
      next.avatar_image_url = 'http://localhost/api/v1/me/avatar'
      delete next.avatar_image
      delete next._method
    }
    return { body: { data: next } }
  }
  return mockServer({
    'GET /api/v1/me': { body: { data: user } },
    'GET /api/v1/me/sessions': { body: { data: [] } },
    'GET /api/v1/me/plan': planReply(makePlan('FREE', { FULL_MOCK: { used: 1 } })),
    [SUMMARY]: { body: summary() },
    'PATCH /api/v1/me': update,
    'POST /api/v1/me': update,
    ...extra,
  })
}

async function openEdit() {
  renderApp('/dashboard/profile')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Edit profile' }))
  await screen.findByRole('heading', { level: 1, name: 'Edit profile' })
  return user
}

describe('ProfileHeader', () => {
  it('shows the nickname in bold and the full name under it', async () => {
    server(makeUser({ nickname: 'Annie' }))
    renderApp('/dashboard/profile')
    const hero = await screen.findByRole('region', { name: 'Personal information' })
    expect(hero.querySelector('.profile-hero__name')).toHaveTextContent('Annie')
    expect(hero.querySelector('.profile-hero__fullname')).toHaveTextContent('Ann Lee')
  })

  describe('Profile usage summary', () => {
    it('shows quota charts below progress and opens the detailed usage dialog', async () => {
      server()
      renderApp('/dashboard/profile')

      const hero = await screen.findByRole('region', { name: 'Personal information' })
      expect(await within(hero).findByText('Basic')).toHaveClass('profile-hero__plan')
      const section = await screen.findByRole('region', { name: 'Usage & Limits' })
      expect(section.querySelectorAll('.plan-quota__chart')).toHaveLength(3)
      expect(section.querySelector('.profile-usage__content')).toBeInTheDocument()
      expect(within(section).getByRole('button', { name: 'See details' }).querySelector('.lucide-chevron-right')).not.toBeNull()

      await userEvent.click(within(section).getByRole('button', { name: 'See details' }))
      const dialog = await screen.findByRole('dialog', { name: 'Usage & Limits' })
      expect(dialog.querySelector('.modal__title')).toHaveFocus()
      expect(dialog.querySelector('.modal__desc')).toBeNull()
      expect(within(dialog).getByText('Resets Jan 1, 2027')).toBeInTheDocument()
      expect(dialog.querySelectorAll('.plan-quota__chart')).toHaveLength(3)
      const planCard = within(dialog).getByRole('region', { name: 'Current plan' })
      expect(planCard.querySelector('.plan-usage__plan-icon')).toBeNull()
      expect(within(planCard).getByRole('link', { name: 'Upgrade' })).toHaveAttribute('href', '/packages')
      expect(within(planCard).getByRole('link', { name: 'Upgrade' }).querySelector('svg')).toBeNull()
    })
  })

  it('without a nickname shows the full name once; the avatar opens the Edit view', async () => {
    server()
    renderApp('/dashboard/profile')
    const hero = await screen.findByRole('region', { name: 'Personal information' })
    expect(hero.querySelector('.profile-hero__name')).toHaveTextContent('Ann Lee')
    expect(hero.querySelector('.profile-hero__fullname')).toBeNull()
    await userEvent.click(within(hero).getByRole('button', { name: 'Change your avatar' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Edit profile' })).toBeInTheDocument()
  })
})

describe('ProgressSummaryPanel', () => {
  it('shows the four all-time numbers and links to the Progress page', async () => {
    const srv = server()
    renderApp('/dashboard/profile')
    const panel = (await screen.findByRole('heading', { level: 2, name: 'Your progress' })).closest('section')!
    const tiles = await within(panel).findAllByRole('listitem')
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      'Tests taken12',
      'Latest band6.5',
      'Day streak4',
      'Study time1h 30m',
    ])
    expect(within(panel).getByRole('link', { name: 'View details' })).toHaveAttribute('href', '/dashboard/progress')
    expect(srv.calls.some((c) => c.path === '/api/v1/progress/summary?range=all')).toBe(true)
  })

  it('says "Not yet" for the band when no test has a band', async () => {
    server(makeUser(), { [SUMMARY]: { body: summary({ latest_band: null }) } })
    renderApp('/dashboard/profile')
    expect(await screen.findByText('Not yet')).toBeInTheDocument()
  })

  it('shows an empty state before any practice', async () => {
    server(makeUser(), {
      [SUMMARY]: {
        body: summary({ tests_taken: { count: 0, previous: null }, latest_band: null, study: { total_seconds: 0, streak: { current: 0, longest: 0 }, by_day: [] } }),
      },
    })
    renderApp('/dashboard/profile')
    expect(await screen.findByText('No practice yet. Take a test and your progress will show up here.')).toBeInTheDocument()
    expect(screen.queryByText('Tests taken')).toBeNull()
  })

  it('is shown to admins too', async () => {
    const srv = server(makeUser({ role: 'ADMIN' }))
    renderApp('/dashboard/profile')
    expect(await screen.findByRole('heading', { level: 2, name: 'Your progress' })).toBeInTheDocument()
    expect(srv.count('GET', '/api/v1/progress/summary')).toBeGreaterThan(0)
  })
})

describe('AccountSection', () => {
  const row = async (label: string) => (await screen.findByText(label, { selector: '.profile-row__label' })).closest('li')!

  it('expands the password form; typed values survive collapsing it', async () => {
    server()
    renderApp('/dashboard/profile')
    const user = userEvent.setup()
    const password = await row('Password')
    const toggle = within(password).getByRole('button', { name: 'Change password' })
    // Kept mounted (hidden) so a half-typed change survives collapsing.
    const current = screen.getByLabelText(/Current password/)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(current).not.toBeVisible()
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(current).toBeVisible()
    await user.type(current, 'Old-password-1')
    await user.click(toggle)
    expect(current).not.toBeVisible()
    await user.click(toggle)
    expect(current).toHaveValue('Old-password-1')
  })

  it('expands the sessions list from its summary row', async () => {
    server(makeUser(), {
      'GET /api/v1/me/sessions': {
        body: { data: [{ id: 'b'.repeat(64), current: true, ip_address: '127.0.0.1', user_agent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36', last_active_at: '2026-11-28T10:00:00+00:00' }] },
      },
    })
    renderApp('/dashboard/profile')
    const sessions = await row('Sessions')
    expect(await within(sessions).findByText('Devices signed in: 1')).toBeInTheDocument()
    await userEvent.click(within(sessions).getByRole('button', { name: 'View' }))
    expect(await within(sessions).findByText('Chrome on Windows')).toBeInTheDocument()
    expect(within(sessions).getByText('This device')).toBeInTheDocument()
  })

  it('flags an unverified email on its row', async () => {
    server(makeUser({ email_verified: false, email_verified_at: null }))
    renderApp('/dashboard/profile')
    expect(within(await row('Email')).getByText('Not verified')).toBeInTheDocument()
  })
})

describe('EditPersonalInfo', () => {
  it('saves the full name, nickname and phone in one PATCH /me', async () => {
    const srv = server()
    const user = await openEdit()
    const save = screen.getByRole('button', { name: 'Save changes' })
    expect(save).toBeDisabled()
    await user.type(screen.getByLabelText(/Nickname/), '  Annie ')
    await user.type(screen.getByLabelText(/^Phone/), '+84 912 345 678')
    await user.click(save)
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument()
    const call = srv.calls.find((c) => c.method === 'PATCH' && c.path === '/api/v1/me')
    expect(call?.body).toEqual({ name: 'Ann Lee', nickname: 'Annie', phone: '+84 912 345 678' })
    expect(await screen.findByRole('heading', { level: 1, name: 'Your profile' })).toBeInTheDocument()
    expect(screen.getByText('+84 912 345 678')).toBeInTheDocument()
  })

  it('an emptied nickname is sent as null', async () => {
    const srv = server(makeUser({ nickname: 'Annie' }))
    const user = await openEdit()
    await user.clear(screen.getByLabelText(/Nickname/))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await screen.findByText('Changes saved.')
    expect(srv.calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ nickname: null })
  })

  it('sends a chosen preset avatar', async () => {
    const srv = server(makeUser({ avatar_id: 'portrait-03' }))
    const user = await openEdit()
    expect(screen.getByRole('radio', { name: 'Portrait 3' })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: 'Portrait 4' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await screen.findByText('Changes saved.')
    expect(srv.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      avatar_id: 'portrait-04',
      name: 'Ann Lee',
      nickname: null,
      phone: null,
    })
  })

  it('accepts a chosen photo without an error, and a cancelled picker changes nothing', async () => {
    server()
    const user = await openEdit()
    const input = screen.getByLabelText('Upload a photo')
    await user.upload(input, new File(['x'], 'me.png', { type: 'image/png' }))
    expect(screen.getByText('me.png')).toBeInTheDocument()
    expect(screen.queryByText('Choose an avatar.')).toBeNull()

    fireEvent.change(input, { target: { files: [] } })
    expect(screen.getByText('me.png')).toBeInTheDocument()
    expect(screen.queryByText('Choose an avatar.')).toBeNull()

    // The picker's `cancel` bubbles; it must not reach a dialog as its own close request.
    const dialog = input.closest('dialog')
    if (dialog) {
      fireEvent(input, new Event('cancel', { bubbles: true, cancelable: true }))
      expect(dialog).toBeInTheDocument()
    }
  })

  it('uploads a photo through the multipart profile update', async () => {
    const srv = server()
    const user = await openEdit()
    const photo = new File(['image bytes'], 'portrait.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText('Upload a photo'), photo)
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await screen.findByText('Changes saved.')
    const call = srv.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/me')
    expect(call?.body).toMatchObject({ _method: 'PATCH', avatar_image: photo, name: 'Ann Lee' })
  })

  it('validates before sending (nickname length, phone format)', async () => {
    const srv = server()
    const user = await openEdit()
    await user.type(screen.getByLabelText(/Nickname/), 'a'.repeat(61))
    await user.type(screen.getByLabelText(/^Phone/), 'abc')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Use 60 characters or fewer.')).toBeInTheDocument()
    expect(screen.getByText('Use 6 to 32 digits, spaces or + ( ) - .')).toBeInTheDocument()
    expect(srv.count('PATCH', '/api/v1/me')).toBe(0)
  })

  it('maps a 422 to its field and focuses it', async () => {
    server(makeUser(), {
      'PATCH /api/v1/me': {
        status: 422,
        body: { message: 'x', code: 'validation_failed', errors: { phone: ['The phone format is invalid.'] } },
      },
    })
    const user = await openEdit()
    const phone = screen.getByLabelText(/^Phone/)
    await user.type(phone, '12345678')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('The phone format is invalid.')).toBeInTheDocument()
    expect(phone).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(phone).toHaveFocus())
  })

  it('a 422 only on the avatar focuses the avatar picker', async () => {
    server(makeUser({ avatar_id: 'portrait-03' }), {
      'PATCH /api/v1/me': {
        status: 422,
        body: { message: 'x', code: 'validation_failed', errors: { avatar_id: ['The selected avatar is invalid.'] } },
      },
    })
    const user = await openEdit()
    await user.click(screen.getByRole('radio', { name: 'Portrait 4' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('The selected avatar is invalid.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Portrait 4' })).toHaveFocus())
  })

  it('Cancel with unsaved changes asks before discarding; without changes it just goes back', async () => {
    const srv = server()
    const user = await openEdit()
    await user.type(screen.getByLabelText(/Nickname/), 'Annie')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })
    await user.click(within(confirm).getByRole('button', { name: 'Discard changes' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Your profile' })).toBeInTheDocument()
    expect(srv.count('PATCH', '/api/v1/me')).toBe(0)

    await user.click(screen.getByRole('button', { name: 'Edit profile' }))
    expect(screen.getByLabelText(/Nickname/)).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(await screen.findByRole('heading', { level: 1, name: 'Your profile' })).toBeInTheDocument()
  })
})

describe('Profile in Vietnamese', () => {
  afterEach(() => window.localStorage.removeItem('locale'))

  it('localizes the overview and the Edit view', async () => {
    window.localStorage.setItem('locale', 'vi')
    server()
    renderApp('/dashboard/profile')
    expect(await screen.findByRole('heading', { level: 1, name: 'Hồ sơ của bạn' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Tiến độ của bạn' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Tài khoản' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Sửa hồ sơ' }))
    expect(await screen.findByLabelText(/Họ và tên/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Tên gọi/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeInTheDocument()
  })
})
