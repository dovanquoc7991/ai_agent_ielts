/*
 * Drawing kit of the IELTS roadmap: small helpers that build SVG markup as strings, and the night palette. Only numbers
 * and constants of this folder ever go into the markup; names and other data are rendered by React.
 */

export const rect = (x: number, y: number, w: number, h: number, fill: string, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" rx="${r}"/>`
export const dot = (x: number, y: number, r: number, fill: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
export const shape = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`
export const line = (d: string, stroke: string, w = 2) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
/** Sleepers of the track: a wide dashed line. */
export const sleepers = (d: string, w: number, dash: string) => `<path d="${d}" fill="none" stroke="#854F0B" stroke-width="${w}" stroke-dasharray="${dash}"/>`
export const place = (x: number, y: number, art: string, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})">${art}</g>`
/** Wraps art in one of the animations of roadmap.css, started `delay` seconds in. */
export const animated = (name: string, art: string, delay = 0) => `<g class="rm-${name}" style="animation-delay:-${delay.toFixed(1)}s">${art}</g>`
/** Warm light around a lamp; the gradient is defined once by the page. */
export const glow = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#rm-glow)"/>`

export function moon(x: number, y: number, r: number): string {
  return glow(x, y, r * 2.4) + '<path d="M' + (x + r * .3) + ' ' + (y - r) + 'a' + r + ' ' + r + ' 0 10' + r * .7 + ' ' + r * 1.5 + 'a' + r * .85 + ' ' + r * .85 + ' 0 01' + -r * .7 + ' ' + -r * 1.5 + 'Z" fill="rgb(255,240,200)"/>'
}

export function stars(at: number[][]): string {
  return at.map((p, j) => animated('tw', dot(p[0], p[1], j % 3 ? 1.4 : 2.1, 'rgb(255,255,255)'), j * .7)).join('')
}

/** Lamps, lit windows, the progress colours and the badges keep their colour at night. */
const KEPT = new Set(['#FAC775', '#EF9F27', '#1D9E75', '#378ADD', '#0F6E56', '#185FA5', '#5F5E5A'])
/** Ground, blossom and text colours chosen by hand; every other colour is darkened by rule. */
const NIGHT: Record<string, string> = {
  '#EAF3DE': 'rgb(20,34,50)',
  '#C0DD97': 'rgb(31,58,60)',
  '#D5E8BC': 'rgb(26,47,56)',
  '#97C459': 'rgb(44,82,66)',
  '#D3D1C7': 'rgb(66,78,110)',
  '#F4C0D1': 'rgb(190,128,164)',
  '#ED93B1': 'rgb(158,92,136)',
}

function nightColor(hex: string): string {
  const key = hex === '#fff' ? '#FFFFFF' : hex.toUpperCase()
  if (NIGHT[key]) return NIGHT[key]
  if (KEPT.has(key)) return hex
  const rgb = [1, 3, 5].map((i) => parseInt(key.slice(i, i + 2), 16))
  // Dark colours are lifted so they stay visible on the night sky, the others take a blue shade.
  const dark = rgb[0] * 0.3 + rgb[1] * 0.6 + rgb[2] * 0.1 < 75
  return `rgb(${rgb.map((v, i) => Math.round(dark ? v * 0.8 + [38, 44, 66][i] : v * 0.62 + [10, 14, 32][i])).join(',')})`
}

/** Repaints day markup for the dark theme. Colours written as rgb(...) are already night colours and stay. */
export const paint = (markup: string, night: boolean) => (night ? markup.replace(/#[0-9A-Fa-f]{6}\b|#fff\b/g, nightColor) : markup)
