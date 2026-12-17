import { dot, line, place, rect, shape } from '../draw'

/*
 * Things that stand beside more than one station. Everything is drawn around x = 0 with its foot on y = 0, so a scene only
 * says where it goes.
 */

/** Wall, roof and trim colour, then which roof, body, windows and roof ornament of stationHouse.ts. */
export type House = [wall: string, roof: string, trim: string, roofShape: number, body: number, pane: number, ornament: number]

export interface StationDrawing {
  sky: string
  house: House
  /** What stands around the building, in the same box: about 240 wide, on y = 40. */
  art: (night: boolean) => string
}

type Art = string | ((night: boolean) => string)
const draw = (art: Art, night: boolean) => (typeof art === 'string' ? art : art(night))

/**
 * A station with one thing left and one right of the building, each about 52 wide, and maybe something in the sky (centred
 * above the building).
 */
export const station = (sky: string, house: House, left: Art, right: Art, above: Art = ''): StationDrawing => ({
  sky,
  house,
  art: (night) => place(0, -72, draw(above, night)) + place(-87, 40, draw(left, night)) + place(88, 40, draw(right, night)),
})

export const PALE = '#F5C4B3'
export const TAN = '#D9A07A'
export const DARK = '#8D5A3B'

export const ring = (x: number, y: number, r: number, stroke: string, w = 2, fill = 'none') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`
export const oval = (x: number, y: number, rx: number, ry: number, fill: string) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"/>`
export const turn = (angle: number, art: string) => `<g transform="rotate(${angle})">${art}</g>`
/** The colour of a small window: lit at night. */
export const pane = (night: boolean, day = '#B5D4F4') => (night ? '#FAC775' : day)

/** Someone seen from the front, 40 high. */
export const person = (x: number, top: string, skin = PALE, k = 1, hair = '#633806') =>
  place(x, 0, rect(-6, -8, 5, 8, '#26215C') + rect(1, -8, 5, 8, '#26215C') + shape('M-9-7V-17q0-9 9-9t9 9v10Z', top) + dot(0, -32, 7, skin) + shape('M-7.5-32a7.5 7.5 0 0115 0q-3-4-7.5-4t-7.5 4Z', hair), k)

export const tree = (x: number, k = 1, leaf = '#639922') => place(x, 0, line('M0 0V-24M0-14l8-8', '#633806', 4) + dot(-9, -30, 11, leaf) + dot(9, -31, 12, leaf) + dot(0, -42, 13, leaf), k)
export const palm = (x: number, k = 1) => place(x, 0, line('M0 0Q-2-24 5-46', '#BA7517', 5) + line('M5-46q-14-12-24 0M5-46q-6-16-20-14M5-46q12-12 22 2M5-46q6-16 19-11M5-46q-10 2-12 14', '#3B6D11', 4), k)
export const bush = (x: number, leaf = '#639922') => dot(x - 7, -5, 7, leaf) + dot(x + 7, -5, 7, leaf) + dot(x, -9, 8, leaf)
export const heart = (x: number, y: number, k = 1, fill = '#E24B4A') => place(x, y, shape('M0 8C-14-1-9-11-3-10Q0-9 0-6 0-9 3-10C9-11 14-1 0 8Z', fill), k)
export const star = (x: number, y: number, k = 1, fill = '#FAC775') => place(x, y, shape('M0-9l2.6 6 6.4.6-4.8 4.4 1.4 6.4L0 5l-5.6 3.4 1.4-6.4L-9-2.4l6.4-.6Z', fill), k)
export const leaf = (x: number, y: number, k = 1, fill = '#639922') => place(x, y, shape('M0 8Q-10-4 6-12 14 2 0 8Z', fill) + line('M0 8Q1 0 5-7', '#3B6D11', 1.2), k)
export const coin = (x: number, y: number, r = 7) => dot(x, y, r, '#EF9F27') + dot(x, y, r * 0.68, '#FAC775') + line(`M${x} ${y - r * 0.35}v${r * 0.7}`, '#854F0B', 1.5)
export const coins = (x: number, n: number) => Array.from({ length: n }, (_, i) => rect(x - 9, -6 - i * 6, 18, 5, i % 2 ? '#FAC775' : '#EF9F27', 2.5)).join('')
export const tick = (x: number, y: number, k = 1, stroke = '#1D9E75') => place(x, y, line('M-6 0l4 5 8-10', stroke, 3.5), k)
export const book = (x: number, y: number, w: number, cover: string) => rect(x - w / 2, y, w, 9, cover, 2) + rect(x - w / 2 + 4, y + 2, w - 5, 5, '#fff')
export const gear = (x: number, y: number, r: number, fill: string, hub = '#fff') =>
  place(x, y, Array.from({ length: 8 }, (_, i) => turn(i * 45, rect(-r * 0.2, -r * 1.28, r * 0.4, r * 0.5, fill, 1))).join('') + dot(0, 0, r, fill) + dot(0, 0, r * 0.4, hub))
