import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminAiSettings, AiProviderId, AiProviderInfo } from '../../api'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'

const wait = { timeout: 8000 }
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }
const AI = '/api/v1/admin/ai-settings'

const info = (label: string, over: Partial<AiProviderInfo> = {}): AiProviderInfo => ({
  label,
  key_set: false,
  key_hint: null,
  model: '',
  base_url: null,
  base_url_required: false,
  suggested_models: [],
  ...over,
})

const settings = (over: Partial<AdminAiSettings> = {}): AdminAiSettings => ({
  enabled: true,
  active_provider: 'gemini',
  fallback_provider: null,
  provider_options: [
    { id: 'gemini', label: 'Google Gemini' },
    { id: 'openai', label: 'OpenAI' },
    { id: 'anthropic', label: 'Anthropic Claude' },
    { id: 'openai_compatible', label: 'OpenAI-compatible' },
    { id: 'fake', label: 'Fake provider (testing only)' },
  ],
  providers: {
    gemini: info('Google Gemini', { key_set: true, key_hint: '****abcd', model: 'gemini-2.0-flash', suggested_models: ['gemini-2.0-flash', 'gemini-2.5-pro'] }),
    openai: info('OpenAI', { model: 'gpt-4o-mini', suggested_models: ['gpt-4o-mini'] }),
    anthropic: info('Anthropic Claude', { model: 'claude-sonnet' }),
    openai_compatible: info('OpenAI-compatible', { base_url_required: true }),
  },
  monthly_user_limit: 20,
  monthly_global_cap: 5000,
  rate_per_minute: 3,
  timeout: 60,
  connect_timeout: 10,
  overridden: { monthly_user_limit: true, providers: { gemini: { api_key: true, model: false, base_url: false }, openai: { model: true } } },
  ...over,
})

type Patch = { providers?: Partial<Record<AiProviderId, { api_key?: string; clear_api_key?: boolean; model?: string | null; base_url?: string | null }>> } & Record<string, unknown>

