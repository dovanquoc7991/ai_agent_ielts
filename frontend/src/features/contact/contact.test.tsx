import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/renderApp'
import { mockFetch, type Handler, type MockReply } from '../../test/helpers'
import { classifyContactError, rateLimitMessage } from './api'
import { PHONE_PATTERN, contactSchema } from './schema'
import { ApiError } from '../../api'
import { fakeTurnstile } from '../../test/turnstile'

function api(post: (body: Record<string, unknown>) => MockReply, settings: Record<string, unknown> = {}): Handler {
  return (url, init) => {
    if (url.pathname === '/api/v1/settings/public') return { body: { data: { site_name: 'Test Site', ...settings } } }
    if (url.pathname === '/sanctum/csrf-cookie') return { status: 204 }
    if (url.pathname === '/api/v1/contact' && init?.method === 'POST') {
      return post(JSON.parse(String(init.body)) as Record<string, unknown>)
    }
    return undefined
  }
}

const OK: MockReply = { status: 201, body: { message: 'Thank you. Your message has been received.' } }

async function fill(user: ReturnType<typeof userEvent.setup>, over: Partial<Record<string, string>> = {}) {
  await screen.findByRole('button', { name: 'Send message' })
  await user.type(screen.getByLabelText(/Full name/), over.name ?? 'Ada Lovelace')
  await user.type(screen.getByLabelText(/Email address/), over.email ?? 'ada@example.test')
  if (over.subject) await user.type(screen.getByLabelText('Subject'), over.subject)
  await user.type(screen.getByLabelText(/Message/), over.message ?? 'Hello, I have a question.')
}

beforeEach(() => sessionStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
  delete window.turnstile
})

describe('contact schema (mirrors server rules)', () => {
  const valid = { name: 'Ab', email: 'a@b.co', subject: '', message: '1234567890', website: '' }
  it('accepts the boundaries', () => {
    expect(contactSchema.safeParse(valid).success).toBe(true)
    expect(contactSchema.safeParse({ ...valid, name: 'x'.repeat(120), subject: 'x'.repeat(200), message: 'x'.repeat(5000) }).success).toBe(true)
  })
  it('rejects out-of-range values', () => {
    const bad = (over: object) => contactSchema.safeParse({ ...valid, ...over }).success
    expect(bad({ name: 'A' })).toBe(false)
    expect(bad({ name: 'x'.repeat(121) })).toBe(false)
    expect(bad({ email: 'nope' })).toBe(false)
    expect(bad({ email: `${'x'.repeat(250)}@b.co` })).toBe(false)
    expect(bad({ subject: 'x'.repeat(201) })).toBe(false)
    expect(bad({ message: '123456789' })).toBe(false)
    expect(bad({ message: 'x'.repeat(5001) })).toBe(false)
    expect(bad({ name: '   ' })).toBe(false)
  })
})

describe('advice phone rule (mirrors the server regex)', () => {
  it('accepts 8 to 20 allowed characters with at least 8 digits', () => {
    for (const ok of ['0901234567', '+84 (90) 123-4567', '1234.5678', '12345678']) expect(PHONE_PATTERN.test(ok)).toBe(true)
  })
  it('rejects separators only, fewer than 8 digits, over 20 characters and letters', () => {
    for (const bad of ['........', '+() -.+()', '1234567', '(123) 4-5.6', '1'.repeat(21), '0901 234 abc']) {
      expect(PHONE_PATTERN.test(bad)).toBe(false)
    }
  })
})

