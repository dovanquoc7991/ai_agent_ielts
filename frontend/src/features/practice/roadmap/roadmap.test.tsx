import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoadmapStage, VocabJourney } from '../../../api'
import { makeUser, mockServer } from '../../../test/authHelpers'
import { resetViewport, setViewport } from '../../../test/helpers'
import { renderApp } from '../../../test/renderApp'
import { paint } from './draw'
import { buildingOf, buildingStyles, sceneOf, themeOf, THEMES, TOPICS } from './stationScene'
import { stopsOf, UPCOMING_NAMES } from './upcoming'
import { alongTrack, pathOf, trackLayout } from './trackPath'

const wait = { timeout: 15000 }

const stage = (id: string, topic: string | null, percent: number, over: Partial<RoadmapStage> = {}): RoadmapStage => ({
  id, title: `Stage ${id}`, title_vi: null, description: null, kind: 'SYSTEM', topic, level: null, word_count: 40, cover_url: null, created_at: '',
  steps_done: 0, steps_total: 6, percent, status: percent === 100 ? 'COMPLETED' : percent ? 'IN_PROGRESS' : 'NOT_STARTED', ...over,
})
const NAMES: Record<string, [string, string | null]> = { basic: ['Basic', '3.0–4.5'], fundamental: ['Fundamental', '5.0–6.0'], advanced: ['Advanced', '6.5–8.0'] }
/** The journey of a pack; `slugs` are the packs of its type (IELTS: the three levels). */
const journey = (slug: string, type = 'ielts', slugs = ['basic', 'fundamental', 'advanced']): VocabJourney => {
  const [name, range] = NAMES[slug] ?? [slug === 'core' ? 'Core' : slug.toUpperCase(), null]
  const stations: Record<string, RoadmapStage[]> = {
    fundamental: [stage('A', 'education-learning', 100, { title: 'Education', title_vi: 'Giáo dục' }), stage('B', 'environment-climate', 45, { title: 'Environment' }), stage('C', 'unheard-of', 0)],
    advanced: [stage('X', 'technology-media', 0, { title: 'Technology' })],
    basic: [],
  }
  return {
    group: { slug: type, name: type.toUpperCase(), name_vi: null },
    pack: { slug, name, name_vi: null, description: null, description_vi: null, difficulty: 2, range_label: range, target_words: null, art: null, stations_count: 3, words_count: 120, progress: { steps_done: 0, steps_total: 0, percent: slug === 'fundamental' ? 48 : 0 }, is_new: false, learners_started: 0 },
    packs: slugs.map((s) => ({ slug: s, name: NAMES[s]?.[0] ?? s.toUpperCase(), name_vi: null, range_label: NAMES[s]?.[1] ?? null, percent: 0 })),
    stations: stations[slug] ?? [stage('S1', 'education-learning', 0, { title: 'One' }), stage('S2', 'work-career', 0, { title: 'Two' }), stage('S3', 'health-lifestyle', 0, { title: 'Three' })],
    current_station: null,
  }
}

