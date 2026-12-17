import { animated, dot, glow, line, place, rect, shape } from './draw'

/** At night the blossom darkens and fairy lights take over. */
export function cherryTree(x: number, y: number, k: number, night: boolean): string {
  return place(x, y, line('M0 0V-26M0-16l-11-10M0-20l11-9', '#633806', 4) + dot(-14, -34, 13, '#F4C0D1') + dot(13, -36, 14, '#ED93B1') + dot(0, -46, 15, '#F4C0D1') + dot(2, -31, 11, '#F4C0D1') + (night ? [
    [-18, -34],
    [-8, -27],
    [4, -25],
    [15, -29],
    [-6, -48],
    [8, -44]
  ].map((p, j) => animated('tw', dot(p[0], p[1], 2.6, j % 2 ? '#FAC775' : 'rgb(255,240,200)'), j * .6)).join('') : dot(-7, -42, 3, '#fff') + dot(12, -39, 3, '#fff')) + dot(-13, -1, 1.8, '#ED93B1') + dot(18, -5, 1.8, '#ED93B1'), k)
}

export function grass(x: number, y: number, night: boolean): string {
  return line('M' + x + ' ' + y + 'l-5-9M' + x + ' ' + y + 'v-12M' + x + ' ' + y + 'l5-9', night ? '#1D9E75' : '#639922', 2.5) + (night ? '' : dot(x + 9, y - 5, 2.5, '#FAC775') + dot(x - 9, y - 4, 2.5, '#fff'))
}

/** Cottage, pond, windmill, fence, sheep (a camp fire at night) and gate. */
export const LANDMARKS: ((night: boolean) => string)[] = [
  (night) => (night ? glow(0, -8, 34) : '') + shape('M-22-20l22-16 22 16Z', '#993C1D') + rect(-17, -20, 34, 20, '#FAEEDA') + rect(-4, -12, 8, 12, '#854F0B') + (night ? rect(-14, -15, 7, 7, '#FAC775') + rect(8, -15, 7, 7, '#FAC775') : ''),
  (night) => '<ellipse cy="-5" rx="36" ry="10" fill="#85B7EB"/>' + (night ? '<ellipse cx="18" cy="-4" rx="8" ry="3" fill="rgb(250,238,200)"/>' + glow(-25, -8, 14) + rect(-28, -11, 6, 7, '#EF9F27', 2) : dot(-25, -5, 3, '#fff')) + line('M-20-6q20-18 40 0', '#D85A30', 4),
  (night) => shape('M-11 0l5-34h12l5 34Z', '#fff') + shape('M-8-34l8-9 8 9Z', '#D85A30') + line('M0-32l17-17M0-32l-17 17M0-32l17 17M0-32l-17-17', '#854F0B', 3) + (night ? glow(0, -14, 18) + rect(-3, -17, 6, 7, '#FAC775') : ''),
  (night) => [-30, -18, -6, 6, 18, 30].map((d) => rect(d - 2, -14, 4, 14, '#fff')).join('') + rect(-34, -10, 68, 3, '#fff') + (night ? [-30, -6, 18].map((x) => glow(x, -19, 11) + dot(x, -18, 3.5, '#FAC775')).join('') : dot(-12, -19, 4, '#D4537E') + dot(12, -19, 4, '#FAC775')),
  (night) => night ? glow(20, -8, 36) + shape('M-34 0L-14-28 6 0Z', '#D85A30') + shape('M-20 0l6-18 6 18Z', '#FAC775') + line('M12 0l16-5M12-5l16 5', '#854F0B', 3) + animated('fl', shape('M20-22q9 10 6 17h-12q-3-7 6-17Z', '#EF9F27') + shape('M20-14q4 5 3 9h-6q-1-4 3-9Z', '#FAC775')) : dot(-6, -12, 8, '#fff') + dot(4, -13, 9, '#fff') + dot(14, -13, 5, '#2C2C2C') + line('M-6-5v5M5-5v5', '#2C2C2C', 2.5),
  (night) => shape('M-28-30q28-8 56 0l-4 6h-48Z', '#A32D2D') + rect(-19, -25, 5, 25, '#A32D2D') + rect(14, -25, 5, 25, '#A32D2D') + rect(-22, -18, 44, 4, '#A32D2D') + (night ? [-9, 9].map((x) => glow(x, -9, 14) + rect(x - 3, -14, 6, 9, '#EF9F27', 3)).join('') : '')
]

/** A cherry petal, a butterfly and a dandelion seed of the day map. `n` picks the colour and shifts the loop. */
export const petal = (x: number, y: number, n: number) => place(x, y, animated('petal', shape('M0-5C5-4 5 3 0 6-5 3-5-4 0-5Z', n % 2 ? '#ED93B1' : '#F4C0D1'), n * 1.3))

const BUTTERFLIES = [['#EF9F27', '#fff'], ['#378ADD', '#B5D4F4'], ['#D4537E', '#FBEAF0'], ['#7F77DD', '#EEEDFE']]
export function butterfly(x: number, y: number, n: number): string {
  const [wing, spot] = BUTTERFLIES[n % BUTTERFLIES.length]
  const wings = shape('M0 0C-4-11-15-10-12-2-11 2-5 2 0 0-6 3-8 10-3 9 0 8 0 4 0 0 0 4 0 8 3 9 8 10 6 3 0 0 5 2 11 2 12-2 15-10 4-11 0 0Z', wing) + dot(-8, -4, 1.8, spot) + dot(8, -4, 1.8, spot)
  return place(x, y, animated('butterfly', animated('wings', wings, n / 3) + line('M0-5V6M0-5l-3-4M0-5l3-4', '#2C2C2C', 1.4), 1 + n * 3))
}

export const dandelion = (x: number, y: number, n: number) => place(x, y, animated('seed', line('M0 8V0M0 0l-4-4M0 0v-5M0 0l4-4', '#fff', 1.4) + dot(0, 8, 1.3, '#854F0B'), n * 2.6))

export const firefly = (x: number, y: number, delay: number) => animated('firefly', glow(x, y, 8) + dot(x, y, 2, 'rgb(230,255,150)'), delay)

export const cloud = (x: number, y: number, night: boolean) => place(x, y, shape('M0 0h44a10 10 0 000-20 15 15 0 00-28-5 12 12 0 00-16 25Z', night ? 'rgb(52,64,108)' : '#fff'))

export const lantern = (x: number, y: number) => glow(x, y - 30, 30) + line(`M${x} ${y}v-28`, '#888780', 3) + rect(x - 5, y - 38, 10, 12, '#FAC775', 3) + line(`M${x - 6} ${y - 38}h12`, '#888780', 2.5)
