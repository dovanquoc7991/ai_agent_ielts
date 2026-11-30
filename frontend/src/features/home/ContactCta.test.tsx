import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, type Handler, type MockReply } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { fakeTurnstile } from '../../test/turnstile'

const OK: MockReply = { status: 201, body: { message: 'Thank you. Your message has been received.' } }

function api(post: (body: Record<string, unknown>) => MockReply, settings: Record<string, unknown> = {}): Handler {
  return (url, init) => {
    if (url.pathname === '/api/v1/settings/public') return { body: { data: { site_name: 'Test Site', ...settings } } }
    if (url.pathname === '/api/v1/faqs') return { body: { data: [] } }
    if (url.pathname === '/sanctum/csrf-cookie') return { status: 204 }
    if (url.pathname === '/api/v1/contact' && init?.method === 'POST') {
      return post(JSON.parse(String(init.body)) as Record<string, unknown>)
    }
    return undefined
  }
}

const posts = (fn: ReturnType<typeof mockFetch>) => fn.mock.calls.filter(([, init]) => init?.method === 'POST')

async function panel() {
  const heading = await screen.findByRole('heading', { level: 2, name: 'Get advice today' })
  return heading.closest('section')!
}

async function fill(user: ReturnType<typeof userEvent.setup>, over: Partial<Record<string, string>> = {}) {
  const form = within(await panel()).getByRole('form', { name: 'Send us your question' })
  await user.type(within(form).getByLabelText(/Full name/), over.name ?? 'Ada Lovelace')
  await user.type(within(form).getByLabelText(/Email address/), over.email ?? 'ada@example.test')
  if (over.phone) await user.type(within(form).getByLabelText(/Phone number/), over.phone)
  await user.type(within(form).getByLabelText(/Message/), over.message ?? 'I need help choosing a package.')
  return form
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
  delete window.turnstile
  window.localStorage.clear()
})

