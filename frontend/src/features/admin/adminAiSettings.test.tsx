import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminAiSettings, AiProviderId, AiProviderInfo, AiTestResult } from '../../api'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { resetThrottlesForTests } from '../auth/throttle'

const wait = { timeout: 8000 }
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }
const AI = '/api/v1/admin/ai-settings'

const info = (id: AiProviderId, label: string, over: Partial<AiProviderInfo> = {}): AiProviderInfo => ({
  id,
  label,
  keys: [],
  key_count: 0,
  source: 'none',
  model: '',
  models: [],
  base_url: null,
  custom_model: false,
  ...over,
})

const settings = (over: Partial<AdminAiSettings> = {}): AdminAiSettings => ({
  enabled: true,
  active_provider: 'gemini',
  providers: [
    info('gemini', 'Google Gemini', {
      keys: [{ id: 'k1', masked: '****abcd' }, { id: 'k2', masked: '****wxyz' }],
      key_count: 2,
      source: 'website',
      model: 'gemini-2.5-flash',
      models: [
        { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', note: 'Fast' },
        { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', note: 'Best quality' },
      ],
    }),
    info('openai', 'OpenAI', { model: 'gpt-4o-mini', models: [{ id: 'gpt-4o-mini', label: 'GPT-4o mini', note: 'Cheap' }] }),
    info('anthropic', 'Anthropic Claude', { model: 'claude-haiku-4-5', models: [{ id: 'claude-haiku-4-5', label: 'Claude Haiku', note: '' }] }),
    info('openai_compatible', 'OpenAI-compatible', { custom_model: true }),
  ],
  monthly_user_limit: 20,
  monthly_global_cap: 5000,
  rate_per_minute: 3,
  ...over,
})

type Patch = { providers?: Partial<Record<AiProviderId, { model?: string; base_url?: string }>> } & Record<string, unknown>

/** A server that keeps the saved settings between calls, like the real one. */
function boot(initial = settings(), extra: Record<string, ServerReply> = {}) {
  let current = initial
  return mockServer({
    ...admin,
    [`GET ${AI}`]: () => ({ body: { data: current } }),
    [`PUT ${AI}`]: (_url, init) => {
      const { providers = {}, ...fields } = JSON.parse(String(init?.body)) as Patch
      const list = current.providers.map((p) => {
        const u = providers[p.id]
        if (!u) return p
        let next = { ...p, ...(u.model ? { model: u.model } : {}), ...(u.base_url ? { base_url: u.base_url } : {}) }
        return next
      })
      current = { ...current, ...fields, providers: list } as AdminAiSettings
      return { body: { data: current } }
    },
    [`POST ${AI}/providers/gemini/keys`]: (_url, init) => {
      const { key } = JSON.parse(String(init?.body)) as { key: string }
      current = withKeys(current, 'gemini', [...current.providers[0].keys, { id: `k${current.providers[0].keys.length + 1}`, masked: `****${key.slice(-4)}` }])
      return { body: { data: current } }
    },
    [`DELETE ${AI}/providers/gemini/keys/k1`]: () => {
      current = withKeys(current, 'gemini', current.providers[0].keys.filter((k) => k.id !== 'k1'))
      return { body: { data: current } }
    },
    ...extra,
  })
}
function withKeys(cur: AdminAiSettings, id: AiProviderId, keys: { id: string; masked: string }[]): AdminAiSettings {
  return { ...cur, providers: cur.providers.map((p) => (p.id === id ? { ...p, keys, key_count: keys.length, source: keys.length ? 'website' : 'none' } : p)) }
}
const putBodies = (server: ReturnType<typeof boot>) => server.calls.filter((c) => c.method === 'PUT').map((c) => c.body)
const postBodies = (server: ReturnType<typeof boot>) => server.calls.filter((c) => c.method === 'POST').map((c) => c.body)
const region = async (name: string) => within(await screen.findByRole('region', { name }, wait))
const result = (over: Partial<AiTestResult> = {}): ServerReply => ({
  body: { data: { ok: true, provider: 'gemini', model: 'gemini-2.5-flash', response_text: 'Hello', error_code: null, latency_ms: 120, ...over } },
})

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

const modelsReply = (over: Record<string, unknown> = {}): ServerReply => ({
  body: { data: { provider: 'gemini', source: 'provider', models: [{ id: 'gemini-3-x', label: 'gemini-3-x' }, { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash' }], error_code: null, ...over } },
})

describe('Admin AI settings: provider and keys', () => {
  it('shows an empty password input and only masked saved keys, in order, never a key', async () => {
    boot()
    renderApp('/admin/ai-settings')
    const card = await region('Provider and API key')
    const key = card.getByLabelText('Google Gemini API key')
    expect(key).toHaveAttribute('type', 'password')
    expect(key).toHaveAttribute('autocomplete', 'new-password')
    expect(key).toHaveValue('')
    expect(key).toHaveAttribute('placeholder', 'Paste a new API key')
    expect(card.getByText('Saved key 1:')).toBeInTheDocument()
    expect(card.getByText('****abcd')).toBeInTheDocument()
    expect(card.getByText('Saved key 2:')).toBeInTheDocument()
    expect(card.getByText('****wxyz')).toBeInTheDocument()
    expect(card.getByText(/Keys are tried in order/)).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Save key' })).toBeDisabled()
    expect(card.getByText('Paste a key to enable Save key.')).toBeInTheDocument()
  })

  it('trims and adds a free-form key, sends only the key, and never renders it back', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Provider and API key')
    await user.type(card.getByLabelText('Google Gemini API key'), '  AIza.Sy-sec/ret=+_1234  ')
    await user.click(card.getByRole('button', { name: 'Save key' }))
    expect(await screen.findByText('API key saved.', undefined, wait)).toBeInTheDocument()
    expect(server.calls.filter((c) => c.method === 'POST').map((c) => c.body)).toEqual([{ key: 'AIza.Sy-sec/ret=+_1234' }])
    expect(putBodies(server)).toEqual([])
    expect(await screen.findByText('Saved key 3:', undefined, wait)).toBeInTheDocument()
    expect(card.getByLabelText('Google Gemini API key')).toHaveValue('')
    expect(document.body.innerHTML).not.toContain('sec/ret')
  })

  it('explains a key with spaces next to the field and keeps Save key disabled', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Provider and API key')
    await user.type(card.getByLabelText('Google Gemini API key'), 'abc def')
    expect(card.getByText('Keys cannot contain spaces.')).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Save key' })).toBeDisabled()
    expect(server.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('removes one key only after a confirmation', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    await user.click((await region('Provider and API key')).getByRole('button', { name: 'Remove saved key 1' }))
    const dialog = await screen.findByRole('alertdialog', undefined, wait)
    expect(server.calls.some((c) => c.method === 'DELETE')).toBe(false)
    await user.click(within(dialog).getByRole('button', { name: 'Remove key' }))
    await waitFor(() => expect(server.calls.filter((c) => c.method === 'DELETE')).toHaveLength(1), wait)
    await waitFor(() => expect(screen.queryByText('****abcd')).not.toBeInTheDocument(), wait)
    expect(screen.getByText('****wxyz')).toBeInTheDocument()
  })

  it('switches the active provider immediately with only active_provider', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    await user.selectOptions((await region('Provider and API key')).getByLabelText('AI provider'), 'openai')
    await waitFor(() => expect(putBodies(server)).toEqual([{ active_provider: 'openai' }]), wait)
    expect(await screen.findByLabelText('OpenAI API key', undefined, wait)).toBeInTheDocument()
    expect(screen.getByText('No API key saved for this provider.')).toBeInTheDocument()
  })

  it('requires an https base URL for the custom provider and saves it', async () => {
    const server = boot(settings({ active_provider: 'openai_compatible' }))
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Provider and API key')
    await user.type(card.getByLabelText('Base URL'), 'http://llm.example.com')
    expect(card.getByText('Enter an https:// address.')).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Save key' })).toBeDisabled()
    await user.clear(card.getByLabelText('Base URL'))
    await user.type(card.getByLabelText('Base URL'), 'https://llm.example.com/v1')
    await user.click(card.getByRole('button', { name: 'Save key' }))
    await waitFor(() => expect(putBodies(server)).toEqual([{ providers: { openai_compatible: { base_url: 'https://llm.example.com/v1' } } }]), wait)
  })

  it('shows 422 errors under the key field', async () => {
    boot(settings(), {
      [`POST ${AI}/providers/gemini/keys`]: { status: 422, body: { message: 'Invalid', code: 'validation_failed', errors: { key: ['The API key is not valid.'] } } },
    })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Provider and API key')
    await user.type(card.getByLabelText('Google Gemini API key'), 'abcdefgh1234')
    await user.click(card.getByRole('button', { name: 'Save key' }))
    expect(await screen.findByText('The API key is not valid.', undefined, wait)).toBeInTheDocument()
  })

  it('notes a testing-only fake provider as active', async () => {
    boot(settings({ active_provider: 'fake' }))
    renderApp('/admin/ai-settings')
    expect(await screen.findByText(/fake provider is active/i, undefined, wait)).toBeInTheDocument()
  })
})

describe('Admin AI settings: model', () => {
  it('refreshes the list from the provider, fills the select and shows the count', async () => {
    const server = boot(settings(), { [`POST ${AI}/models`]: modelsReply() })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Model')
    await user.click(card.getByRole('button', { name: 'Refresh models' }))
    expect(await card.findByText('2 models loaded from provider.', undefined, wait)).toBeInTheDocument()
    expect(postBodies(server)).toEqual([{ provider: 'gemini' }])
    expect(within(card.getByLabelText('Selected model')).getByRole('option', { name: 'gemini-3-x' })).toBeInTheDocument()
    expect(card.getByLabelText('Selected model')).toHaveValue('gemini-2.5-flash')
  })

  it('keeps the saved model selectable when the loaded list lacks it, and tells about the catalog fallback', async () => {
    boot(settings(), { [`POST ${AI}/models`]: modelsReply({ source: 'catalog', error_code: 'provider_connection_failed', models: [{ id: 'gemini-2.5-pro', label: 'gemini-2.5-pro' }] }) })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Model')
    await user.click(card.getByRole('button', { name: 'Refresh models' }))
    expect(await card.findByText(/showing the built-in catalog.*Could not connect to the AI service/, undefined, wait)).toBeInTheDocument()
    expect(within(card.getByLabelText('Selected model')).getByRole('option', { name: 'gemini-2.5-flash' })).toBeInTheDocument()
  })

  it('shows diagnostics under the catalog fallback notice, as plain text, and none on success', async () => {
    boot(settings(), {
      [`POST ${AI}/models`]: modelsReply({ source: 'catalog', error_code: 'provider_rejected', detail: { http_status: 403, vendor_code: null, message: '<b>denied</b>', keys_tried: 1 } }),
    })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Model')
    await user.click(card.getByRole('button', { name: 'Refresh models' }))
    expect(await card.findByText('HTTP 403 · 1 key(s) tried', undefined, wait)).toBeInTheDocument()
    expect(card.getByText('<b>denied</b>')).toBeInTheDocument()
    expect(document.querySelector('.adm-ai__detail b')).toBeNull()
    cleanup()
    boot(settings(), { [`POST ${AI}/models`]: modelsReply({ detail: { http_status: 200, vendor_code: 'X', message: 'leak', keys_tried: 1 } }) })
    renderApp('/admin/ai-settings')
    const ok = await region('Model')
    await userEvent.setup().click(ok.getByRole('button', { name: 'Refresh models' }))
    expect(await ok.findByText('2 models loaded from provider.', undefined, wait)).toBeInTheDocument()
    expect(document.querySelector('.adm-ai__detail')).toBeNull()
  })

  it('saves only the chosen model', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Model')
    expect(card.getByRole('button', { name: 'Save model' })).toBeDisabled()
    await user.selectOptions(card.getByLabelText('Selected model'), 'gemini-2.5-pro')
    await user.click(card.getByRole('button', { name: 'Save model' }))
    await waitFor(() => expect(putBodies(server)).toEqual([{ providers: { gemini: { model: 'gemini-2.5-pro' } } }]), wait)
  })

  it('uses a free-text model for the custom provider and refuses unsafe ids', async () => {
    const server = boot(settings({ active_provider: 'openai_compatible' }))
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Model')
    const input = card.getByLabelText('Selected model')
    expect(input.tagName).toBe('INPUT')
    await user.type(input, 'bad model!')
    expect(card.getByText(/Use letters, digits and/)).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Save model' })).toBeDisabled()
    await user.clear(input)
    await user.type(input, 'meta/llama-3:8b')
    await user.click(card.getByRole('button', { name: 'Save model' }))
    await waitFor(() => expect(putBodies(server)).toEqual([{ providers: { openai_compatible: { model: 'meta/llama-3:8b' } } }]), wait)
  })

  it('asks for a key before refreshing when none is saved', async () => {
    boot(settings({ active_provider: 'openai' }))
    renderApp('/admin/ai-settings')
    const card = await region('Model')
    expect(card.getByRole('button', { name: 'Refresh models' })).toBeDisabled()
    expect(card.getByText('Add an API key first to load the provider models.')).toBeInTheDocument()
  })
})

describe('Admin AI settings: test', () => {
  it('runs the prefilled sample and shows the answer, model and latency', async () => {
    const server = boot(settings(), { [`POST ${AI}/test`]: result() })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Test')
    expect(card.getByLabelText('Prompt')).toHaveValue("Hello everyone, let's review the project timeline for next week.")
    await user.click(card.getByRole('button', { name: 'Test model' }))
    expect(await card.findByText('Hello', undefined, wait)).toBeInTheDocument()
    expect(card.getByText('Model: gemini-2.5-flash. Answered in 120 ms.')).toBeInTheDocument()
    expect(postBodies(server)).toEqual([{ provider: 'gemini', prompt: "Hello everyone, let's review the project timeline for next week." }])
  })

  it('shows a friendly message for an error code and no response box', async () => {
    boot(settings(), { [`POST ${AI}/test`]: result({ ok: false, response_text: null, error_code: 'provider_timeout' }) })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Test')
    await user.click(card.getByRole('button', { name: 'Test model' }))
    expect(await card.findByText(/did not answer in time/, undefined, wait)).toBeInTheDocument()
    expect(document.querySelector('.adm-ai__response')).toBeNull()
  })

  it('shows diagnostics and the model-not-found message on a failed test', async () => {
    boot(settings(), {
      [`POST ${AI}/test`]: result({
        ok: false,
        response_text: null,
        error_code: 'provider_model_not_found',
        detail: { http_status: 404, vendor_code: 'NOT_FOUND', message: '<img src=x onerror=alert(1)>\nmodel missing', keys_tried: 2 },
      }),
    })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Test')
    await user.click(card.getByRole('button', { name: 'Test model' }))
    expect(await card.findByText(/model name was not found for this provider/, undefined, wait)).toBeInTheDocument()
    expect(card.getByText('HTTP 404 · NOT_FOUND · 2 key(s) tried')).toBeInTheDocument()
    const msg = document.querySelector('.adm-ai__detail-message') as HTMLElement
    expect(msg.textContent).toBe('<img src=x onerror=alert(1)>\nmodel missing')
    expect(msg.querySelector('img')).toBeNull()
  })

  it('hides null diagnostic parts and shows no diagnostics when the detail is null or the test is ok', async () => {
    boot(settings(), {
      [`POST ${AI}/test`]: result({ ok: false, response_text: null, error_code: 'provider_error', detail: { http_status: null, vendor_code: null, message: 'boom', keys_tried: 0 } }),
    })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Test')
    await user.click(card.getByRole('button', { name: 'Test model' }))
    expect(await card.findByText('boom', undefined, wait)).toBeInTheDocument()
    expect(card.queryByText(/HTTP|key\(s\) tried/)).toBeNull()
    cleanup()
    boot(settings(), { [`POST ${AI}/test`]: result({ detail: { http_status: 200, vendor_code: 'X', message: 'leak', keys_tried: 1 } }) })
    renderApp('/admin/ai-settings')
    const ok = await region('Test')
    await userEvent.setup().click(ok.getByRole('button', { name: 'Test model' }))
    expect(await ok.findByText('Hello', undefined, wait)).toBeInTheDocument()
    expect(document.querySelector('.adm-ai__detail')).toBeNull()
  })

  it('shows a hint and does not call when the provider has no saved key', async () => {
    const server = boot(settings({ active_provider: 'openai' }))
    renderApp('/admin/ai-settings')
    const card = await region('Test')
    expect(card.getByText(/no saved API key/)).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Test model' })).toBeDisabled()
    expect(postBodies(server)).toEqual([])
  })

  it('renders the response as plain text, never as HTML', async () => {
    boot(settings(), { [`POST ${AI}/test`]: result({ response_text: '<img src=x onerror=alert(1)><b>bold</b>\nline 2' }) })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    await user.click((await region('Test')).getByRole('button', { name: 'Test model' }))
    const box = await waitFor(() => {
      const el = document.querySelector('.adm-ai__response')
      expect(el).not.toBeNull()
      return el as HTMLElement
    }, wait)
    expect(box.textContent).toBe('<img src=x onerror=alert(1)><b>bold</b>\nline 2')
    expect(box.querySelector('img, b')).toBeNull()
  })
})

describe('Admin AI settings: usage', () => {
  it('checks ranges before sending, then sends only changed fields', async () => {
    const server = boot()
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Usage')
    expect(card.getByRole('button', { name: 'Save usage' })).toBeDisabled()
    const rate = card.getByLabelText('Requests per user per minute')
    await user.clear(rate)
    await user.type(rate, '9999')
    await user.click(card.getByRole('button', { name: 'Save usage' }))
    expect(await card.findByText('Enter a whole number from 1 to 600.')).toBeInTheDocument()
    expect(putBodies(server)).toEqual([])
    await user.clear(rate)
    await user.type(rate, '5')
    await user.click(card.getByRole('button', { name: 'Save usage' }))
    await waitFor(() => expect(putBodies(server)).toEqual([{ rate_per_minute: 5 }]), wait)
  })

  it('shows nested 422 errors under the field', async () => {
    boot(settings(), {
      [`PUT ${AI}`]: { status: 422, body: { message: 'Invalid', code: 'validation_failed', errors: { monthly_global_cap: ['The cap is too low.'] } } },
    })
    const user = userEvent.setup()
    renderApp('/admin/ai-settings')
    const card = await region('Usage')
    const cap = card.getByLabelText('Evaluations per month, all users')
    await user.clear(cap)
    await user.type(cap, '10')
    await user.click(card.getByRole('button', { name: 'Save usage' }))
    expect(await card.findByText('The cap is too low.', undefined, wait)).toBeInTheDocument()
  })
})
