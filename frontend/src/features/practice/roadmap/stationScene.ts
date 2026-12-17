import { dot, line, place, rect, shape } from './draw'
import { stationBuilding } from './stationBuilding'
import { stationHouse } from './stationHouse'
import { CULTURE_AND_LEARNING } from './stations/culture'
import { LIVING_TOGETHER } from './stations/living'
import type { StationDrawing } from './stations/parts'
import { PEOPLE_AND_MONEY } from './stations/people'
import { CITIES_AND_PLANET } from './stations/planet'

/** Stations 13 to 100, by topic slug. */
const STATIONS: Record<string, StationDrawing> = { ...PEOPLE_AND_MONEY, ...LIVING_TOGETHER, ...CITIES_AND_PLANET, ...CULTURE_AND_LEARNING }
const HOUSES = Object.values(STATIONS).map((station) => station.house)

const FIRST_THEMES = ['education', 'work', 'environment', 'health', 'technology', 'society', 'law', 'economy', 'city', 'transport', 'arts', 'science'] as const
type FirstTheme = (typeof FIRST_THEMES)[number]

/** Every station theme: the first twelve, then the topic slugs of the others. The order is also the order of the building styles. */
export const THEMES: readonly string[] = [...FIRST_THEMES, ...Object.keys(STATIONS)]

function litWindows(night: boolean, x: number, y: number, c: number, r: number, f = '#FAC775') {
  let h = ''
  for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) h += rect(x + j * 9, y + i * 11, 5, 6, night ? (i * 3 + j * 5) % 4 ? '#FAC775' : '#5F5E5A' : f)
  return h
}