describe('ContactCta (overview "Get advice today" panel)', () => {
  it('shows the split title and subtitle on top, the form card, and the form fields', async () => {
    mockFetch(api(() => OK, { phone: '+84 90 123 4567', contact_email: 'help@example.test' }))
    renderApp('/')
    const section = await panel()
    // the normal band tone (no aurora), heading block first and left-aligned via CSS
    expect(section).toHaveClass('section--subtle')
    expect(section).not.toHaveClass('section--aurora')
    const heading = within(section).getByRole('heading', { level: 2 })
    expect(heading).toHaveClass('section__title')
    expect(within(section).getByText('advice')).toHaveClass('section__hl')
    const tagline = within(section).getByText('Tell us about your IELTS goal and we will help you choose how to practise.')
    expect(tagline).toHaveClass('section__tagline', 'contact-cta__tagline')
    expect(heading.closest('.contact-cta__head')).toBe(tagline.closest('.contact-cta__head'))
    // no reassurance checklist
    expect(within(section).queryByRole('list', { name: 'Why get in touch' })).toBeNull()
    expect(section.querySelector('.contact-cta__card')).not.toBeNull()
    expect(within(section).queryByText('Or reach us directly')).toBeNull()
    const form = within(section).getByRole('form', { name: 'Send us your question' })
    expect(within(form).getByLabelText(/Full name/)).toBeRequired()
    expect(within(form).getByLabelText(/Email address/)).toBeRequired()
    expect(within(form).getByLabelText(/Phone number/)).not.toBeRequired()
    expect(within(form).getByLabelText(/Phone number/)).toHaveAttribute('type', 'tel')
    // the label says it is optional; no hint text under the field
    expect(within(form).getByLabelText('Phone number (optional)')).not.toHaveAttribute('aria-describedby')
    expect(within(form).queryByText(/We may call you/)).toBeNull()
    expect(within(form).getByLabelText(/Message/)).toBeRequired()
    const hp = form.querySelector('input[name="website"]') as HTMLInputElement
    expect(hp.tabIndex).toBe(-1)
    expect(hp.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(within(form).getByRole('button', { name: 'Send request' })).toBeInTheDocument()
  })

  it('puts the contact card (email and the three social icons, no phone) after the form card', async () => {
    mockFetch(api(() => OK, { phone: '+84 90 123 4567', contact_email: 'help@example.test' }))
    renderApp('/')
    const section = await panel()
    const card = within(section).getByRole('region', { name: 'Contact us' })
    expect(within(card).getByRole('heading', { level: 3, name: 'Contact us' })).toBeInTheDocument()
    // after the form card in DOM order (to its right from 1024px, below it when stacked)
    const formCard = section.querySelector('.contact-cta__card')!
    expect(formCard.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(formCard.parentElement).toBe(card.parentElement)
    expect(await within(card).findByRole('link', { name: 'help@example.test' })).toHaveAttribute('href', 'mailto:help@example.test')
    // Facebook, TikTok, YouTube: named images like the footer, not links and not focusable
    const socials = within(card).getByRole('list', { name: 'Social media' })
    expect(within(socials).getAllByRole('img').map((i) => i.getAttribute('aria-label'))).toEqual(['Facebook', 'TikTok', 'YouTube'])
    expect(within(socials).queryAllByRole('link')).toHaveLength(0)
    expect(socials.querySelectorAll('[tabindex], a, button')).toHaveLength(0)
    // never the site phone
    expect(section).not.toHaveTextContent('+84 90 123 4567')
    expect(section.querySelector('a[href^="tel:"]')).toBeNull()
  })

  it('hides the email row when no contact email is set but keeps the icons; translated in vi', async () => {
    window.localStorage.setItem('locale', 'vi')
    mockFetch(api(() => OK, { phone: '+84 90 123 4567' }))
    renderApp('/')
    const card = await screen.findByRole('region', { name: 'Liên hệ' })
    expect(within(card).getByRole('list', { name: 'Mạng xã hội' })).toBeInTheDocument()
    expect(within(card).getAllByRole('img')).toHaveLength(3)
    expect(card.querySelector('a[href^="mailto:"]')).toBeNull()
    expect(card).not.toHaveTextContent('+84 90 123 4567')
  })

  it('renders no robot check without a site key', async () => {
    const fn = mockFetch(api(() => OK))
    renderApp('/')
    const section = await panel()
    expect(within(section).queryByRole('group', { name: 'Robot check' })).toBeNull()
    expect(document.querySelector('script[src*="challenges.cloudflare.com"]')).toBeNull()

    // Without a key the form still submits, with no token.
    const user = userEvent.setup()
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByRole('heading', { name: 'Request sent' })).toHaveFocus()
    expect(JSON.parse(String(posts(fn)[0][1]?.body))).not.toHaveProperty('turnstile_token')
  })

  it('validates required fields, an invalid email and an invalid phone without calling the API', async () => {
    const user = userEvent.setup()
    const fn = mockFetch(api(() => OK))
    renderApp('/')
    await panel()
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    const summary = (await screen.findAllByRole('alert')).find((a) => a.textContent?.includes('Please fix the following'))!
    expect(within(summary).getByText('Enter your full name.')).toBeInTheDocument()
    expect(within(summary).getByText('Enter your message.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Full name/)).toHaveFocus()
    expect(screen.getByLabelText(/Phone number/)).not.toHaveAttribute('aria-invalid')

    await user.type(screen.getByLabelText(/Email address/), 'nope')
    await user.type(screen.getByLabelText(/Phone number/), '12ab')
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByText('Enter a valid email address.', { selector: '.field__error span' })).toBeInTheDocument()
    expect(screen.getByText('Use 8 to 20 digits, spaces or + ( ) - .', { selector: '.field__error span' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Phone number/)).toHaveAttribute('aria-invalid', 'true')

    // the allowed characters alone are not enough: at least 8 digits (server rule)
    await user.clear(screen.getByLabelText(/Phone number/))
    await user.type(screen.getByLabelText(/Phone number/), '........')
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(screen.getByText('Use 8 to 20 digits, spaces or + ( ) - .', { selector: '.field__error span' })).toBeInTheDocument()
    expect(posts(fn)).toHaveLength(0)
  })

  it('posts the fixed subject, the normalised phone and the Turnstile token, resets the widget, then shows success', async () => {
    const ts = fakeTurnstile()
    const user = userEvent.setup()
    let sent: Record<string, unknown> | undefined
    mockFetch(
      api((body) => {
        sent = body
        return OK
      }),
    )
    renderApp('/')
    const form = await fill(user, { phone: '  +84 (90)   123-4567 ' })
    expect(within(form).getByRole('group', { name: 'Robot check' })).toBeInTheDocument()
    await waitFor(() => expect(ts.api.render).toHaveBeenCalled())
    expect(ts.widgets[0]).toMatchObject({ sitekey: 'test-site-key', language: 'en' })

    // Submitting before the check is done shows the error next to the widget and does not post.
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await within(form).findByText('Please complete the robot check.', { selector: '.field__error span' })).toBeInTheDocument()
    expect(sent).toBeUndefined()

    ts.solve('tok-abc')
    expect(within(form).queryByText('Please complete the robot check.', { selector: '.field__error span' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByRole('heading', { name: 'Request sent' })).toHaveFocus()
    expect(sent).toEqual({
      name: 'Ada Lovelace',
      email: 'ada@example.test',
      subject: 'Advice request (home page)',
      message: 'I need help choosing a package.',
      phone: '+84 (90) 123-4567',
      turnstile_token: 'tok-abc',
    })
    expect(ts.api.reset).toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Send another request' }))
    expect(await screen.findByLabelText(/Full name/)).toHaveValue('')
    ts.restore()
  })

  it('sends the Vietnamese subject when the locale is vi', async () => {
    window.localStorage.setItem('locale', 'vi')
    const user = userEvent.setup()
    let sent: Record<string, unknown> | undefined
    mockFetch(
      api((body) => {
        sent = body
        return OK
      }),
    )
    renderApp('/')
    const heading = await screen.findByRole('heading', { level: 2, name: 'Liên hệ tư vấn ngay hôm nay' })
    const form = within(heading.closest('section')!).getByRole('form')
    await user.type(within(form).getByLabelText(/Họ và tên/), 'Nguyễn An')
    await user.type(within(form).getByLabelText(/Địa chỉ email/), 'an@example.test')
    await user.type(within(form).getByLabelText(/Nội dung/), 'Tôi cần tư vấn gói luyện thi.')
    await user.click(within(form).getByRole('button', { name: 'Gửi yêu cầu' }))
    await screen.findByRole('heading', { name: 'Đã gửi yêu cầu' })
    expect(sent?.subject).toBe('Tư vấn từ trang chủ')
    expect(sent).not.toHaveProperty('phone')
  })

  it('maps 422 errors for phone onto the field and for turnstile_token next to the widget (localized), keeping values', async () => {
    const ts = fakeTurnstile()
    const user = userEvent.setup()
    mockFetch(
      api(() => ({
        status: 422,
        body: {
          message: 'Invalid',
          code: 'validation_failed',
          errors: { phone: ['The phone field format is invalid.'], turnstile_token: ['The robot check failed. Please try again.'] },
        },
      })),
    )
    renderApp('/')
    const form = await fill(user, { phone: '0901234567' })
    await waitFor(() => expect(ts.api.render).toHaveBeenCalled())
    ts.solve()
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    // the server's English phone text is replaced by our own message
    expect(await within(form).findByText('Use 8 to 20 digits, spaces or + ( ) - .', { selector: '.field__error span' })).toBeInTheDocument()
    expect(within(form).queryByText('The phone field format is invalid.', { selector: '.field__error span' })).toBeNull()
    const robot = within(form).getByRole('group', { name: 'Robot check' })
    expect(robot).toHaveAccessibleDescription('The robot check failed. Please try again.')
    // announced once, by the error summary, not again by the inline message
    expect(within(robot).queryByRole('alert')).toBeNull()
    const summary = (await screen.findAllByRole('alert')).find((a) => a.textContent?.includes('Please fix the following'))!
    expect(within(summary).getByRole('link', { name: 'The robot check failed. Please try again.' })).toHaveAttribute('href', '#advice-robot')
    await waitFor(() => expect(screen.getByLabelText(/Phone number/)).toHaveFocus())
    expect(screen.getByLabelText(/Full name/)).toHaveValue('Ada Lovelace')
    // The used token is discarded: the widget is reset for the next attempt.
    expect(ts.api.reset).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('heading', { name: 'Request sent' })).toBeNull()
    ts.restore()
  })

  it('a 422 for turnstile_token alone focuses the widget area', async () => {
    const ts = fakeTurnstile()
    const user = userEvent.setup()
    mockFetch(
      api(() => ({
        status: 422,
        body: { message: 'Invalid', code: 'validation_failed', errors: { turnstile_token: ['Please complete the robot check.'] } },
      })),
    )
    renderApp('/')
    await fill(user)
    await waitFor(() => expect(ts.api.render).toHaveBeenCalled())
    ts.solve()
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    const robot = screen.getByRole('group', { name: 'Robot check' })
    expect(robot).toHaveAttribute('id', 'advice-robot')
    await waitFor(() => expect(robot).toHaveFocus())
    expect(robot).toHaveAccessibleDescription('Please complete the robot check.')
    expect(screen.getByText('Please complete the robot check.', { selector: '.field__error span' })).toBeInTheDocument()
    ts.restore()
  })

  it('shows localized 422 messages for phone and turnstile_token in vi', async () => {
    window.localStorage.setItem('locale', 'vi')
    const ts = fakeTurnstile()
    const user = userEvent.setup()
    mockFetch(
      api(() => ({
        status: 422,
        body: {
          message: 'Invalid',
          code: 'validation_failed',
          errors: { phone: ['The phone field format is invalid.'], turnstile_token: ['The robot check failed. Please try again.'] },
        },
      })),
    )
    renderApp('/')
    const heading = await screen.findByRole('heading', { level: 2, name: 'Liên hệ tư vấn ngay hôm nay' })
    const form = within(heading.closest('section')!).getByRole('form')
    await user.type(within(form).getByLabelText(/Họ và tên/), 'Nguyễn An')
    await user.type(within(form).getByLabelText(/Địa chỉ email/), 'an@example.test')
    await user.type(within(form).getByLabelText(/Số điện thoại/), '0901234567')
    await user.type(within(form).getByLabelText(/Nội dung/), 'Tôi cần tư vấn gói luyện thi.')
    await waitFor(() => expect(ts.api.render).toHaveBeenCalled())
    ts.solve()
    await user.click(within(form).getByRole('button', { name: 'Gửi yêu cầu' }))
    expect(
      await within(form).findByText('Dùng 8 đến 20 ký tự gồm chữ số, dấu cách hoặc + ( ) - .', { selector: '.field__error span' }),
    ).toBeInTheDocument()
    const robot = within(form).getByRole('group', { name: 'Xác minh bạn không phải robot' })
    expect(robot).toHaveAccessibleDescription('Xác minh không thành công. Vui lòng thử lại.')
    expect(within(form).queryByText(/The robot check failed/)).toBeNull()
    expect(within(form).queryByText(/format is invalid/)).toBeNull()
    ts.restore()
  })

  it('a widget error is announced inline (neutral message) and describes the robot group', async () => {
    const ts = fakeTurnstile()
    mockFetch(api(() => OK))
    renderApp('/')
    const form = within(await panel()).getByRole('form', { name: 'Send us your question' })
    await waitFor(() => expect(ts.api.render).toHaveBeenCalled())
    ts.fail()
    const robot = within(form).getByRole('group', { name: 'Robot check' })
    expect(within(robot).getByRole('alert')).toHaveTextContent("The robot check didn't complete. Please try again.")
    expect(robot).toHaveAccessibleDescription("The robot check didn't complete. Please try again.")
    // a fresh token clears it
    ts.solve()
    expect(within(robot).queryByRole('alert')).toBeNull()
    expect(robot).not.toHaveAttribute('aria-describedby')
    ts.restore()
  })

  it('429 shows the localized retry message, keeps the values and resets the widget', async () => {
    const ts = fakeTurnstile()
    const user = userEvent.setup()
    mockFetch(
      api(() => ({ status: 429, headers: { 'Retry-After': '180' }, body: { message: 'Too Many Attempts.', code: 'rate_limited' } })),
    )
    renderApp('/')
    await fill(user)
    await waitFor(() => expect(ts.api.render).toHaveBeenCalled())
    ts.solve()
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByText('Too many messages. Please try again in about 3 minutes.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Full name/)).toHaveValue('Ada Lovelace')
    expect(ts.api.reset).toHaveBeenCalledTimes(1)
    ts.restore()
  })

  it('a server failure shows the generic error with values kept and resets the widget', async () => {
    const ts = fakeTurnstile()
    const user = userEvent.setup()
    mockFetch(api(() => ({ status: 503, body: { message: 'Down', code: 'server_error' } })))
    renderApp('/')
    await fill(user)
    await waitFor(() => expect(ts.api.render).toHaveBeenCalled())
    ts.solve()
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByText('Could not send your request. Check your connection and try again.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Message/)).toHaveValue('I need help choosing a package.')
    expect(ts.api.reset).toHaveBeenCalledTimes(1)
    ts.restore()
  })
})