describe('drawing data', () => {
  it('gives each of the 100 stations its own building at every level, by day and by night', () => {
    for (const night of [false, true]) {
      const all = [0, 1, 2].flatMap((l) => THEMES.map((_, i) => buildingOf(i, l, night)))
      expect(new Set(all).size).toBe(300)
      expect(all.join('')).not.toMatch(/undefined|NaN/)
    }
  })

  it('draws its own scene for each of the 100 topics', () => {
    expect(TOPICS).toHaveLength(100)
    expect(Object.keys(UPCOMING_NAMES)).toEqual(TOPICS.slice(12))
    for (const night of [false, true]) {
      const all = TOPICS.map((topic) => sceneOf(themeOf(topic)).art(night))
      expect(new Set(all).size).toBe(100)
      expect(all.join('')).not.toMatch(/undefined|NaN/)
    }
  })

  it('writes whole paths and only colours that the night version can darken', () => {
    const size: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, Q: 4, T: 2, C: 6, S: 4, Z: 0 }
    const drawings = THEMES.flatMap((_, i) => [0, 1, 2].map((l) => buildingOf(i, l, false))).concat(TOPICS.map((topic) => sceneOf(themeOf(topic)).art(false))).join('')
    const broken = [...drawings.matchAll(/ d="([^"]*)"/g)].filter(([, d]) =>
      [...d.matchAll(/([a-z])([^a-z]*)/gi)].some(([, command, rest]) => {
        // An arc is checked set by set: its two flags may be written without a space after them.
        if (command.toUpperCase() === 'A') return !rest || rest.replace(/[\d.]+ [\d.]+ [\d.]+ [01] ?[01] ?-?[\d.]+[ ]?-?[\d.]+ ?/g, '') !== ''
        const count = (rest.match(/-?(?:\d*\.\d+|\d+)/g) ?? []).length
        const need = size[command.toUpperCase()]
        return need === undefined || (need === 0 ? count > 0 : count === 0 || count % need > 0)
      }),
    )
    expect(broken.map(([, d]) => d)).toEqual([])
    const colours = [...drawings.matchAll(/(?:fill|stroke)="([^"]*)"/g)].map(([, colour]) => colour)
    expect(colours.filter((colour) => !/^(#fff|#[\dA-Fa-f]{6}|rgb\([\d,]+\)|none|url\(#rm-\w+\))$/.test(colour))).toEqual([])
  })

  it('finds the theme of a topic and never repeats a building within a level', () => {
    // The topics are in the order of the themes, so each station gets the building made for it.
    expect(new Set(TOPICS).size).toBe(100)
    expect(buildingStyles(TOPICS.map(themeOf))).toEqual(TOPICS.map((_, i) => i))
    const first = ['education-learning', 'work-career', 'environment-climate', 'health-lifestyle', 'technology-media', 'society-family', 'government-law', 'economy-consumerism', 'cities-housing', 'transport-travel', 'culture-arts', 'science-research']
    expect(TOPICS.slice(0, 12)).toEqual(first)
    expect([12, 46, 77, 99].map((i) => TOPICS[i])).toEqual(['food-nutrition', 'beauty-personal-appearance', 'artificial-intelligence-robotics', 'unemployment-job-market-trends'])
    expect(themeOf('something-new')).toBeNull()
    expect(themeOf('constructor')).toBeNull()
    expect(themeOf(null)).toBeNull()
    const styles = buildingStyles(['health', 'health', null, 'education'])
    expect(styles[0]).toBe(3)
    expect(styles[3]).toBe(0)
    expect(new Set(styles).size).toBe(4)
  })

  it('keeps lamps and progress colours at night and darkens the rest', () => {
    expect(paint('#FAC775 #fff #EAF3DE', true)).toBe('#FAC775 rgb(168,172,190) rgb(20,34,50)')
    expect(paint('#fff', false)).toBe('#fff')
  })
})

describe('stopsOf', () => {
  it('drops a waiting station once its topic has words', () => {
    const stops = stopsOf([stage('F', 'food-nutrition', 20)])
    expect(stops).toHaveLength(88)
    expect(stops.filter((s) => s.topic === 'food-nutrition').map((s) => s.status)).toEqual(['IN_PROGRESS'])
    expect(stops[1]).toMatchObject({ topic: 'agriculture-farming', status: 'SOON' })
  })
})

describe('trackPath', () => {
  it('joins every station without gaps, for any number of them', () => {
    for (const count of [1, 3, 12, 30]) {
      const { stations, stretches, height } = trackLayout(count)
      expect(stretches).toHaveLength(count)
      stretches.forEach((curves, i) => {
        expect(curves[0][0]).toEqual([stations[i].x, stations[i].y])
        const end = curves[curves.length - 1][3]
        expect(end).toEqual(stations[i + 1] ? [stations[i + 1].x, stations[i + 1].y] : [320, height])
      })
      expect(stations.every((s) => s.x > 114 && s.x < 526)).toBe(true)
    }
  })

  it('finds points along the track', () => {
    const line = [[[0, 0], [10, 0], [20, 0], [30, 0]]] as Parameters<typeof alongTrack>[0]
    expect(alongTrack(line, 0.5)).toMatchObject({ y: 0, angle: 0 })
    expect(alongTrack(line, 0.5).x).toBeCloseTo(15, 1)
    expect(pathOf(line)).toBe('M0 0C10 0 20 0 30 0')
  })
})

describe('RoadmapPage', () => {
  const J = '/api/v1/vocabulary/groups/ielts/packs'
  beforeEach(() => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      ...Object.fromEntries(['basic', 'fundamental', 'advanced'].map((slug) => [`GET ${J}/${slug}/journey`, { body: { data: journey(slug) } }])),
    })
  })
  afterEach(() => {
    resetViewport()
    localStorage.clear()
  })
  const open = async (slug = 'fundamental') => {
    const app = renderApp(`/dashboard/practice/vocabulary/ielts/${slug}`)
    await screen.findByRole('slider', { name: /pack/i }, wait)
    return app
  }

  it('opens the pack: stations are links with number, words, percentage and status', async () => {
    await open()
    expect(screen.getByRole('heading', { level: 1, name: 'Fundamental' })).toBeInTheDocument()
    const stations = screen.getByRole('group', { name: 'Stations of Fundamental' })
    const links = within(stations).getAllByRole('link')
    expect(links.map((l) => l.getAttribute('aria-label'))).toEqual(['Station 1: Education, 40 words, 100%, completed', 'Station 2: Environment, 40 words, 45%, in progress', 'Station 3: Stage C, 40 words, 0%, not started'])
    // IELTS stations without vocabulary follow; they can be seen but not opened.
    const soon = within(stations).getAllByRole('img')
    expect(soon).toHaveLength(88)
    expect(soon[0]).toHaveAccessibleName('Station 4: Food & Nutrition, coming soon')
    expect(links[1]).toHaveAttribute('href', '/dashboard/practice/vocabulary/decks/B')
    expect(screen.getByText('48% of the journey, 1 of 3 stations completed')).toBeInTheDocument()
    expect(screen.getByText('5.0–6.0 · 120 words')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue: Environment' })).toHaveAttribute('href', '/dashboard/practice/vocabulary/decks/B')
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', 'Fundamental, 5.0–6.0')
    expect(screen.getByRole('link', { name: 'Back to packs' })).toHaveAttribute('href', '/dashboard/practice/vocabulary/ielts')
  })

  it('shows Vietnamese station names', async () => {
    localStorage.setItem('locale', 'vi')
    renderApp('/dashboard/practice/vocabulary/ielts/fundamental')
    expect(await screen.findByRole('link', { name: 'Ga 1: Giáo dục, 40 từ, 100%, hoàn thành' }, wait)).toBeInTheDocument()
  })

  it('changes the pack with the keyboard and keeps it in the address', async () => {
    const { router } = await open()
    const slider = screen.getByRole('slider')
    slider.focus()
    fireEvent.keyDown(slider, { key: 'End' })
    expect(slider).toHaveAttribute('aria-valuenow', '3')
    expect(await screen.findByRole('link', { name: 'Station 1: Technology, 40 words, 0%, not started' }, wait)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard/practice/vocabulary/ielts/advanced')
    expect(screen.getByRole('link', { name: 'Start: Technology' })).toBeInTheDocument()
  })

  it('drags the train to the nearest stop', async () => {
    const { router } = await open()
    const slider = screen.getByRole('slider')
    // jsdom measures nothing, so the track has its fallback width of 640.
    fireEvent.pointerDown(slider, { clientX: 320, button: 0 })
    fireEvent.pointerMove(slider, { clientX: 560 })
    expect(slider.lastElementChild).toHaveStyle({ transform: 'translateX(560px)' })
    fireEvent.pointerUp(slider, { clientX: 560 })
    await waitFor(() => expect(router.state.location.pathname).toMatch(/\/advanced$/), wait)
  })

  it('flies to the next pack, back to the first from the last, at once with reduced motion', async () => {
    setViewport(1280, true)
    const user = userEvent.setup()
    const { router } = await open()
    await user.click(screen.getByRole('button', { name: 'Fly to Advanced. 6.5–8.0' }))
    const first = await screen.findByRole('link', { name: /^Station 1: Technology/ }, wait)
    await waitFor(() => expect(first).toHaveFocus())
    expect(router.state.location.pathname).toBe('/dashboard/practice/vocabulary/ielts/advanced')
    expect(screen.getByRole('button', { name: 'Fly back to Basic. 3.0–4.5' })).toBeInTheDocument()
  })

  it('lands on the pack without reduced motion too', async () => {
    const user = userEvent.setup()
    const { router } = await open('advanced')
    await user.click(screen.getByRole('button', { name: /^Fly back to Basic/ }))
    expect(document.querySelector('.rm-plane.is-flying')).not.toBeNull()
    expect(await screen.findByText('This pack is being prepared', undefined, wait)).toBeInTheDocument()
    expect(router.state.location.pathname).toMatch(/\/basic$/)
  })

  it('has no strip and no travel button for a single pack, and no waiting stations outside IELTS', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/vocabulary/groups/toeic/packs/core/journey': { body: { data: journey('core', 'toeic', ['core']) } },
    })
    renderApp('/dashboard/practice/vocabulary/toeic/core')
    const stations = await screen.findByRole('group', { name: 'Stations of Core' }, wait)
    expect(within(stations).getAllByRole('link')).toHaveLength(3)
    expect(within(stations).queryAllByRole('img')).toHaveLength(0)
    expect(screen.queryByRole('slider')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Fly/ })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Packs' })).toBeNull()
  })

  it('uses previous and next links for more packs than the strip can hold', async () => {
    const slugs = ['p1', 'p2', 'p3', 'p4', 'p5']
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/vocabulary/groups/toeic/packs/p1/journey': { body: { data: journey('p1', 'toeic', slugs) } },
      'GET /api/v1/vocabulary/groups/toeic/packs/p3/journey': { body: { data: journey('p3', 'toeic', slugs) } },
    })
    renderApp('/dashboard/practice/vocabulary/toeic/p3')
    const nav = await screen.findByRole('navigation', { name: 'Packs' }, wait)
    expect(screen.queryByRole('slider')).toBeNull()
    expect(within(nav).getByRole('link', { name: 'Previous pack: P2' })).toHaveAttribute('href', '/dashboard/practice/vocabulary/toeic/p2')
    expect(within(nav).getByRole('link', { name: 'All packs' })).toHaveAttribute('href', '/dashboard/practice/vocabulary/toeic')
    expect(within(nav).getByRole('link', { name: 'Next pack: P4' })).toBeInTheDocument()
  })

  it('says so when the pack is not found', async () => {
    renderApp('/dashboard/practice/vocabulary/ielts/nope')
    expect(await screen.findByText('This pack was not found.', undefined, wait)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Back to packs' }).length).toBeGreaterThan(0)
  })

  it('shows the empty state for a pack without stations', async () => {
    mockServer({
      'GET /api/v1/me': { body: { data: makeUser() } },
      'GET /api/v1/vocabulary/groups/toeic/packs/core/journey': { body: { data: { ...journey('core', 'toeic', ['core']), stations: [] } } },
    })
    renderApp('/dashboard/practice/vocabulary/toeic/core')
    expect(await screen.findByText('This pack is being prepared', undefined, wait)).toBeInTheDocument()
  })

  it.each([320, 1200])('keeps the stops inside a track %i px wide', async (width) => {
    const spy = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(width)
    await open()
    const names = [...screen.getByRole('slider').querySelectorAll('.rm-levels__name')].map((n) => Number(n.getAttribute('x')))
    expect(names).toEqual([52, width / 2, width - 52])
    expect(document.querySelector('.rm-map')?.classList.contains('is-compact')).toBe(width < 520)
    spy.mockRestore()
  })

  it('has petals by day and fireflies by night, never both', async () => {
    await open()
    expect(document.querySelector('.rm-petal')).not.toBeNull()
    expect(document.querySelector('.rm-firefly, .rm-shooting')).toBeNull()
  })

  it('shows the night version in the dark theme', async () => {
    localStorage.setItem('theme', 'dark')
    await open()
    expect(document.querySelector('.rm-map.is-night')).not.toBeNull()
    expect(document.querySelector('.rm-firefly')).not.toBeNull()
    expect(document.querySelector('.rm-petal, .rm-butterfly')).toBeNull()
  })
})