describe('error classification', () => {
  it('maps 422 fields, 429 with Retry-After, and generic or offline errors', () => {
    const v = new ApiError({ message: 'x', code: 'validation_failed', status: 422, errors: { email: ['Taken.'], other: ['y'] } })
    expect(classifyContactError(v)).toEqual({ kind: 'validation', fields: { email: 'Taken.' } })
    expect(classifyContactError(new ApiError({ message: 'x', code: 'rate_limited', status: 429, retryAfter: 150 }))).toEqual({
      kind: 'rate_limited',
      message: 'Too many messages. Please try again in 3 minutes.',
      retryAfter: 150,
    })
    const robot = new ApiError({ message: 'x', code: 'validation_failed', status: 422, errors: { turnstile_token: ['Failed.'], phone: ['Bad.'] } })
    expect(classifyContactError(robot)).toEqual({ kind: 'validation', fields: { turnstile_token: 'Failed.', phone: 'Bad.' } })
    expect(rateLimitMessage(30)).toBe('Too many messages. Please try again in 1 minute.')
    expect(rateLimitMessage(7200)).toBe('Too many messages. Please try again in a few minutes.')
    expect(rateLimitMessage()).toBe('Too many messages. Please try again in a few minutes.')
    expect(classifyContactError(new Error('x'), false)).toEqual({ kind: 'error', message: 'You appear to be offline.' })
    expect(classifyContactError(new Error('x'))).toMatchObject({ message: expect.stringContaining('Could not send your message') })
  })
})

