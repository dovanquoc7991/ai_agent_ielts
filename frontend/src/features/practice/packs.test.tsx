import { screen, waitFor } from '@testing-library/react'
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
  it('skips the pack picker and opens the roadmap of the pack practised last', async () => {
    serve(packs([pack('basic'), pack('mid'), pack('top')], 'mid'))
    const { router } = renderApp('/dashboard/practice/vocabulary/ielts')
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/practice/vocabulary/ielts/mid'), wait)
  })

  it('goes by the pack practised last on the server, not by an older cached answer', async () => {
    serve(packs([pack('basic'), pack('advanced')], 'advanced'))
    const { router, queryClient } = renderApp('/dashboard/practice/vocabulary')
    queryClient.setQueryData(['vocab', 'packs', 'ielts'], packs([pack('basic'), pack('advanced')], 'basic'))
    await router.navigate('/dashboard/practice/vocabulary/ielts')
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/practice/vocabulary/ielts/advanced'), wait)
  })

  it('opens the first pack when none was started', async () => {
    serve(packs([pack('only'), pack('other')]))
    const { router } = renderApp('/dashboard/practice/vocabulary/ielts')
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/practice/vocabulary/ielts/only'), wait)
  })

  it('says so when there is no pack, the type is unknown, or the request fails', async () => {
    serve(packs([]))
    const first = renderApp('/dashboard/practice/vocabulary/ielts')
    expect(await screen.findByText('No packs are ready yet', undefined, wait)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Vocabulary' })[0]).toHaveAttribute('href', '/dashboard/practice/vocabulary')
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