/** What stands around the station building, by theme. Same box as the building: about 240 wide, on y = 40. */
const SCENES: Record<FirstTheme, { sky: string; art: (night: boolean) => string }> = {
  education: {
    sky: '#E6F1FB',
    art: () => rect(-112, 28, 50, 12, '#185FA5', 2) + rect(-108, 16, 44, 12, '#D85A30', 2) + rect(-110, 4, 46, 12, '#1D9E75', 2) + rect(-104, 7, 38, 6, '#fff') + shape('M-87-28L-60-17-87-6-114-17Z', '#042C53') + line('M-66-15v14', '#EF9F27', 2) + place(88, 0, shape('M-8-44L0-62 8-44Z', '#F5C4B3') + rect(-8, -44, 16, 66, '#EF9F27') + rect(-8, 22, 16, 5, '#B4B2A9') + rect(-8, 27, 16, 13, '#ED93B1', 3) + shape('M-3-55L0-62 3-55Z', '#2C2C2C'))
  },
  work: {
    sky: '#F1EFE8',
    art: (night) => rect(-112, -42, 32, 82, '#378ADD') + litWindows(night, -107, -36, 3, 6, '#E6F1FB') + rect(-78, -14, 20, 54, '#85B7EB') + litWindows(night, -75, -8, 2, 4, '#fff') + line('M82 8v-9h18v9', '#4A1B0C', 4) + rect(66, 8, 50, 32, '#854F0B', 4) + rect(66, 20, 50, 4, '#633806') + rect(87, 18, 8, 8, '#FAC775', 1)
  },
  environment: {
    sky: '#E1F5EE',
    art: () => dot(78, -52, 14, '#FAC775') + line('M-92 40V-42', '#fff', 5) + line('M-92-42V-72M-92-42L-118-28M-92-42L-66-28', '#fff', 5) + dot(-92, -42, 4, '#5F5E5A') + shape('M62 34L72 8H116L106 34Z', '#185FA5') + line('M68 21H111M86 8L78 34M101 8L93 34', '#85B7EB', 1.5) + line('M84 34v6', '#5F5E5A', 3)
  },
  health: {
    sky: '#FBEAF0',
    art: () => rect(-114, -18, 54, 58, '#fff') + rect(-114, -24, 54, 7, '#E24B4A') + shape('M-92-8h10v9h9v10h-9v9h-10v-9h-9V1h9Z', '#E24B4A') + rect(-93, 26, 12, 14, '#85B7EB') + shape('M90 40C64 40 62 4 80 4q7 0 10 5 3-5 10-5c18 0 16 36-10 36Z', '#E24B4A') + line('M90 8q0-10 6-14', '#633806', 3) + shape('M94-2q10-10 18-4-8 10-18 4Z', '#639922')
  },
  technology: {
    sky: '#EEEDFE',
    art: () => line('M-88 40L-80-40-72 40M-85 14h10M-83-8h6', '#534AB7', 3) + dot(-80, -44, 4, '#E24B4A') + line('M-94-56q-8 12 0 24M-66-56q8 12 0 24M-104-62q-12 18 0 36M-56-62q12 18 0 36', '#7F77DD', 2.5) + rect(70, -22, 38, 62, '#26215C', 6) + rect(74, -15, 30, 44, '#AFA9EC', 2) + dot(89, 34, 2.5, '#fff') + shape('M83-3l14 10-14 10Z', '#fff')
  },
  society: {
    sky: '#FAEECF',
    art: (night) => shape('M-118 2L-86-26-54 2Z', '#993C1D') + rect(-110, 2, 48, 38, night ? '#BA7517' : '#FAC775') + rect(-92, 18, 12, 22, '#854F0B') + rect(-106, 10, 10, 10, night ? '#FAC775' : '#E6F1FB') + rect(-76, 10, 10, 10, night ? '#FAC775' : '#E6F1FB') + place(4, 0, dot(72, 6, 7, '#F0997B') + shape('M62 40V24q0-9 10-9t10 9V40Z', '#185FA5') + dot(98, 4, 7, '#F5C4B3') + shape('M88 40V22q0-9 10-9t10 9V40Z', '#D4537E') + dot(85, 20, 5, '#F5C4B3') + shape('M78 40V32q0-6 7-6t7 6v8Z', '#1D9E75') + shape('M85-10c-12-8-8-18-2-18l2 3 2-3c8 0 10 10-2 18Z', '#E24B4A'))
  },
  law: {
    sky: '#E6F1FB',
    art: () => shape('M-120-8L-86-30-52-8Z', '#B4B2A9') + rect(-116, -8, 60, 6, '#888780') + [-112, -98, -84, -70].map((x) => rect(x, -2, 8, 34, '#fff')).join('') + rect(-118, 32, 64, 8, '#888780') + line('M90 40V-26M68-18H112', '#BA7517', 4) + line('M68-18l-9 24h18ZM112-18l-9 24h18Z', '#BA7517', 1.5) + shape('M57 6h22q-4 9-11 9t-11-9ZM101 6h22q-4 9-11 9t-11-9Z', '#EF9F27') + rect(78, 36, 24, 4, '#854F0B')
  },
  economy: {
    sky: '#FAEEDA',
    art: (night) => rect(-114, 0, 54, 40, '#fff') + rect(-108, 12, 20, 16, night ? '#FAC775' : '#85B7EB') + rect(-82, 12, 14, 28, '#854F0B') + [0, 1, 2, 3, 4].map((i) => shape('M' + (-118 + i * 12.4) + '-12h12.4v14q-6 7-12.4 0Z', i % 2 ? '#fff' : '#D85A30')).join('') + [0, 1, 2, 3].map((i) => rect(64, 33 - i * 8, 24, 7, '#EF9F27', 3)).join('') + [0, 1].map((i) => rect(92, 33 - i * 8, 24, 7, '#FAC775', 3)).join('') + line('M64-6l16-14 10 8 20-24M100-38l11 1 0 11', night ? '#1D9E75' : '#0F6E56', 4)
  },
  city: {
    sky: '#E6F1FB',
    art: (night) => rect(-116, -30, 26, 70, '#7F77DD') + litWindows(night, -112, -24, 2, 5) + rect(-88, -56, 24, 96, '#534AB7') + litWindows(night, -84, -50, 2, 8) + rect(62, -18, 24, 58, '#D4537E') + litWindows(night, 65, -12, 2, 4) + rect(88, -46, 26, 86, '#993556') + litWindows(night, 92, -40, 2, 7) + line('M101-46V-64', '#5F5E5A', 2)
  },
  transport: {
    sky: '#FAECE7',
    art: () => dot(-86, -30, 24, '#D85A30') + shape('M-86-54c-10 8-10 40 0 48 10-8 10-40 0-48Z', '#FAC775') + line('M-98-9l5 15M-74-9l-5 15', '#633806', 1.5) + rect(-95, 6, 18, 12, '#854F0B', 2) + place(78, -46, shape('M-26 4L22-4q10 0 8 5L-22 12Z', '#fff') + shape('M-4 2L-14-14h7L12 0ZM-24 4L-30-6h6l6 8ZM-2 8L-10 22h7L14 4Z', '#378ADD'), .9) + line('M82 6v-10h18v10', '#5F5E5A', 3) + rect(68, 6, 46, 34, '#1D9E75', 5) + rect(77, 6, 4, 34, '#085041') + rect(101, 6, 4, 34, '#085041')
  },
  arts: {
    sky: '#FAEEDA',
    art: () => shape('M-88-26c-22 0-32 16-30 32 2 14 18 12 20 4s12-6 12 4 10 12 18 4c18-18 4-44-20-44Z', '#FAC775') + dot(-104, 0, 5, '#E24B4A') + dot(-96, -13, 5, '#378ADD') + dot(-81, -14, 5, '#1D9E75') + dot(-72, -2, 5, '#7F77DD') + line('M-88 24v16', '#854F0B', 3) + line('M74 40L90-26 106 40M90-26V34', '#854F0B', 3) + rect(64, -20, 52, 40, '#fff') + rect(68, -16, 44, 32, '#85B7EB') + shape('M68 16L82-2 94 10 102 2 112 12v4Z', '#639922') + dot(102, -8, 4, '#FAC775')
  },
  science: {
    sky: '#E1F5EE',
    art: () => rect(-112, 6, 50, 34, '#B4B2A9') + shape('M-114 6a27 27 0 0154 0Z', '#534AB7') + shape('M-90-18L-70-44-62-38-80-12Z', '#26215C') + rect(-92, 20, 10, 20, '#5F5E5A') + shape('M82-18h16v22l18 30q2 6-5 6H69q-7 0-5-6l18-30Z', '#fff') + shape('M75 16h30l10 18q1 4-4 4H69q-5 0-4-4Z', '#1D9E75') + rect(78, -22, 24, 5, '#888780', 2) + place(84, -42, dot(0, 0, 4, '#E24B4A') + '<ellipse rx="18" ry="6" fill="none" stroke="#534AB7" stroke-width="2"/><ellipse rx="18" ry="6" fill="none" stroke="#534AB7" stroke-width="2" transform="rotate(60)"/>')
  }
}