export const globe = (x: number, y: number, r: number) =>
  place(x, y, dot(0, 0, 20, '#378ADD') + shape('M-16-12Q-8-20 0-18 4-12-3-8-2-2-9 0-18-2-16-12ZM2 0Q12-6 18-2 18 8 8 15 4 8 2 0ZM-12 8q8-2 8 8-6 0-8-8Z', '#97C459'), r / 20)
export const cap = (x: number, y: number, k = 1, fill = '#042C53') => place(x, y, shape('M-9 0v8q9 6 18 0V0Z', fill) + shape('M0-9L20 0 0 9-20 0Z', fill) + line('M18 0v11', '#EF9F27', 2) + dot(18, 12, 2, '#EF9F27'), k)
/** A flag on a pole; the cloth is three bands. */
export const flag = (x: number, h: number, a: string, b: string, c: string) =>
  line(`M${x} 0V${-h}`, '#888780', 3) + dot(x, -h - 1, 2.5, '#EF9F27') + [a, b, c].map((f, i) => shape(`M${x + 1.5} ${-h + 2 + i * 6}q6-4 12 0t12 0v6q-6 4-12 0t-12 0Z`, f)).join('')
export const lamp = (x: number, night: boolean) => line(`M${x} 0V-52q0-8 10-8`, '#5F5E5A', 3) + shape(`M${x + 5}-60h12l3 7h-18Z`, '#5F5E5A') + rect(x + 6, -53, 10, 3, night ? '#FAC775' : '#F1EFE8')
export const screen = (x: number, y: number, w: number, h: number, show = '#B5D4F4') => rect(x - w / 2, y, w, h, '#2C2C2C', 3) + rect(x - w / 2 + 3, y + 3, w - 6, h - 6, show, 1)
/** An open laptop on the ground line `y`. */
export const laptop = (x: number, y: number, show = '#B5D4F4') => screen(x, y - 32, 42, 28, show) + shape(`M${x - 22} ${y - 4}h44l5 4h-54Z`, '#888780')
export const bubble = (x: number, y: number, w: number, h: number, fill: string, tail = 1) => rect(x - w / 2, y - h / 2, w, h, fill, 6) + shape(`M${x - 4 * tail} ${y + h / 2 - 2}l${-4 * tail} 9 ${13 * tail}-9Z`, fill)
export const cloudlet = (x: number, y: number, k = 1, fill = '#fff') => place(x, y, shape('M-14 5a7 7 0 011-13 9 9 0 0116-3 8 8 0 0110 8q4 8-3 8Z', fill), k)
export const car = (x: number, body: string, night: boolean, k = 1) =>
  place(x, 0, shape('M-26-6V-16q0-4 5-4h4l7-12h18l9 12h4q5 0 5 5v9Z', body) + shape('M-13-20l5-9h8v9ZM3-29h6l7 9H3Z', pane(night, '#E6F1FB')) + dot(-14, -6, 6, '#2C2C2C') + dot(14, -6, 6, '#2C2C2C') + dot(-14, -6, 2.5, '#D3D1C7') + dot(14, -6, 2.5, '#D3D1C7'), k)
export const suitcase = (x: number, fill: string, k = 1) => place(x, 0, line('M-5-26v-9h10v9', '#5F5E5A', 2.5) + rect(-11, -27, 22, 25, fill, 3) + line('M-5-25v21M5-25v21', '#fff', 1.4) + dot(-7, -1, 2, '#2C2C2C') + dot(7, -1, 2, '#2C2C2C'), k)
export const shield = (x: number, y: number, k: number, fill: string, edge = '#fff') => place(x, y, shape('M0-24L20-17V0Q18 17 0 25-18 17-20 0V-17Z', edge) + shape('M0-19L16-13.5V0Q14 13 0 20-14 13-16 0V-13.5Z', fill), k)
export const water = (w: number, y = 0, fill = '#378ADD') => shape(`M${-w} ${y - 7}q${w / 4}-6 ${w / 2} 0t${w / 2} 0 ${w / 2} 0 ${w / 2} 0V${y}H${-w}Z`, fill)
