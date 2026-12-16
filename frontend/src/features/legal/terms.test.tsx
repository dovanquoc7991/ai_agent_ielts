import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockServer } from '../../test/authHelpers'
import { renderApp } from '../../test/renderApp'

describe('policy pages', () => {
  it.each([
    ['/privacy-policy', 'Privacy policy'],
    ['/terms', 'Terms of use'],
  ])('shows %s and links it from the footer', async (path, title) => {
    mockServer({ 'GET /api/v1/auth/session': { body: { data: null } } })
    renderApp(path)
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: title }).some((a) => a.getAttribute('href') === path)).toBe(true)
  })
})