/** A topic without its own scene yet: the outline of a picture, to be replaced by a drawing. */
const PLACEHOLDER: (typeof SCENES)[FirstTheme] = {
  sky: '#E6F1FB',
  art: () => shape('M-118 40L-92-6-66 40Z', '#B4B2A9') + shape('M62 40L88 2 114 40Z', '#B4B2A9') + dot(88, -42, 12, '#D3D1C7') + dot(-92, -40, 8, '#D3D1C7'),
}

export const sceneOf = (theme: string | null) => (theme ? (STATIONS[theme] ?? SCENES[theme as FirstTheme]) : PLACEHOLDER)

/** The building of style `style` (its place in THEMES) at a level, 0 to 2. */
export const buildingOf = (style: number, level: number, night: boolean) =>
  style < FIRST_THEMES.length ? stationBuilding(style, level, night) : stationHouse(HOUSES[style - FIRST_THEMES.length], level, night)

/** The first twelve topics; a later topic finds its drawing in `stations/` by its own slug. */
const TOPIC_THEMES: Record<string, FirstTheme> = {
  'education-learning': 'education',
  'work-career': 'work',
  'environment-climate': 'environment',
  'health-lifestyle': 'health',
  'technology-media': 'technology',
  'society-family': 'society',
  'government-law': 'law',
  'economy-consumerism': 'economy',
  'cities-housing': 'city',
  'transport-travel': 'transport',
  'culture-arts': 'arts',
  'science-research': 'science',
}

/** The topic slug of each station, 1 to 100, in the order of THEMES. */
export const TOPICS: readonly string[] = [...Object.keys(TOPIC_THEMES), ...Object.keys(STATIONS)]

export const themeOf = (topic: string | null): string | null => (topic === null ? null : (THEMES[TOPICS.indexOf(topic)] ?? null))

/** Building style (place in THEMES) of each station: the one of its theme, else the next free one, so that no two of a level look alike. */
export function buildingStyles(themes: (string | null)[]): number[] {
  const used = new Set<number>()
  const own = themes.map((theme) => {
    const i = theme ? THEMES.indexOf(theme) : -1
    if (i < 0 || used.has(i)) return -1
    used.add(i)
    return i
  })
  return own.map((style, n) => {
    if (style >= 0) return style
    const free = THEMES.findIndex((_, i) => !used.has(i))
    if (free < 0) return n % THEMES.length // more stations than styles
    used.add(free)
    return free
  })
}
