import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AdminSpellPoolEntry } from '../../../api'
import { makeUser, mockServer, setXsrfCookie } from '../../../test/authHelpers'
import { polyfillDialog, setViewport } from '../../../test/helpers'
import { renderApp } from '../../../test/renderApp'
import { resetThrottlesForTests } from '../../auth/throttle'
import { checkValue, previewFor } from './spellPoolRules'

const wait = { timeout: 10000 }
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }
const URL = '/api/v1/admin/vocabulary/spell-pool'
const entry = (id: string, category: AdminSpellPoolEntry['category'], value: string, over: Partial<AdminSpellPoolEntry> = {}): AdminSpellPoolEntry => ({
  id, category, value, locale_tags: category === 'NAME' ? ['en-GB', 'first'] : ['en-GB'], difficulty: 2, spoken_hint: null, enabled: true, source: 'Project original', licence: 'Project original',
  created_at: null, updated_at: null, ...over,
})
const meta = (total: number, last = 1) => ({ current_page: 1, per_page: 25, total, last_page: last })
const list = (rows: AdminSpellPoolEntry[], last = 1) => ({ body: { data: rows, meta: meta(rows.length, last) } })
const rows = [entry('A1', 'NAME', 'Hannah'), entry('A2', 'PHONE_FORMAT', '020 7946 0###', { enabled: false })]

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  setViewport(1440)
})

async function choose(user: ReturnType<typeof userEvent.setup>, value: string, action: string) {
  const row = await screen.findByRole('row', { name: new RegExp(value) }, wait)
  await user.click(within(row).getByRole('button'))
  await user.click(await screen.findByRole('menuitem', { name: action }))
}

describe('spell pool rules', () => {
  it('mirrors the server formats', () => {
    expect(checkValue('NAME', "O'Brien")).toBeNull()
    expect(checkValue('NAME', '12')).toBe('format')
    expect(checkValue('POSTCODE_PATTERN', 'AA9 9AA')).toBeNull()
    expect(checkValue('POSTCODE_PATTERN', 'SW1A')).toBe('format')
    expect(checkValue('PHONE_FORMAT', '020 7946 0###')).toBeNull()
    expect(checkValue('EMAIL_DOMAIN', 'google.com')).toBe('host')
    expect(checkValue('EMAIL_DOMAIN', 'mail.example.com')).toBeNull()
    expect(checkValue('TOWN', '  ')).toBe('required')
  })
  it('previews the item', () => {
    expect(previewFor('NAME', 'Ada')?.lines[0].text).toBe('A-D-A')
    expect(previewFor('PHONE_FORMAT', '02 5550 ####')?.lines[0].text).toBe('02 5550 4729')
    expect(previewFor('NAME', '9')).toBeNull()
  })
})

describe('Admin spelling practice', () => {
  it('lists items and sends the filters to the API', async () => {
    const server = mockServer({ ...admin, [`GET ${URL}`]: list(rows) })
    const user = userEvent.setup()
    renderApp('/admin/spelling-practice')
    expect(await screen.findByRole('row', { name: /Hannah/ }, wait)).toBeInTheDocument()
    expect(within(screen.getByRole('row', { name: /020 7946/ })).getByText('Disabled')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Category'), 'PHONE_FORMAT')
    await user.selectOptions(screen.getByLabelText('Status'), 'disabled')
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('category=PHONE_FORMAT') && c.path.includes('enabled=0'))).toBe(true), wait)
    fireEvent.change(screen.getByLabelText('Search items'), { target: { value: 'Han' } })
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('q=Han'))).toBe(true), wait)
  }, 20000)

  it('adds an item with category help, a preview and the server field errors', async () => {
    let posts = 0
    const server = mockServer({
      ...admin,
      [`GET ${URL}`]: list(rows),
      [`POST ${URL}`]: () => (posts++ ? { status: 201, body: { data: entry('N1', 'TOWN', 'Ashwick') } } : { status: 422, body: { message: 'Invalid', errors: { value: ['The value has already been taken.'] }, request_id: 'r' } }),
    })
    const user = userEvent.setup()
    renderApp('/admin/spelling-practice')
    await user.click(await screen.findByRole('button', { name: 'Add item' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Add a spelling item' })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(within(dialog).getAllByText('This field is required.').length).toBeGreaterThan(0)
    expect(server.calls.some((c) => c.method === 'POST')).toBe(false)

    await user.selectOptions(within(dialog).getByLabelText('Category'), 'TOWN')
    expect(within(dialog).getByText(/A town name, for example Brindlemoor/)).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText(/^Item/), { target: { value: 'Ashwick' } })
    expect(within(dialog).getByText('A-S-H-W-I-C-K')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('The value has already been taken.', undefined, wait)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add a spelling item' })).toBeNull(), wait)
    expect(server.calls.filter((c) => c.method === 'POST')[1].body).toEqual({
      category: 'TOWN', value: 'Ashwick', locale_tags: ['en-GB', 'en-AU', 'en-US'], difficulty: 1, spoken_hint: null, source: 'Project original', licence: 'Project original',
    })
  }, 30000)

  it('edits an item: a name carries first or surname and a format shows a sample', async () => {
    const server = mockServer({ ...admin, [`GET ${URL}`]: list(rows), [`PUT ${URL}/A1`]: { body: { data: rows[0] } } })
    const user = userEvent.setup()
    renderApp('/admin/spelling-practice')
    await choose(user, 'Hannah', 'Edit')
    const dialog = await screen.findByRole('dialog', { name: 'Edit the spelling item' })
    expect(within(dialog).getByLabelText(/^Item/)).toHaveValue('Hannah')
    await user.selectOptions(within(dialog).getByLabelText('Kind of name'), 'surname')
    await user.selectOptions(within(dialog).getByLabelText('Difficulty'), '4')
    await user.click(within(dialog).getByRole('checkbox', { name: 'en-GB' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Choose at least one accent.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('checkbox', { name: 'en-US' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'PUT')).toBe(true), wait)
    expect(server.calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ category: 'NAME', value: 'Hannah', locale_tags: ['en-US', 'surname'], difficulty: 4 })
  }, 30000)

  it('disables and enables an item after a confirmation', async () => {
    const server = mockServer({ ...admin, [`GET ${URL}`]: list(rows), [`PUT ${URL}/A1`]: { body: { data: { ...rows[0], enabled: false } } }, [`PUT ${URL}/A2`]: { body: { data: { ...rows[1], enabled: true } } } })
    const user = userEvent.setup()
    renderApp('/admin/spelling-practice')
    await choose(user, 'Hannah', 'Disable')
    const confirm = await screen.findByRole('alertdialog')
    await user.click(within(confirm).getByRole('button', { name: 'Disable' }))
    await waitFor(() => expect(server.calls.find((c) => c.method === 'PUT' && c.path.endsWith('/A1'))?.body).toEqual({ enabled: false }), wait)
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull(), wait)
    await choose(user, '020 7946', 'Enable')
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Enable' }))
    await waitFor(() => expect(server.calls.find((c) => c.method === 'PUT' && c.path.endsWith('/A2'))?.body).toEqual({ enabled: true }), wait)
  }, 30000)

  it('shows an empty state', async () => {
    mockServer({ ...admin, [`GET ${URL}`]: list([]) })
    renderApp('/admin/spelling-practice')
    expect(await screen.findByText('No spelling items', undefined, wait)).toBeInTheDocument()
  })
})
