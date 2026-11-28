import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/renderApp'
import { mockFetch, type Handler, type MockReply } from '../../test/helpers'
import { classifyContactError, rateLimitMessage } from './api'
import { contactSchema } from './schema'
import { ApiError } from '../../api'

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
afterEach(() => vi.unstubAllGlobals())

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

describe('error classification', () => {
  it('maps 422 fields, 429 with Retry-After, and generic or offline errors', () => {
    const v = new ApiError({ message: 'x', code: 'validation_failed', status: 422, errors: { email: ['Taken.'], other: ['y'] } })
    expect(classifyContactError(v)).toEqual({ kind: 'validation', fields: { email: 'Taken.' } })
    expect(classifyContactError(new ApiError({ message: 'x', code: 'rate_limited', status: 429, retryAfter: 150 }))).toEqual({
      kind: 'rate_limited',
      message: 'Too many messages. Please try again in 3 minutes.',
    })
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

  it('shows only configured contact details and never invents any', async () => {
    mockFetch(api(() => OK, { contact_email: 'help@example.test', phone: '', address: null, social_facebook: 'https://fb.test/x', social_x: 'javascript:alert(1)' }))
    renderApp('/contact')
    const info = await screen.findByRole('region', { name: 'Contact details' })
    expect(within(info).getByRole('link', { name: 'help@example.test' })).toHaveAttribute('href', 'mailto:help@example.test')
    expect(within(info).queryByText('Phone')).toBeNull()
    expect(within(info).queryByText('Address')).toBeNull()
    expect(within(info).getByRole('link', { name: 'Facebook (opens in new tab)' })).toBeInTheDocument()
    expect(within(info).queryByRole('link', { name: /^X \(/ })).toBeNull()
  })

  it('omits the info column when nothing is configured and when settings fail', async () => {
    mockFetch((url, init) =>
      url.pathname === '/api/v1/settings/public' ? { status: 500, body: { message: 'x', code: 'server_error' } } : api(() => OK)(url, init),
    )
    renderApp('/contact')
    await screen.findByRole('button', { name: 'Send message' })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Contact details' })).toBeNull())
    expect(screen.queryByText('Follow us')).toBeNull()
  })

  it('restores the draft from sessionStorage', async () => {
    sessionStorage.setItem('contact-draft', JSON.stringify({ name: 'Saved Name', email: '', subject: '', message: '' }))
    mockFetch(api(() => OK))
    renderApp('/contact')
    expect(await screen.findByLabelText(/Full name/)).toHaveValue('Saved Name')
  })
})
