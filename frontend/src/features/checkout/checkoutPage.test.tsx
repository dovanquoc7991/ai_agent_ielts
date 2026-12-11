import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeUser, mockServer, type ServerReply } from '../../test/authHelpers'
import { renderApp } from '../../test/renderApp'

const guest: ServerReply = { status: 401, body: { message: 'Unauthenticated.', code: 'unauthenticated' } }
const signedIn: ServerReply = { body: { data: makeUser() } }

describe('retired package checkout', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    ['guest', guest],
    ['signed-in learner', signedIn],
  ])('shows the retirement notice to a %s without calling commerce APIs', async (_label, session) => {
    const server = mockServer({ 'GET /api/v1/me': session })
    renderApp('/checkout')

    expect(await screen.findByRole('heading', { name: 'Checkout unavailable' })).toBeInTheDocument()
    expect(screen.getByText('Package checkout has been retired. Subscription billing is not available yet.')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Browse plans' }).every((link) => link.getAttribute('href') === '/packages')).toBe(true)
    expect(screen.queryByRole('dialog', { name: 'Sign In' })).toBeNull()
    expect(server.calls.filter((call) => /\/api\/v1\/(cart|checkout|payment-methods)/.test(call.path))).toEqual([])
  })
})
