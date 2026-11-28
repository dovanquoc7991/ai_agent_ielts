import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi, renderApp } from '../test/renderApp'

afterEach(() => {
  vi.unstubAllGlobals()
})

const full = {
  data: {
    site_name: 'Test Site',
    site_tagline: 'A tagline',
    contact_email: 'hello@example.test',
    phone: '+1 555 0100',
    address: '1 Test Street',
    social_facebook: 'https://facebook.test/x',
    social_instagram: 'javascript:alert(1)',
    social_youtube: '',
    social_x: null,
  },
}

describe('Footer', () => {
  it('renders configured contact info and only valid social links', async () => {
    mockApi({ '/api/v1/settings/public': { body: full } })
    renderApp('/about')
    const footer = await screen.findByRole('contentinfo')
    await within(footer).findByText('hello@example.test')
    expect(within(footer).getByText('+1 555 0100')).toBeInTheDocument()
    expect(within(footer).getByText('1 Test Street')).toBeInTheDocument()
    expect(within(footer).getByRole('link', { name: 'Facebook (opens in new tab)' })).toHaveAttribute(
      'href',
      'https://facebook.test/x',
    )
    expect(within(footer).queryByRole('link', { name: /Instagram/ })).toBeNull()
    expect(within(footer).queryByRole('link', { name: /YouTube/ })).toBeNull()
    expect(within(footer).getByText(/All rights reserved/)).toHaveTextContent('Test Site')
    for (const name of ['Terms', 'Privacy', 'Refund policy']) {
      expect(within(footer).getByRole('link', { name })).toBeInTheDocument()
    }
  })

  it('hides empty contact fields, socials and tagline', async () => {
    mockApi({
      '/api/v1/settings/public': {
        body: { data: { site_name: 'Bare', site_tagline: '', contact_email: '', phone: null, address: '  ', social_facebook: '' } },
      },
    })
    renderApp('/about')
    const footer = await screen.findByRole('contentinfo')
    await waitFor(() => expect(within(footer).getByText(/Bare\. All rights/)).toBeInTheDocument())
    expect(within(footer).queryByRole('list', { name: 'Contact details' })).toBeNull()
    expect(within(footer).queryByRole('list', { name: 'Social media' })).toBeNull()
    expect(within(footer).queryByRole('link', { name: /mailto|@/ })).toBeNull()
  })

  it('falls back to the neutral name when settings fail to load', async () => {
    mockApi({ '/api/v1/settings/public': { status: 500, body: { message: 'x', code: 'server_error' } } })
    renderApp('/about')
    const footer = await screen.findByRole('contentinfo')
    expect(within(footer).getByText(/IELTS Practice\. All rights reserved/)).toBeInTheDocument()
    expect(within(footer).queryByRole('alert')).toBeNull()
  })
})

describe('Header mobile menu', () => {
  const setup = async () => {
    mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } })
    renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    return screen.getByRole('button', { name: 'Open menu' })
  }

  it('opens, focuses first link, exposes aria state', async () => {
    const burger = await setup()
    expect(burger).toHaveAttribute('aria-expanded', 'false')
    expect(burger).toHaveAttribute('aria-controls', 'mobile-menu')
    await userEvent.click(burger)
    const menu = screen.getByRole('dialog', { name: 'Menu' })
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true')
    expect(within(menu).getByRole('link', { name: 'Home' })).toHaveFocus()
    expect(screen.getByRole('main')).toHaveAttribute('inert')
    expect(within(menu).getByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(within(menu).getByRole('link', { name: 'Register' })).toBeInTheDocument()
  })

  it('closes on Escape and returns focus to the hamburger', async () => {
    const burger = await setup()
    await userEvent.click(burger)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveFocus()
    expect(screen.getByRole('main')).not.toHaveAttribute('inert')
  })

  it('traps Tab focus within hamburger and menu', async () => {
    const burger = await setup()
    await userEvent.click(burger)
    const menu = screen.getByRole('dialog')
    const links = within(menu).getAllByRole('link')
    links[links.length - 1].focus()
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveFocus()
    await userEvent.tab({ shift: true })
    expect(links[links.length - 1]).toHaveFocus()
  })

  it('closes when a link is followed (route change)', async () => {
    const burger = await setup()
    await userEvent.click(burger)
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Contact' }))
    await screen.findByRole('heading', { level: 1, name: 'Contact us' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('Brand logo (F1)', () => {
  const brandImg = () => document.querySelector('header img.brand__logo')

  it('renders the absolute logo_url as the header image', async () => {
    mockApi({
      '/api/v1/settings/public': {
        body: { data: { site_name: 'Logo Site', logo_path: 'logos/abc.png', logo_url: 'https://cdn.example.com/storage/logos/abc.png' } },
      },
    })
    renderApp('/about')
    await waitFor(() => expect(brandImg()).not.toBeNull())
    expect(brandImg()).toHaveAttribute('src', 'https://cdn.example.com/storage/logos/abc.png')
  })

  it('a relative logo_path alone renders no <img> (falls back to the glyph)', async () => {
    mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Path Only', logo_path: 'logos/abc.png' } } } })
    renderApp('/about')
    await screen.findByText('Path Only', { selector: 'header .brand__name' })
    expect(brandImg()).toBeNull()
  })
})

describe('Header mobile menu: current-page link (F18)', () => {
  it('closes when the link of the current page is clicked (no route change)', async () => {
    mockApi({ '/api/v1/settings/public': { body: { data: { site_name: 'Test Site' } } } })
    const { router } = renderApp('/about')
    await screen.findByRole('heading', { level: 1, name: /^About/ })
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('link', { name: 'About' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull())
    expect(router.state.location.pathname).toBe('/about')
    expect(screen.getByRole('main')).not.toHaveAttribute('inert')
  })
})
