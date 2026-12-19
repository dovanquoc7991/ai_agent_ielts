import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { makeUser, mockServer, setXsrfCookie } from '../../../test/authHelpers'
import { polyfillDialog, setViewport } from '../../../test/helpers'
import { renderApp } from '../../../test/renderApp'
import { resetThrottlesForTests } from '../../auth/throttle'

const wait = { timeout: 10000 }
const admin = { 'GET /api/v1/me': { body: { data: makeUser({ role: 'ADMIN' }) } } }
const A = '/api/v1/admin/vocabulary'
const err = (status: number, reason: string, extra: Record<string, unknown> = {}) => ({ status, body: { message: 'x', code: 'x', reason, request_id: 'r', ...extra } })

const type = (over: Record<string, unknown> = {}) => ({
  id: 'ielts', name_en: 'IELTS', name_vi: 'IELTS vi', lead_en: null, lead_vi: null, art: 'ielts', visible: true, position: 1, packs_count: 2, words_count: 40, ...over,
})
const pack = (over: Record<string, unknown> = {}) => ({
  id: 'P1', type: 'ielts', slug: 'basic', name_en: 'Basic words', name_vi: 'Từ cơ bản', description_en: null, description_vi: null, difficulty: 1, range_label: 'Bands 3.0-4.5',
  target_words: 50, art: null, status: 'DRAFT', position: 1, stations_count: 3, words_count: 40, learners_started: 0, ...over,
})
const word = (id: string, w: string) => ({
  id, word: w, part_of_speech: 'noun', ipa_uk: null, vietnamese_meaning: `nghĩa ${w}`, english_definition: `about ${w}`, examples: [`A ${w}.`], position: 1, also_in: [{ id: 'P9', name: 'Other pack', type: 'toeic' }],
})
const station = (id: string, name: string, n: number, started = 0) => ({
  id, pack: 'P1', topic: { id: name.toLowerCase(), name, name_vi: `${name} vi` }, title: name, title_vi: null, renamed: false, position: 1, status: 'PUBLISHED', words_count: n, learners_started: started,
  words: Array.from({ length: n }, (_, i) => word(`${id}W${i + 1}`, `${name.toLowerCase()}${i + 1}`)),
})
const detail = (over: Record<string, unknown> = {}, stations = [station('S1', 'Travel', 12), station('S2', 'Food', 3), station('S3', 'Work', 0)]) => ({
  ...pack(), revision: 'r1', checks: { min_station_words: 10, can_publish: true, stations_under_min: 1, empty_stations: 1, below_target: true }, stations, ...over,
})
const packRoutes = (over: Record<string, unknown> = {}, stations?: ReturnType<typeof station>[]) => ({ ...admin, [`GET ${A}/packs/P1`]: { body: { data: detail(over, stations) } } })

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  resetThrottlesForTests()
  window.sessionStorage.clear()
  setViewport(1440)
})

async function pickMenu(user: ReturnType<typeof userEvent.setup>, trigger: RegExp | string, item: string) {
  await user.click(await screen.findByRole('button', { name: trigger }, wait))
  await user.click(await screen.findByRole('menuitem', { name: item }))
}

