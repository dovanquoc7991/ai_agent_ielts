import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IeltsLevel, RoadmapStage, VocabRoadmap } from '../../../api'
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
const level = (name: IeltsLevel, stages: RoadmapStage[], percent = 0) => ({ level: name, stages, percent, steps_done: 0, steps_total: 0 })
const map: VocabRoadmap = {
  current_level: 'FUNDAMENTAL', percent: 20, steps_done: 0, steps_total: 0,
  levels: [
    level('BASIC', []),
    level('FUNDAMENTAL', [stage('A', 'education-learning', 100, { title: 'Education', title_vi: 'Giáo dục' }), stage('B', 'environment-climate', 45, { title: 'Environment' }), stage('C', 'unheard-of', 0)], 48),
    level('ADVANCED', [stage('X', 'technology-media', 0, { title: 'Technology' })]),
  ],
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
  beforeEach(() => {
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } }, 'GET /api/v1/vocabulary/roadmap': { body: { data: map } } })
  })
  afterEach(() => {
    resetViewport()
    localStorage.clear()
  })
  const open = async (path = '') => {
    const app = renderApp(`/dashboard/practice/vocabulary/ielts${path}`)
    await screen.findByRole('slider', { name: /Level/ }, wait)
    return app
  }

  it('opens the current level: stations are links with number, percentage and status', async () => {
    await open()
    const stations = screen.getByRole('group', { name: 'Stations of the Fundamental level' })
    const links = within(stations).getAllByRole('link')
    expect(links.map((l) => l.getAttribute('aria-label'))).toEqual(['Station 1: Education, 100%, completed', 'Station 2: Environment, 45%, in progress', 'Station 3: Stage C, 0%, not started'])
    // The stations without vocabulary follow; they can be seen but not opened.
    const soon = within(stations).getAllByRole('img')
    expect(soon).toHaveLength(88)
    expect(soon[0]).toHaveAccessibleName('Station 4: Food & Nutrition, coming soon')
    expect(soon[87]).toHaveAccessibleName('Station 91: Unemployment & Job Market Trends, coming soon')
    expect(links[1]).toHaveAttribute('href', '/dashboard/practice/vocabulary/decks/B')
    expect(screen.getByText('48% of the journey, 1 of 3 stations completed')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue: Environment' })).toHaveAttribute('href', '/dashboard/practice/vocabulary/decks/B')
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', 'Fundamental, band 5.0–6.0')
  })

  it('shows Vietnamese station names', async () => {
    localStorage.setItem('locale', 'vi')
    renderApp('/dashboard/practice/vocabulary/ielts')
    expect(await screen.findByRole('link', { name: 'Ga 1: Giáo dục, 100%, hoàn thành' }, wait)).toBeInTheDocument()
  })

  it('changes the level with the keyboard and keeps it in the address; an empty level says so', async () => {
    const { router } = await open()
    const slider = screen.getByRole('slider')
    slider.focus()
    fireEvent.keyDown(slider, { key: 'End' })
    expect(slider).toHaveAttribute('aria-valuenow', '3')
    expect(await screen.findByRole('link', { name: 'Station 1: Technology, 0%, not started' }, wait)).toBeInTheDocument()
    expect(router.state.location.search).toBe('?level=advanced')
    expect(screen.getByRole('link', { name: 'Start: Technology' })).toBeInTheDocument()
    fireEvent.keyDown(slider, { key: 'Home' })
    expect(await screen.findByText('This level is being prepared', undefined, wait)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^(Start|Continue):/ })).toBeNull()
  })

  it('drags the train to the nearest station, or takes a tap on one', async () => {
    const { router } = await open()
    const slider = screen.getByRole('slider')
    // jsdom measures nothing, so the track has its fallback width of 640.
    fireEvent.pointerDown(slider, { clientX: 320, button: 0 })
    fireEvent.pointerMove(slider, { clientX: 560 })
    expect(slider.lastElementChild).toHaveStyle({ transform: 'translateX(560px)' })
    fireEvent.pointerUp(slider, { clientX: 560 })
    await waitFor(() => expect(router.state.location.search).toBe('?level=advanced'), wait)
    fireEvent.pointerDown(slider, { clientX: 60, button: 0 })
    fireEvent.pointerUp(slider, { clientX: 60 })
    await waitFor(() => expect(router.state.location.search).toBe('?level=basic'), wait)
  })

  it('flies to the next level, back to Basic from the last one, at once with reduced motion', async () => {
    setViewport(1280, true)
    const user = userEvent.setup()
    const { router } = await open('?level=fundamental')
    await user.click(screen.getByRole('button', { name: 'Fly to the Advanced level. Band 6.5–8.0, stations: 1' }))
    const first = await screen.findByRole('link', { name: 'Station 1: Technology, 0%, not started' }, wait)
    await waitFor(() => expect(first).toHaveFocus())
    expect(router.state.location.search).toBe('?level=advanced')
    expect(screen.getByRole('button', { name: 'Fly back to the Basic level. Band 3.0–4.5, coming soon' })).toBeInTheDocument()
  })

  it('lands on the last open station of a finished level, not among the waiting ones', async () => {
    setViewport(1280, true)
    const done = { ...map, levels: [map.levels[0], map.levels[1], level('ADVANCED', [stage('X', 'technology-media', 100), stage('Y', 'food-nutrition', 100)], 100)] }
    mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } }, 'GET /api/v1/vocabulary/roadmap': { body: { data: done } } })
    await open('?level=fundamental')
    await userEvent.setup().click(screen.getByRole('button', { name: /^Fly to the Advanced level/ }))
    const last = await screen.findByRole('link', { name: 'Station 2: Stage Y, 100%, completed' }, wait)
    await waitFor(() => expect(last).toHaveFocus())
    expect(document.querySelector('.rm-ontop')?.innerHTML).not.toMatch(/undefined|NaN/)
  })

  it('lands on the next level without reduced motion too', async () => {
    const user = userEvent.setup()
    const { router } = await open('?level=advanced')
    await user.click(screen.getByRole('button', { name: /^Fly back to the Basic level/ }))
    expect(document.querySelector('.rm-plane.is-flying')).not.toBeNull()
    expect(await screen.findByText('This level is being prepared', undefined, wait)).toBeInTheDocument()
    expect(router.state.location.search).toBe('?level=basic')
    expect(document.querySelector('.rm-plane.is-flying')).toBeNull()
  })

  it('follows quick key presses to the last one and never shows the old level again', async () => {
    const { router } = await open('?level=basic')
    const slider = screen.getByRole('slider')
    const seen: (string | null)[] = []
    const observer = new MutationObserver(() => seen.push(slider.getAttribute('aria-valuenow')))
    observer.observe(slider, { attributes: true, attributeFilter: ['aria-valuenow'] })
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    fireEvent.keyDown(slider, { key: 'ArrowLeft', altKey: true })
    await waitFor(() => expect(router.state.location.search).toBe('?level=advanced'), wait)
    await screen.findByRole('link', { name: /^Station 1: Technology/ }, wait)
    observer.disconnect()
    expect(slider).toHaveAttribute('aria-valuenow', '3')
    expect(seen).not.toContain('1')
  })

  it.each([320, 1200])('keeps the stations inside a track %i px wide', async (width) => {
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
