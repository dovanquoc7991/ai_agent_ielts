import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi, renderApp } from '../test/renderApp'

afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

const settings = (phone: unknown) => ({
  '/api/v1/settings/public': { body: { data: { site_name: 'Test Site', phone } } },
})

describe('ZaloButton', () => {
  it('links to zalo.me with the digits of the site phone, in a new tab', async () => {
    mockApi(settings('0912 345 678'))
    renderApp('/about')
    const link = await screen.findByRole('link', { name: 'Chat on Zalo (opens in new tab)' })
    expect(link).toHaveAttribute('href', 'https://zalo.me/0912345678')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link).toHaveClass('zalo')
    // the name and the new-tab hint come from visually hidden text (as on the InfoBar), not aria-label
    expect(link).not.toHaveAttribute('aria-label')
    expect(within(link).getByText('Chat on Zalo (opens in new tab)')).toHaveClass('visually-hidden')
    const icon = link.querySelector('.zalo__icon')
    expect(icon).toHaveAttribute('src', '/brand/zalo-chat-icon.png')
    expect(icon).toHaveAttribute('alt', '')
  })

  it('drops the plus sign and separators of an international number', async () => {
    mockApi(settings('+84 (912) 345-678'))
    renderApp('/')
    const link = await screen.findByRole('link', { name: 'Chat on Zalo (opens in new tab)' })
    expect(link).toHaveAttribute('href', 'https://zalo.me/84912345678')
  })

  it('uses the Vietnamese label and new-tab hint', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockApi(settings('0912345678'))
    renderApp('/about')
    const link = await screen.findByRole('link', { name: 'Nhắn tin qua Zalo (mở trong thẻ mới)' })
    expect(link).toHaveAttribute('href', 'https://zalo.me/0912345678')
    expect(within(link).getByText('Nhắn tin qua Zalo (mở trong thẻ mới)')).toHaveClass('visually-hidden')
  })

  it.each([null, '', '  ', 'n/a'])('is hidden when the phone is %j', async (phone) => {
    mockApi(settings(phone))
    renderApp('/about')
    await waitFor(() => expect(screen.getByText(/Test Site\. All rights/)).toBeInTheDocument())
    expect(screen.queryByRole('link', { name: /Chat on Zalo/ })).toBeNull()
    expect(document.querySelector('.zalo')).toBeNull()
  })
})