describe('Admin vocabulary types', () => {
  it('lists the types and hides one after confirming', async () => {
    const server = mockServer({
      ...admin,
      [`GET ${A}/groups`]: { body: { data: [type(), type({ id: 'toeic', name_en: 'TOEIC', name_vi: 'TOEIC vi', art: 'toeic', visible: false, position: 2 })] } },
      [`PATCH ${A}/groups/ielts`]: { body: { data: type({ visible: false }) } },
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/types')
    const row = await screen.findByRole('row', { name: /IELTS/ }, wait)
    expect(within(await screen.findByRole('row', { name: /TOEIC/ })).getByText('Hidden')).toBeInTheDocument()
    await user.click(within(row).getByRole('button', { name: 'Row actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Hide' }))
    const confirm = await screen.findByRole('alertdialog')
    expect(within(confirm).getByText('Learners will no longer see this type. Progress is kept.')).toBeInTheDocument()
    await user.click(within(confirm).getByRole('button', { name: 'Hide' }))
    await waitFor(() => expect(server.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ visible: false }), wait)
  }, 20000)
})

describe('Admin vocabulary packs', () => {
  it('hides archived packs by default and shows why a publish was refused', async () => {
    mockServer({
      ...admin,
      [`GET ${A}/groups`]: { body: { data: [type()] } },
      [`GET ${A}/groups/ielts/packs`]: { body: { data: [pack(), pack({ id: 'P2', name_en: 'Old pack', name_vi: 'Gói cũ', status: 'ARCHIVED', position: 2 })] } },
      [`PATCH ${A}/packs/P1`]: err(422, 'pack_too_small'),
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/types/ielts/packs')
    const row = await screen.findByRole('row', { name: /Basic words/ }, wait)
    expect(screen.queryByText('Old pack')).toBeNull()
    expect(within(row).getByText(/Below target/)).toBeInTheDocument()
    await user.click(within(row).getByRole('button', { name: 'Row actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Publish' }))
    expect(await screen.findByText(/At least one station needs 10 published words/, undefined, wait)).toBeInTheDocument()
  }, 20000)
})

describe('Admin vocabulary pack detail', () => {
  it('blocks publishing with a printed reason when the checklist fails', async () => {
    mockServer(packRoutes({ checks: { min_station_words: 10, can_publish: false, stations_under_min: 0, empty_stations: 0, below_target: false } }))
    renderApp('/admin/vocabulary/packs/P1')
    expect(await screen.findByRole('button', { name: 'Publish' }, wait)).toBeDisabled()
    expect(screen.getAllByText('At least one station needs 10 words.').length).toBeGreaterThan(0)
  }, 20000)

  it('publishes after listing the warnings', async () => {
    const server = mockServer({ ...packRoutes(), [`PATCH ${A}/packs/P1`]: { body: { data: detail({ status: 'PUBLISHED' }) } } })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/packs/P1')
    await user.click(await screen.findByRole('button', { name: 'Publish' }, wait))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('1 stations have fewer than 5 words.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(server.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ status: 'PUBLISHED' }), wait)
  }, 20000)

  it('moves a station with the menu and with the keyboard handle', async () => {
    const server = mockServer({ ...packRoutes(), [`PUT ${A}/packs/P1/stations/order`]: { body: { data: detail() } } })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/packs/P1')
    await pickMenu(user, 'Actions for Travel', 'Move down')
    await waitFor(() => expect(server.calls.find((c) => c.method === 'PUT')?.body).toEqual({ ids: ['S2', 'S1', 'S3'] }), wait)

    const handle = await screen.findByRole('button', { name: 'Reorder Work' })
    handle.focus()
    await user.keyboard(' ')
    await user.keyboard('{ArrowUp}')
    expect(await screen.findByText('Work moved to position 2 of 3.')).toBeInTheDocument()
    await user.keyboard(' ')
    await waitFor(() => expect(server.calls.filter((c) => c.method === 'PUT').at(-1)?.body).toEqual({ ids: ['S1', 'S3', 'S2'] }), wait)
  }, 20000)

  it('cancels a keyboard reorder with Escape without saving', async () => {
    const server = mockServer(packRoutes())
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/packs/P1')
    const handle = await screen.findByRole('button', { name: 'Reorder Food' }, wait)
    handle.focus()
    await user.keyboard(' ')
    await user.keyboard('{ArrowDown}')
    await user.keyboard('{Escape}')
    expect(await screen.findByText('Reorder cancelled.')).toBeInTheDocument()
    expect(server.calls.some((c) => c.method === 'PUT')).toBe(false)
  }, 20000)

  it('asks for confirmation when learners started the station being removed', async () => {
    const server = mockServer({
      ...packRoutes({ status: 'PUBLISHED', learners_started: 7 }, [station('S1', 'Travel', 12, 7), station('S2', 'Food', 3)]),
      [`DELETE ${A}/stations/S1`]: { status: 204 },
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/packs/P1')
    expect(await screen.findByText(/7 learners have started this pack/, undefined, wait)).toBeInTheDocument()
    await pickMenu(user, 'Actions for Travel', 'Remove from pack')
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('7 learners have started this station.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Remove station' }))
    await waitFor(() => expect(server.calls.find((c) => c.method === 'DELETE')?.path).toBe(`${A}/stations/S1?confirm=1`), wait)
  }, 20000)

  it('adds a new topic as the last station', async () => {
    const server = mockServer({
      ...packRoutes(),
      [`GET ${A}/topics`]: { body: { data: [] } },
      [`POST ${A}/packs/P1/stations`]: { status: 201, body: { data: station('S4', 'Health', 0) } },
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/packs/P1')
    await user.click(await screen.findByRole('button', { name: 'Add topic' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Add topic' })
    await user.click(within(dialog).getByRole('radio', { name: 'New topic' }))
    fireEvent.change(within(dialog).getByLabelText(/^Name \(English\)/), { target: { value: 'Health' } })
    fireEvent.change(within(dialog).getByLabelText(/^Name \(Vietnamese\)/), { target: { value: 'Sức khỏe' } })
    expect(within(dialog).getByLabelText(/^Slug/)).toHaveValue('health')
    await user.click(within(dialog).getByRole('button', { name: 'Add topic' }))
    await waitFor(() => expect(server.calls.find((c) => c.method === 'POST')?.body).toEqual({ topic: { slug: 'health', name: 'Health', name_vi: 'Sức khỏe' } }), wait)
  }, 20000)
})

describe('Admin vocabulary distribute', () => {
  const report = (over: Record<string, unknown> = {}) => ({
    mode: 'rebalance', dry_run: true, applied: false, learners_started: 4, confirm_required: true, words_total: 15, moved_count: 3,
    stations: [{ id: 'S1', title: 'Travel', before: 12, after: 8, change: -4 }, { id: 'S2', title: 'Food', before: 3, after: 7, change: 4 }],
    moved: [{ id: 'W1', word: 'airport', from_station: 'S1', to_station: 'S2' }], ...over,
  })

  it('previews with dry_run and needs the confirmation when learners started', async () => {
    const server = mockServer({
      ...packRoutes({ status: 'PUBLISHED', learners_started: 4, words_count: 15 }, [station('S1', 'Travel', 12, 4), station('S2', 'Food', 3)]),
      [`POST ${A}/packs/P1/distribute`]: (_url: URL, init?: RequestInit) => ({ body: { data: report(JSON.parse(String(init?.body)).dry_run ? {} : { dry_run: false, applied: true }) } }),
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/packs/P1')
    await user.click(await screen.findByRole('button', { name: 'Distribute evenly' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Distribute evenly' })
    expect(await within(dialog).findByText('3 words will move between stations.', undefined, wait)).toBeInTheDocument()
    expect(within(dialog).getByRole('cell', { name: '-4' })).toBeInTheDocument()
    const apply = within(dialog).getByRole('button', { name: 'Apply' })
    expect(apply).toBeDisabled()
    await user.click(within(dialog).getByRole('checkbox', { name: 'I understand this changes steps for 4 learners.' }))
    expect(apply).toBeEnabled()
    await user.click(apply)
    await waitFor(() => {
      const posts = server.calls.filter((c) => c.method === 'POST')
      expect(posts[0].body).toEqual({ mode: 'rebalance', stations: ['S1', 'S2'], dry_run: true })
      expect(posts.at(-1)?.body).toEqual({ mode: 'rebalance', stations: ['S1', 'S2'], confirm: true })
    }, wait)
  }, 20000)

  it('says nothing changes when the stations are already even', async () => {
    mockServer({
      ...packRoutes({ words_count: 15 }, [station('S1', 'Travel', 8), station('S2', 'Food', 7)]),
      [`POST ${A}/packs/P1/distribute`]: { body: { data: report({ moved_count: 0, moved: [], confirm_required: false }) } },
    })
    const user = userEvent.setup()
    renderApp('/admin/vocabulary/packs/P1')
    await user.click(await screen.findByRole('button', { name: 'Distribute evenly' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Distribute evenly' })
    expect(await within(dialog).findByText('Stations are already even. Nothing to change.', undefined, wait)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Apply' })).toBeDisabled()
  }, 20000)
})

describe('Admin vocabulary station words', () => {
  const PAGE = '/admin/vocabulary/packs/P1/stations/S1'
  const newWord = { word: 'airport', part_of_speech: 'noun', vietnamese_meaning: 'sân bay', english_definition: 'a place for planes', example: 'We met at the airport.' }

  it('names the station when a word is already in the pack', async () => {
    mockServer({
      ...packRoutes(),
      [`POST ${A}/stations/S1/words`]: err(409, 'word_in_pack', { station: { id: 'S2', title: 'Food' } }),
    })
    const user = userEvent.setup()
    renderApp(PAGE)
    await user.click(await screen.findByRole('button', { name: 'Create word' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Add a word' })
    expect(within(dialog).queryByLabelText(/^Level/)).toBeNull()
    fireEvent.change(within(dialog).getByLabelText(/^Word/), { target: { value: newWord.word } })
    fireEvent.change(within(dialog).getByLabelText(/^Part of speech/), { target: { value: newWord.part_of_speech } })
    fireEvent.change(within(dialog).getByLabelText(/^Vietnamese meaning/), { target: { value: newWord.vietnamese_meaning } })
    fireEvent.change(within(dialog).getByLabelText(/^English definition/), { target: { value: newWord.english_definition } })
    fireEvent.change(within(dialog).getByLabelText(/^Example 1/), { target: { value: newWord.example } })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText(/already in station "Food" of this pack. Use Move/, undefined, wait)).toBeInTheDocument()
  }, 20000)

  it('words removing from the station and deleting from the bank differently', async () => {
    const server = mockServer({
      ...packRoutes(),
      [`DELETE ${A}/stations/S1/words/S1W1`]: { status: 204 },
      [`DELETE ${A}/words/S1W2`]: { status: 204 },
    })
    const user = userEvent.setup()
    renderApp(PAGE)
    const row = (name: RegExp) => screen.findByRole('row', { name }, wait)
    await user.click(within(await row(/travel1(?!\d)/)).getByRole('button', { name: 'Row actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Remove from this station' }))
    let dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Remove travel1 from this station?')).toBeInTheDocument()
    expect(within(dialog).getByText(/The word stays in the word bank and in other packs/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Remove from station' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'DELETE' && c.path === `${A}/stations/S1/words/S1W1`)).toBe(true), wait)

    await user.click(within(await row(/travel2(?!\d)/)).getByRole('button', { name: 'Row actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete from word bank' }))
    dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(/deletes the word everywhere it is used: Basic words, Other pack/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Delete from word bank' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'DELETE' && c.path === `${A}/words/S1W2`)).toBe(true), wait)
  }, 30000)

  it('moves a word to another station of the pack', async () => {
    const server = mockServer({ ...packRoutes(), [`POST ${A}/stations/S1/words/S1W1/move`]: { status: 204 } })
    const user = userEvent.setup()
    renderApp(PAGE)
    const row = await screen.findByRole('row', { name: /travel1(?!\d)/ }, wait)
    await user.click(within(row).getByRole('button', { name: 'Row actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Move to another station' }))
    const dialog = await screen.findByRole('dialog', { name: 'Move travel1' })
    await user.selectOptions(within(dialog).getByLabelText('Station'), 'S2')
    await user.click(within(dialog).getByRole('button', { name: 'Move word' }))
    await waitFor(() => expect(server.calls.find((c) => c.method === 'POST')?.body).toEqual({ to_station: 'S2' }), wait)
  }, 20000)

  it('adds the selected bank words and reports the skipped ones', async () => {
    const bank = (id: string, w: string, st: { id: string; title: string } | null = null) => ({ ...word(id, w), station: st })
    const server = mockServer({
      ...packRoutes(),
      [`GET ${A}/words`]: { body: { data: [bank('B1', 'harbour'), bank('B2', 'ticket'), bank('B3', 'menu', { id: 'S2', title: 'Food' })], meta: { current_page: 1, per_page: 50, total: 3, last_page: 1 } } },
      [`GET ${A}/groups`]: { body: { data: [type()] } },
      [`POST ${A}/stations/S1/words/bulk`]: { status: 201, body: { data: { created: [{ id: 'B1', word: 'harbour' }], attached: [], skipped: [{ id: 'B2', word: 'ticket', reason: 'already_in_station', message: 'This word is already in the station.' }] } } },
    })
    const user = userEvent.setup()
    renderApp(PAGE)
    await user.click(await screen.findByRole('button', { name: 'Add from word bank' }, wait))
    const dialog = await screen.findByRole('dialog', { name: 'Add from word bank' })
    expect(await within(dialog).findByRole('checkbox', { name: /menu/ }, wait)).toBeDisabled()
    expect(within(dialog).getByText(/Already in station Food/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('checkbox', { name: /harbour/ }))
    await user.click(within(dialog).getByRole('checkbox', { name: /ticket/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Add 2 words' }))
    await waitFor(() => expect(server.calls.find((c) => c.method === 'POST')?.body).toEqual({ word_ids: ['B1', 'B2'] }), wait)
    expect(await screen.findByText('This word is already in the station.', { exact: false }, wait)).toBeInTheDocument()
  }, 20000)
})