describe('ContactPage', () => {
  it('validates on submit, shows a summary, focuses the first invalid field and does not call the API', async () => {
    const user = userEvent.setup()
    const fn = mockFetch(api(() => OK))
    renderApp('/contact')
    await user.click(await screen.findByRole('button', { name: 'Send message' }))
    const summary = (await screen.findAllByRole('alert')).find((a) => a.classList.contains('form-summary'))!
    expect(within(summary).getByText('Please fix the following')).toBeInTheDocument()
    expect(within(summary).getByText('Enter your full name.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Full name/)).toHaveFocus()
    expect(screen.getByLabelText(/Full name/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Enter your email address.', { selector: '.field__error span' })).toBeInTheDocument()
    expect(fn.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
  })

  it('shows field messages for short message and invalid email', async () => {
    const user = userEvent.setup()
    mockFetch(api(() => OK))
    renderApp('/contact')
    await fill(user, { email: 'not-an-email', message: 'short' })
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByText('Enter a valid email address.', { selector: '.field__error span' })).toBeInTheDocument()
    expect(screen.getByText('Use at least 10 characters.', { selector: '.field__error span' })).toBeInTheDocument()
  })

  it('posts trimmed values to /api/v1/contact, omits empty subject and honeypot, then shows success and a toast', async () => {
    const user = userEvent.setup()
    let sent: Record<string, unknown> | undefined
    mockFetch(
      api((body) => {
        sent = body
        return OK
      }),
    )
    renderApp('/contact')
    await fill(user, { name: '  Ada Lovelace  ' })
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByRole('heading', { name: 'Message sent' })).toHaveFocus()
    expect(sent).toEqual({ name: 'Ada Lovelace', email: 'ada@example.test', message: 'Hello, I have a question.' })
    expect(screen.getAllByText("Message sent. We'll reply as soon as we can.").length).toBeGreaterThan(0)
    expect(sessionStorage.getItem('contact-draft')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Send another message' }))
    expect(await screen.findByLabelText(/Full name/)).toHaveValue('')
  })

  it('has a hidden honeypot named website that is aria-hidden, out of the tab order, and posted only if filled', async () => {
    const user = userEvent.setup()
    let sent: Record<string, unknown> | undefined
    mockFetch(
      api((body) => {
        sent = body
        return OK
      }),
    )
    const { container } = renderApp('/contact')
    await screen.findByRole('button', { name: 'Send message' })
    const hp = container.querySelector('input[name="website"]') as HTMLInputElement
    expect(hp).toBeTruthy()
    expect(hp.tabIndex).toBe(-1)
    expect(hp.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(screen.queryByRole('textbox', { name: /Leave this field empty/ })).toBeNull()
    await user.type(hp, 'spam')
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    await screen.findByRole('heading', { name: 'Message sent' })
    expect(sent?.website).toBe('spam')
  })

  it('maps 422 server errors onto fields and focuses the first one (no toast)', async () => {
    const user = userEvent.setup()
    mockFetch(
      api(() => ({
        status: 422,
        body: {
          message: 'Invalid',
          code: 'validation_failed',
          errors: { email: ['The email field must be a valid email address.'], message: ['The message is too short.'] },
        },
      })),
    )
    renderApp('/contact')
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect((await screen.findAllByText('The email field must be a valid email address.')).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('The message is too short.', { selector: '.field__error span' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText(/Email address/)).toHaveFocus())
    expect(screen.getByLabelText(/Full name/)).toHaveValue('Ada Lovelace') // values kept
    expect(screen.queryByRole('heading', { name: 'Message sent' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled()
  })

  it('429 shows the retry-after message inline and as a toast, and keeps the draft', async () => {
    const user = userEvent.setup()
    mockFetch(
      api(() => ({
        status: 429,
        headers: { 'Retry-After': '180' },
        body: { message: 'Too Many Attempts.', code: 'rate_limited' },
      })),
    )
    renderApp('/contact')
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    const matches = await screen.findAllByText('Too many messages. Please try again in 3 minutes.')
    expect(matches.length).toBeGreaterThanOrEqual(2) // inline alert and toast
    expect(screen.getByLabelText(/Full name/)).toHaveValue('Ada Lovelace')
  })

  it('a network failure shows the generic error inline and as a toast, with values kept', async () => {
    const user = userEvent.setup()
    mockFetch(api(() => ({ status: 503, body: { message: 'Down', code: 'server_error' } })))
    renderApp('/contact')
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    const msg = 'Could not send your message. Check your connection and try again.'
    expect((await screen.findAllByText(msg)).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByLabelText(/Message/)).toHaveValue('Hello, I have a question.')
  })

  it('shows the contact card with the configured email and the three social icons (not links)', async () => {
    mockFetch(api(() => OK, { contact_email: 'help@example.test', phone: '', address: 'Somewhere 1', support_hours: '9-5', social_facebook: 'https://fb.test/x' }))
    renderApp('/contact')
    const info = await screen.findByRole('region', { name: 'Other ways to reach us' })
    expect(within(info).getByRole('heading', { level: 2, name: 'Other ways to reach us' })).toBeInTheDocument()
    // the page title is the only "Contact us" heading
    expect(screen.getAllByRole('heading', { name: 'Contact us' })).toHaveLength(1)
    expect(await within(info).findByRole('link', { name: 'help@example.test' })).toHaveAttribute('href', 'mailto:help@example.test')
    const socials = within(info).getByRole('list', { name: 'Social media' })
    expect(within(socials).getAllByRole('img').map((i) => i.getAttribute('aria-label'))).toEqual(['Facebook', 'TikTok', 'YouTube'])
    // only the email link: no settings-driven social links, address, hours or phone
    expect(within(info).getAllByRole('link')).toHaveLength(1)
    expect(socials.querySelectorAll('[tabindex], a, button')).toHaveLength(0)
    expect(info).not.toHaveTextContent('Somewhere 1')
    expect(info).not.toHaveTextContent('9-5')
    expect(screen.queryByText('Follow us')).toBeNull()
  })

  it('never shows the site phone on the page, even when it is configured', async () => {
    mockFetch(api(() => OK, { contact_email: 'help@example.test', phone: '+84 90 123 4567' }))
    renderApp('/contact')
    const info = await screen.findByRole('region', { name: 'Other ways to reach us' })
    expect(await within(info).findByRole('link', { name: 'help@example.test' })).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('+84 90 123 4567')
    expect(document.querySelector('a[href^="tel:"]')).toBeNull()
  })

  it('keeps the card with the icons but no email row when settings fail', async () => {
    mockFetch((url, init) =>
      url.pathname === '/api/v1/settings/public' ? { status: 500, body: { message: 'x', code: 'server_error' } } : api(() => OK)(url, init),
    )
    renderApp('/contact')
    await screen.findByRole('button', { name: 'Send message' })
    const info = screen.getByRole('region', { name: 'Other ways to reach us' })
    expect(within(info).getAllByRole('img')).toHaveLength(3)
    expect(info.querySelector('a[href^="mailto:"]')).toBeNull()
  })

  it('renders no robot check without a site key', async () => {
    mockFetch(api(() => OK))
    renderApp('/contact')
    await screen.findByRole('button', { name: 'Send message' })
    expect(screen.queryByRole('group', { name: 'Robot check' })).toBeNull()
  })

  it('with a site key: requires the robot check, sends turnstile_token and resets the widget after each attempt', async () => {
    const ts = fakeTurnstile()
    const user = userEvent.setup()
    const bodies: Array<Record<string, unknown>> = []
    let reply: MockReply = {
      status: 422,
      body: { message: 'Invalid', code: 'validation_failed', errors: { turnstile_token: ['The robot check failed. Please try again.'] } },
    }
    mockFetch(
      api((body) => {
        bodies.push(body)
        return reply
      }),
    )
    renderApp('/contact')
    await fill(user)
    await waitFor(() => expect(ts.api.render).toHaveBeenCalled())
    const robot = screen.getByRole('group', { name: 'Robot check' })

    await user.click(screen.getByRole('button', { name: 'Send message' }))
    // the group is the focus target, named and described by the inline error; the summary announces it
    await waitFor(() => expect(robot).toHaveFocus())
    expect(robot).toHaveAttribute('id', 'contact-robot')
    expect(robot).toHaveAccessibleDescription('Please complete the robot check.')
    expect(within(robot).queryByRole('alert')).toBeNull()
    expect(bodies).toHaveLength(0)

    ts.solve('tok-1')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    await waitFor(() => expect(robot).toHaveAccessibleDescription('The robot check failed. Please try again.'))
    expect(bodies[0]?.turnstile_token).toBe('tok-1')
    expect(ts.api.reset).toHaveBeenCalledTimes(1)

    reply = OK
    ts.solve('tok-2')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    await screen.findByRole('heading', { name: 'Message sent' })
    expect(bodies[1]?.turnstile_token).toBe('tok-2')
    expect(ts.api.reset).toHaveBeenCalledTimes(2)
    ts.restore()
  })

  it('a widget error shows a neutral, announced message that describes the robot group', async () => {
    const ts = fakeTurnstile()
    mockFetch(api(() => OK))
    renderApp('/contact')
    await screen.findByRole('button', { name: 'Send message' })
    await waitFor(() => expect(ts.api.render).toHaveBeenCalled())
    ts.fail()
    const robot = screen.getByRole('group', { name: 'Robot check' })
    expect(within(robot).getByRole('alert')).toHaveTextContent("The robot check didn't complete. Please try again.")
    expect(robot).toHaveAccessibleDescription("The robot check didn't complete. Please try again.")
    ts.restore()
  })

  it.each([
    ['429', { status: 429, headers: { 'Retry-After': '60' }, body: { message: 'Too Many Attempts.', code: 'rate_limited' } }],
    ['5xx', { status: 503, body: { message: 'Down', code: 'server_error' } }],
  ] as Array<[string, MockReply]>)('resets the widget after a %s response', async (_name, reply) => {
    const ts = fakeTurnstile()
    const user = userEvent.setup()
    mockFetch(api(() => reply))
    renderApp('/contact')
    await fill(user)
    await waitFor(() => expect(ts.api.render).toHaveBeenCalled())
    ts.solve('tok-1')
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    await waitFor(() => expect(ts.api.reset).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('heading', { name: 'Message sent' })).toBeNull()
    ts.restore()
  })

  it('restores the draft from sessionStorage', async () => {
    sessionStorage.setItem('contact-draft', JSON.stringify({ name: 'Saved Name', email: '', subject: '', message: '' }))
    mockFetch(api(() => OK))
    renderApp('/contact')
    expect(await screen.findByLabelText(/Full name/)).toHaveValue('Saved Name')
  })
})