/** A server that keeps the saved settings between calls, like the real one. */
function boot(initial = settings(), extra: Record<string, ServerReply> = {}) {
  let current = initial
  const server = mockServer({
    ...admin,
    [`GET ${AI}`]: () => ({ body: { data: current } }),
    [`PUT ${AI}`]: (_url, init) => {
      const { providers = {}, ...fields } = JSON.parse(String(init?.body)) as Patch
      const next = { ...current, ...fields } as AdminAiSettings
      next.providers = { ...current.providers }
      for (const [id, p] of Object.entries(providers) as [AiProviderId, NonNullable<Patch['providers']>[AiProviderId]][]) {
        const cur = next.providers[id]
        if (!cur || !p) continue
        next.providers[id] = { ...cur, ...(p.model ? { model: p.model } : {}), ...(p.base_url ? { base_url: p.base_url } : {}) }
        if (typeof p.api_key === 'string') next.providers[id] = { ...next.providers[id]!, key_set: true, key_hint: `****${p.api_key.slice(-4)}` }
        if (p.clear_api_key) next.providers[id] = { ...next.providers[id]!, key_set: false, key_hint: null }
      }
      current = next
      return { body: { data: current } }
    },
    ...extra,
  })
  return server
}
const putBodies = (server: ReturnType<typeof boot>) => server.calls.filter((c) => c.method === 'PUT').map((c) => c.body)
const acard = async (name: string) => within(await screen.findByRole('region', { name }, wait))
const card = (name: string) => within(screen.getByRole('region', { name }))

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  setViewport(1440)
})
afterEach(() => {
  cleanup()
  resetViewport()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Admin AI settings (multi-provider)', () => {
  it('renders the active provider, the fallback and one card per provider; keys are password fields, never prefilled', async () => {
    boot()
    renderApp('/admin/ai-settings')
    await screen.findByRole('region', { name: 'Google Gemini' }, wait)
    for (const name of ['Google Gemini', 'OpenAI', 'Anthropic Claude', 'OpenAI-compatible']) expect(screen.getByRole('region', { name })).toBeInTheDocument()
    expect(screen.getByLabelText('Provider')).toHaveValue('gemini')
    expect(screen.getByLabelText('Fallback provider (optional)')).toHaveValue('')
    const input = card('Google Gemini').getByLabelText('New API key')
    expect(input).toHaveAttribute('type', 'password')
    expect(input).toHaveValue('')
    expect(card('Google Gemini').getByText('****abcd')).toBeInTheDocument()
    expect(card('OpenAI').getByText('No key set')).toBeInTheDocument()
    // Required base URL only for the compatible provider; none returned for the others.
    expect(card('OpenAI-compatible').getByLabelText(/Base URL/)).toBeInTheDocument()
    expect(card('OpenAI').queryByLabelText(/Base URL/)).not.toBeInTheDocument()
  })

  it('offers suggested models as hints while any model name stays allowed', async () => {
    boot()
    renderApp('/admin/ai-settings')
    await screen.findByRole('region', { name: 'Google Gemini' }, wait)
    const model = card('Google Gemini').getByLabelText('Model')
    const list = document.getElementById(model.getAttribute('list') ?? '')
    expect(Array.from(list?.querySelectorAll('option') ?? []).map((o) => o.getAttribute('value'))).toEqual(['gemini-2.0-flash', 'gemini-2.5-pro'])
  })

  it('marks which fields use the default and which are custom', async () => {
    boot()
    renderApp('/admin/ai-settings')
    await screen.findByRole('region', { name: 'OpenAI' }, wait)
    expect(card('OpenAI').getByText('Custom value')).toBeInTheDocument()
    expect(card('Google Gemini').getByText('Using the default')).toBeInTheDocument()
    expect(screen.getAllByText('Custom value')).toHaveLength(2)
  })

  it('sends only the changed fields, nests provider fields, and never renders the typed key again', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const limit = await screen.findByLabelText('Requests per user per minute', undefined, wait)
    await user.clear(limit)
    await user.type(limit, '5')
    await user.type(card('Google Gemini').getByLabelText('New API key'), 'SECRETKEY-wxyz')
    await user.type(card('OpenAI').getByLabelText('Model'), '-x')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))
    expect(await screen.findByText('AI settings saved.', undefined, wait)).toBeInTheDocument()
    expect(putBodies(server)).toEqual([{ rate_per_minute: 5, providers: { gemini: { api_key: 'SECRETKEY-wxyz' }, openai: { model: 'gpt-4o-mini-x' } } }])
    await waitFor(() => expect(card('Google Gemini').getByLabelText('New API key')).toHaveValue(''), wait)
    expect(card('Google Gemini').getByText('****wxyz')).toBeInTheDocument()
    expect(document.body.innerHTML).not.toContain('SECRETKEY')
  })

  it('switches the active provider and sets a fallback; no providers key is sent when no provider field changed', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    await user.selectOptions(await screen.findByLabelText('Provider', undefined, wait), 'openai')
    await user.selectOptions(screen.getByLabelText('Fallback provider (optional)'), 'anthropic')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))
    await waitFor(() => expect(putBodies(server)).toEqual([{ active_provider: 'openai', fallback_provider: 'anthropic' }]), wait)
  })

  it('blocks a fallback equal to the active provider before sending', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    await user.selectOptions(await screen.findByLabelText('Fallback provider (optional)', undefined, wait), 'gemini')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))
    expect(await screen.findByText('The fallback provider must differ from the active provider.')).toBeInTheDocument()
    expect(server.calls.some((c) => c.method === 'PUT')).toBe(false)
  })

  it('requires a base URL when the OpenAI-compatible provider is active', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    await user.selectOptions(await screen.findByLabelText('Provider', undefined, wait), 'openai_compatible')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))
    expect(await screen.findByText(/Enter the base URL/)).toBeInTheDocument()
    expect(server.calls.some((c) => c.method === 'PUT')).toBe(false)
  })

  it('tests the SAVED settings of one provider: blocked with unsaved changes, runs after saving, with a friendly message', async () => {
    const bodies: unknown[] = []
    const server = boot(settings(), {
      [`POST ${AI}/test`]: (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)))
        return { body: { data: { ok: false, provider: 'openai', error_code: 'provider_rejected' } } }
      },
    })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const model = (await acard('OpenAI')).getByLabelText('Model')
    expect(card('OpenAI').getByRole('button', { name: 'Test connection' })).toBeEnabled()
    await user.type(model, 'x')
    expect(card('OpenAI').getByRole('button', { name: 'Test connection' })).toBeDisabled()
    expect(card('OpenAI').getByText('Save your changes before testing the connection.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save settings' }))
    await waitFor(() => expect(card('OpenAI').getByRole('button', { name: 'Test connection' })).toBeEnabled(), wait)
    expect(server.calls.some((c) => c.method === 'POST')).toBe(false)
    await user.click(card('OpenAI').getByRole('button', { name: 'Test connection' }))
    expect(await card('OpenAI').findByText(/rejected the request/, undefined, wait)).toBeInTheDocument()
    expect(card('Google Gemini').queryByText(/rejected the request/)).not.toBeInTheDocument()
    expect(bodies).toEqual([{ provider: 'openai' }])
  })

  it.each([
    ['provider_not_configured', /not configured/],
    ['provider_timeout', /did not answer in time/],
    ['provider_rate_limited', /rate limiting/],
    ['provider_unavailable', /not available right now/],
  ] as const)('shows a friendly message for %s', async (code, text) => {
    boot(settings(), { [`POST ${AI}/test`]: { body: { data: { ok: false, provider: 'gemini', error_code: code } } } })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    await user.click((await acard('Google Gemini')).getByRole('button', { name: 'Test connection' }))
    expect(await card('Google Gemini').findByText(text, undefined, wait)).toBeInTheDocument()
  })

  it('shows a friendly success message for a working connection', async () => {
    boot(settings(), { [`POST ${AI}/test`]: { body: { data: { ok: true, provider: 'gemini', error_code: null } } } })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    await user.click((await acard('Google Gemini')).getByRole('button', { name: 'Test connection' }))
    expect(await screen.findByText('The AI service answered. The connection works.', undefined, wait)).toBeInTheDocument()
  })

  it('checks ranges before sending and shows nested server errors of a 422 under the right provider field', { timeout: 15000 }, async () => {
    const server = boot(settings(), {
      [`PUT ${AI}`]: { status: 422, body: { message: 'Invalid', code: 'validation_failed', errors: { 'providers.openai_compatible.base_url': ['The base URL must use https.'] } } },
    })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const rate = await screen.findByLabelText('Requests per user per minute', undefined, wait)
    await user.clear(rate)
    await user.type(rate, '9999')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))
    expect(await screen.findByText('Enter a whole number from 1 to 600.')).toBeInTheDocument()
    expect(server.calls.some((c) => c.method === 'PUT')).toBe(false)
    await user.clear(rate)
    await user.type(rate, '4')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))
    expect(await screen.findByText('The base URL must use https.', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('Could not save. Check the highlighted fields.')).toBeInTheDocument()
  })

  it('resets a custom shared field and a custom provider field to the default with null', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    await screen.findByLabelText('Evaluations per user per month', undefined, wait)
    await user.click(screen.getAllByRole('button', { name: 'Reset to default' }).at(-1)!)
    await waitFor(() => expect(putBodies(server)).toHaveLength(1), wait)
    await user.click(await within(await screen.findByRole('region', { name: 'OpenAI' })).findByRole('button', { name: 'Reset to default' }, wait))
    await waitFor(() => expect(putBodies(server)).toHaveLength(2), wait)
    expect(putBodies(server)).toEqual(expect.arrayContaining([{ providers: { openai: { model: null } } }, { monthly_user_limit: null }]))
  })

  it('removes a stored key only after a confirmation, for that provider only', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    await user.click((await acard('Google Gemini')).getByRole('button', { name: 'Remove the stored key' }))
    const dialog = await screen.findByRole('alertdialog', undefined, wait)
    expect(server.calls.some((c) => c.method === 'PUT')).toBe(false)
    await user.click(within(dialog).getByRole('button', { name: 'Remove the stored key' }))
    await waitFor(() => expect(putBodies(server)).toEqual([{ providers: { gemini: { clear_api_key: true } } }]), wait)
    expect(await card('Google Gemini').findByText('No key set', undefined, wait)).toBeInTheDocument()
  })
})
