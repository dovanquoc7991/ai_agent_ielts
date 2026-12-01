import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../../test/authHelpers'
import { polyfillDialog } from '../../../test/helpers'
import { renderApp } from '../../../test/renderApp'
import { resetThrottlesForTests } from '../../auth/throttle'

/** Profile "Learning profile" card: view and edit the onboarding answers through PATCH /api/v1/me. */

const profileUser = (over: Record<string, unknown> = {}) =>
  makeUser({
    date_of_birth: '2000-05-17',
    gender: 'female',
    avatar_emoji: null,
    avatar_id: 'portrait-03',
    learning_goals: { target_band: 7, exam_date: null, study_purpose: 'study_abroad', current_level: 'band_5_6' },
    ...over,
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

function server(user = profileUser(), patch?: ServerReply) {
  const update =
    patch ??
    ((_u: URL, init: RequestInit | undefined) => {
      const body =
        init?.body instanceof FormData
          ? Object.fromEntries(init.body.entries())
          : (JSON.parse(String(init?.body)) as Record<string, unknown>)
      const goals = { ...(user.learning_goals as Record<string, unknown>) }
      for (const k of ['target_band', 'exam_date', 'study_purpose', 'current_level']) if (k in body) goals[k] = body[k]
      const next = { ...user, ...body, learning_goals: goals } as Record<string, unknown>
      if (body.avatar_image) {
        next.avatar_id = null
        next.avatar_emoji = null
        next.avatar_image_url = 'http://localhost/api/v1/me/avatar'
        delete next.avatar_image
      }
      return { body: { data: next } }
    })
  return mockServer({
    'GET /api/v1/me': { body: { data: user } },
    'GET /api/v1/me/sessions': { body: { data: [] } },
    'PATCH /api/v1/me': update,
    'POST /api/v1/me': update,
  })
}

async function openCard() {
  renderApp('/dashboard/profile')
  const card = await screen.findByRole('region', { name: 'Learning profile' })
  await within(card).findByLabelText(/Date of birth/)
  return card
}

describe('LearningProfileCard', () => {
  it('shows the saved answers; the name is not repeated here (it is in Personal information)', async () => {
    server()
    const card = await openCard()
    expect(within(card).queryByLabelText(/What should we call you/)).toBeNull()
    expect(within(card).getByLabelText(/Date of birth/)).toHaveValue('2000-05-17')
    expect(within(card).getByRole('radio', { name: 'Female' })).toBeChecked()
    expect(within(card).getByRole('radio', { name: 'Portrait 3' })).toBeChecked()
    expect(within(card).getByRole('radio', { name: 'Study abroad' })).toBeChecked()
    expect(within(card).getByRole('radio', { name: 'About 5.5-6.5' })).toBeChecked()
    expect(within(card).getByRole('radio', { name: '7.0' })).toBeChecked()
    // A completed profile without a date reads as "Not booked yet".
    expect(within(card).getByRole('checkbox', { name: 'Not booked yet' })).toBeChecked()
    expect(within(card).getByLabelText(/Planned exam date/)).toBeDisabled()
    expect(within(card).getByRole('button', { name: 'Save changes' })).toBeDisabled()
  })

  it('saves only the changed fields with PATCH /me (band as a number), then shows a toast and resets', async () => {
    const srv = server()
    const card = await openCard()
    const user = userEvent.setup()
    const save = within(card).getByRole('button', { name: 'Save changes' })
    await user.click(within(card).getByRole('radio', { name: '8.5' }))
    await user.click(within(card).getByRole('radio', { name: 'Portrait 4' }))
    expect(save).toBeEnabled()
    await user.click(save)
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument()
    const call = srv.calls.find((c) => c.method === 'PATCH' && c.path === '/api/v1/me')
    expect(call?.body).toEqual({ target_band: 8.5, avatar_id: 'portrait-04' })
    await waitFor(() => expect(save).toBeDisabled())
    expect(within(card).getByRole('radio', { name: '8.5' })).toBeChecked()
  })

  it('uploads a custom avatar through the authenticated multipart profile update', async () => {
    const srv = server()
    const card = await openCard()
    const user = userEvent.setup()
    const photo = new File(['image bytes'], 'portrait.png', { type: 'image/png' })
    await user.upload(within(card).getByLabelText('Upload a photo'), photo)
    await user.click(within(card).getByRole('button', { name: 'Save changes' }))
    await screen.findByText('Changes saved.')

    const call = srv.calls.find((c) => c.method === 'POST' && c.path === '/api/v1/me')
    expect(call?.body).toMatchObject({ _method: 'PATCH', avatar_image: photo })
  })

  it('unticking "Not booked yet" and choosing a date sends exam_date; ticking it again sends null', async () => {
    const srv = server()
    const card = await openCard()
    const user = userEvent.setup()
    await user.click(within(card).getByRole('checkbox', { name: 'Not booked yet' }))
    const exam = within(card).getByLabelText(/Planned exam date/)
    expect(exam).toBeEnabled()
    const d = new Date()
    d.setDate(d.getDate() + 40)
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    fireEvent.change(exam, { target: { value: iso } })
    await user.click(within(card).getByRole('button', { name: 'Save changes' }))
    await screen.findByText('Changes saved.')
    expect(srv.calls.filter((c) => c.method === 'PATCH').at(-1)?.body).toEqual({ exam_date: iso })
  })

  it('Cancel discards the edits', async () => {
    const srv = server()
    const card = await openCard()
    const user = userEvent.setup()
    await user.click(within(card).getByRole('radio', { name: 'Male' }))
    await user.click(within(card).getByRole('button', { name: 'Cancel' }))
    expect(within(card).getByRole('radio', { name: 'Female' })).toBeChecked()
    expect(within(card).getByRole('button', { name: 'Save changes' })).toBeDisabled()
    expect(srv.count('PATCH', '/api/v1/me')).toBe(0)
  })

  it('maps a 422 to the field and focuses it', async () => {
    server(profileUser(), {
      status: 422,
      body: { message: 'x', code: 'validation_failed', errors: { date_of_birth: ['The date of birth is not valid.'] } },
    })
    const card = await openCard()
    const user = userEvent.setup()
    const dob = within(card).getByLabelText(/Date of birth/)
    fireEvent.change(dob, { target: { value: '1999-03-03' } })
    await user.click(within(card).getByRole('button', { name: 'Save changes' }))
    expect(await within(card).findByText('The date of birth is not valid.')).toBeInTheDocument()
    expect(dob).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(dob).toHaveFocus())
  })

  it('validates the date of birth bounds before sending', async () => {
    const srv = server()
    const card = await openCard()
    const user = userEvent.setup()
    const dob = within(card).getByLabelText(/Date of birth/)
    fireEvent.change(dob, { target: { value: `${new Date().getFullYear() - 5}-01-01` } })
    await user.click(within(card).getByRole('button', { name: 'Save changes' }))
    expect(await within(card).findByText('Enter a date of birth for an age between 10 and 100.')).toBeInTheDocument()
    expect(srv.count('PATCH', '/api/v1/me')).toBe(0)
  })
})
