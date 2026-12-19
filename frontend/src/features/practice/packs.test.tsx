import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { VocabPack, VocabPacks } from '../../api'
import { makeUser, mockServer } from '../../test/authHelpers'
import { renderApp } from '../../test/renderApp'

const wait = { timeout: 15000 }
const P = '/api/v1/vocabulary/groups'
const me = { 'GET /api/v1/me': { body: { data: makeUser() } } }

const pack = (slug: string, over: Partial<VocabPack> = {}): VocabPack => ({
  slug, name: `Pack ${slug}`, name_vi: null, description: null, description_vi: null, difficulty: 2, range_label: 'Bands 3.0-4.5', target_words: null, art: null,
  stations_count: 4, words_count: 50, progress: { steps_done: 0, steps_total: 8, percent: 0 }, is_new: false, learners_started: 0, ...over,
})
const packs = (list: VocabPack[], current: string | null = null): VocabPacks => ({ group: { slug: 'ielts', name: 'IELTS', name_vi: 'IELTS Việt' }, current_pack: current, packs: list })
const serve = (data: VocabPacks) => mockServer({ ...me, [`GET ${P}/ielts/packs`]: { body: { data } } })

afterEach(() => localStorage.clear())

describe('PackPickerPage', () => {
  it('lists the packs as one link each with range, difficulty text, counts, progress and chips', async () => {
    serve(packs([
      pack('basic', { name: 'Basic', progress: { steps_done: 0, steps_total: 8, percent: 0 } }),
      pack('mid', { name: 'Middle', difficulty: 3, progress: { steps_done: 3, steps_total: 8, percent: 37 }, is_new: true }),
      pack('top', { name: 'Top', difficulty: 5, progress: { steps_done: 8, steps_total: 8, percent: 100 } }),
    ], 'mid'))
    renderApp('/dashboard/practice/vocabulary/ielts')
    const list = await screen.findByRole('list', { name: 'IELTS' }, wait)
    expect(screen.getByRole('heading', { level: 1, name: 'IELTS' })).toBeInTheDocument()
    const links = within(list).getAllByRole('link')
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/dashboard/practice/vocabulary/ielts/basic', '/dashboard/practice/vocabulary/ielts/mid', '/dashboard/practice/vocabulary/ielts/top'])
    expect(links[0]).toHaveAccessibleName('Basic Bands 3.0-4.5 Not started 0%')
    expect(links[0]).toHaveAccessibleDescription('50 words, 4 stations')
    expect(links[1]).toHaveAccessibleName('Middle Bands 3.0-4.5 Continue 37%')
    expect(within(links[1]).getByText('New')).toBeInTheDocument()
    expect(within(links[1]).getByText('Intermediate')).toBeInTheDocument()
    expect(within(links[2]).getByText('Completed')).toBeInTheDocument()
    expect(within(links[2]).getByText('Advanced')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue: Middle' })).toHaveAttribute('href', '/dashboard/practice/vocabulary/ielts/mid')
    expect(screen.getByRole('link', { name: 'Vocabulary' })).toHaveAttribute('href', '/dashboard/practice/vocabulary')
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus())
  })

  it('always shows the picker, even with a single pack, and no Continue button when none was started', async () => {
    serve(packs([pack('only', { name: 'Only' })]))
    const { router } = renderApp('/dashboard/practice/vocabulary/ielts')
    expect(await screen.findByRole('link', { name: /^Only/ }, wait)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard/practice/vocabulary/ielts')
    expect(screen.queryByRole('link', { name: /^Continue:/ })).toBeNull()
  })

  it('shows Vietnamese names, falling back to English when there is none', async () => {
    localStorage.setItem('locale', 'vi')
    serve(packs([pack('a', { name: 'Alpha', name_vi: 'Gói Alpha' }), pack('b', { name: 'Beta' })]))
    renderApp('/dashboard/practice/vocabulary/ielts')
    expect(await screen.findByRole('link', { name: /^Gói Alpha/ }, wait)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Beta/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'IELTS Việt' })).toBeInTheDocument()
    expect(screen.getAllByText('Sơ cấp').length).toBe(2)
  })

  it('says so when there is no pack, the type is unknown, or the request fails', async () => {
    serve(packs([]))
    const first = renderApp('/dashboard/practice/vocabulary/ielts')
    expect(await screen.findByText('No packs are ready yet', undefined, wait)).toBeInTheDocument()
    first.unmount()
    mockServer({ ...me })
    const second = renderApp('/dashboard/practice/vocabulary/nope')
    expect(await screen.findByText('This vocabulary group was not found.', undefined, wait)).toBeInTheDocument()
    second.unmount()
    mockServer({ ...me, [`GET ${P}/ielts/packs`]: { status: 500, body: { message: 'boom', code: 'server_error' } } })
    renderApp('/dashboard/practice/vocabulary/ielts')
    expect(await screen.findByRole('button', { name: 'Try again' }, wait)).toBeInTheDocument()
  })
})

describe('old IELTS link', () => {
  it('sends ?level= to the pack of that name', async () => {
    serve(packs([pack('basic'), pack('advanced')], 'basic'))
    const { router } = renderApp('/dashboard/practice/vocabulary/ielts?level=advanced')
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/practice/vocabulary/ielts/advanced'), wait)
    expect(router.state.location.search).toBe('')
  })

  it('sends an unknown level to the pack practised last, else the first one', async () => {
    serve(packs([pack('basic'), pack('advanced')], 'advanced'))
    const first = renderApp('/dashboard/practice/vocabulary/ielts?level=weird')
    await waitFor(() => expect(first.router.state.location.pathname).toBe('/dashboard/practice/vocabulary/ielts/advanced'), wait)
    first.unmount()
    serve(packs([pack('basic'), pack('advanced')], null))
    const second = renderApp('/dashboard/practice/vocabulary/ielts?level=weird')
    await waitFor(() => expect(second.router.state.location.pathname).toBe('/dashboard/practice/vocabulary/ielts/basic'), wait)
  })
})
