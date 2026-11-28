import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LEGAL_REVIEWED } from '../features/constants'
import { renderApp } from '../test/renderApp'
import { mockFetch, setViewport, resetViewport } from '../test/helpers'

const settings = { body: { data: { site_name: 'Test Site' } } }

afterEach(() => {
  vi.unstubAllGlobals()
  resetViewport()
  document.head.querySelectorAll('meta[name="robots"]').forEach((m) => m.remove())
})

describe('About', () => {
  it('states what is and is not offered and never reads as a teaching service', async () => {
    mockFetch((url) => (url.pathname === '/api/v1/settings/public' ? settings : undefined))
    renderApp('/about')
    expect(await screen.findByRole('heading', { level: 1, name: 'About Test Site' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'What we do not offer' })).toBeInTheDocument()
    for (const t of ['Courses, classes or lessons.', 'Tutoring or teacher feedback.', 'Booking for the official IELTS exam.']) {
      expect(screen.getByText(t)).toBeInTheDocument()
    }
    expect(screen.getByRole('heading', { name: 'What you can get' })).toBeInTheDocument()
    // Teaching words may only appear inside the "do not offer" card.
    const clone = screen.getByRole('main').cloneNode(true) as HTMLElement
    const noCard = Array.from(clone.querySelectorAll('h3')).find((h) => h.textContent === 'What we do not offer')
    noCard?.closest('.card')?.remove()
    expect(clone.textContent).not.toMatch(/(course|class|lesson|tutor|teacher|coach|guaranteed|learn from experts)/i)
    const main = screen.getByRole('main')
    expect(screen.queryByText(/not affiliated/)).toBeNull() // gated until confirmed
    expect(within(main).getByRole('link', { name: 'Explore packages' })).toHaveAttribute('href', '/packages')
  })
})

describe('Legal drafts', () => {
  it.each([
    ['/terms', 'Terms of Service'],
    ['/privacy', 'Privacy Policy'],
    ['/refund-policy', 'Refund Policy'],
  ])('%s shows the draft notice, is noindex, and has a contents list', async (path, title) => {
    mockFetch((url) => (url.pathname === '/api/v1/settings/public' ? settings : undefined))
    renderApp(path)
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(LEGAL_REVIEWED).toBe(false)
    expect(screen.getByText('Draft for review')).toBeInTheDocument()
    expect(screen.getByText(/neutral draft and is to be reviewed by the business/)).toBeInTheDocument()
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex,follow')
    expect(screen.getByText('On this page')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(7)
    expect(screen.getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/contact')
  })

  it('fills the site name into the draft text and shows the desktop contents rail', async () => {
    setViewport(1280)
    mockFetch((url) => (url.pathname === '/api/v1/settings/public' ? settings : undefined))
    renderApp('/terms')
    await screen.findByRole('heading', { level: 1, name: 'Terms of Service' })
    expect(await screen.findByText(/describe how you may use Test Site/)).toBeInTheDocument()
    const rail = screen.getByRole('navigation', { name: 'On this page' })
    expect(within(rail).getAllByRole('link').length).toBeGreaterThanOrEqual(9)
    expect(document.body.textContent).not.toContain('{site_name}')
  })

  it('states no refund period, percentage or timeline', async () => {
    mockFetch((url) => (url.pathname === '/api/v1/settings/public' ? settings : undefined))
    renderApp('/refund-policy')
    await screen.findByRole('heading', { level: 1, name: 'Refund Policy' })
    const body = screen.getByRole('article').textContent ?? ''
    expect(body).not.toMatch(/\d+\s*(days?|hours?|weeks?|%)/i)
  })
})
