import { dot, line, rect, shape } from './draw'

/** Wall, roof and trim of the first twelve themes, in the order of THEMES. */
const PALETTE = [
  ['#D85A30', '#712B13', '#FAC775'],
  ['#85B7EB', '#0C447C', '#EF9F27'],
  ['#FAEEDA', '#3B6D11', '#97C459'],
  ['#ffffff', '#E24B4A', '#85B7EB'],
  ['#AFA9EC', '#26215C', '#5DCAA5'],
  ['#FAC775', '#993C1D', '#D4537E'],
  ['#F1EFE8', '#5F5E5A', '#BA7517'],
  ['#F0997B', '#854F0B', '#1D9E75'],
  ['#ED93B1', '#72243E', '#7F77DD'],
  ['#9FE1CB', '#085041', '#D85A30'],
  ['#F4C0D1', '#534AB7', '#FAC775'],
  ['#CECBF6', '#3C3489', '#EF9F27']
]

/** Roof shapes, the first twelve for the first twelve stations; `t` picks one, `c` is its colour and `a` the trim. */
export function roof(t: number, x: number, y: number, w: number, c: string, a: string) {
  const m = x + w / 2
  const H = Math.min(30, w * .36)
  const l = x - 7
  const r = x + w + 7
  return [
    shape('M' + l + ' ' + y + 'L' + m + ' ' + (y - H) + ' ' + r + ' ' + y + 'Z', c) + line('M' + (l + 14) + ' ' + (y - 4) + 'L' + m + ' ' + (y - H + 7) + ' ' + (r - 14) + ' ' + (y - 4), a, 2),
    rect(x - 4, y - 8, w + 8, 8, c) + rect(x + w * .2, y - 16, w * .6, 8, c) + rect(x + w * .35, y - 22, w * .3, 6, a),
    shape('M' + l + ' ' + y + 'Q' + m + ' ' + (y - H * 1.5) + ' ' + r + ' ' + y + 'Z', c) + [.2, .4, .6, .8].map((q) => dot(x + w * q, y - H * 2.6 * q * (1 - q) - 2, 5, a)).join(''),
    shape('M' + l + ' ' + y + 'l14 ' + -H * .8 + 'H' + (r - 14) + 'L' + r + ' ' + y + 'Z', c) + rect(m - 3, y - H * .8 - 12, 6, 14, '#E24B4A') + rect(m - 7, y - H * .8 - 8, 14, 6, '#E24B4A'),
    shape('M' + l + ' ' + y + 'V' + (y - 6) + 'L' + r + ' ' + (y - H) + 'V' + y + 'Z', c) + line('M' + (x + w * .25) + ' ' + (y - 10) + 'v-20M' + (x + w * .25 - 6) + ' ' + (y - 24) + 'h12', c, 2) + dot(x + w * .25, y - 32, 3, a),
    shape('M' + l + ' ' + y + 'L' + (x + w * .27) + ' ' + (y - H * .85) + ' ' + (x + w * .5) + ' ' + y + 'ZM' + (x + w * .45) + ' ' + y + 'L' + (x + w * .74) + ' ' + (y - H) + ' ' + r + ' ' + y + 'Z', c) + rect(x + w * .12, y - H, 6, 14, a),
    shape('M' + l + ' ' + (y - 6) + 'L' + m + ' ' + (y - H) + ' ' + r + ' ' + (y - 6) + 'Z', c) + rect(x - 5, y - 6, w + 10, 6, a) + dot(m, y - H * .5, 5, '#fff'),
    rect(x - 4, y - 10, w + 8, 10, c) + [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
      const q = (w + 8) / 8
      return shape('M' + (x - 4 + i * q) + ' ' + y + 'h' + q + 'v7q' + -q / 2 + ' 6 ' + -q + ' 0Z', i % 2 ? '#fff' : a)
    }).join(''),
    rect(x, y - 12, w * .3, 12, c) + rect(x + w * .3, y - 28, w * .4, 28, a) + rect(x + w * .7, y - 18, w * .3, 18, c) + [0, 1].map((i) => rect(x + w * .37 + i * w * .15, y - 21, 5, 8, '#FAC775')).join(''),
    shape('M' + (x - 5) + ' ' + y + 'V' + (y - 6) + 'Q' + m + ' ' + (y - H * 1.7) + ' ' + (r - 2) + ' ' + (y - 6) + 'V' + y + 'Z', c) + line('M' + (x + w * .15) + ' ' + (y - 3) + 'Q' + m + ' ' + (y - H * 1.2) + ' ' + (x + w * .85) + ' ' + (y - 3), a, 2),
    shape('M' + (l - 5) + ' ' + (y - 4) + 'Q' + (x + w * .3) + ' ' + (y - 6) + ' ' + m + ' ' + (y - H) + ' ' + (x + w * .7) + ' ' + (y - 6) + ' ' + (r + 5) + ' ' + (y - 4) + 'L' + (r - 4) + ' ' + (y + 2) + 'H' + (l + 4) + 'Z', c) + dot(l, y + 6, 3.5, '#E24B4A') + dot(r, y + 6, 3.5, '#E24B4A'),
    rect(x - 4, y - 5, w + 8, 5, c) + shape('M' + (m - w * .28) + ' ' + (y - 5) + 'a' + w * .28 + ' ' + w * .28 + ' 0 01' + w * .56 + ' 0Z', c) + shape('M' + (m + 2) + ' ' + (y - 5) + 'l' + w * .12 + ' ' + -w * .26 + ' 6 3 ' + -w * .1 + ' ' + (w * .25 - 3) + 'Z', a),
    shape(`M${l} ${y}L${x + 6} ${y - H}H${x + w - 6}L${r} ${y}Z`, c) + rect(x + 4, y - H - 4, w - 8, 4, a) + [0.28, 0.72].map((q) => shape(`M${x + w * q - 5} ${y - 4}v-9l5-5 5 5v9Z`, a)).join(''),
    shape(`M${l - 3} ${y + 5}Q${x - 2} ${y - H} ${m} ${y - H}T${r + 3} ${y + 5}q-5 4-9 0t-9 0${' -9 0'.repeat(Math.max(0, Math.round(w / 9) - 1))}Z`, c) + line(`M${x + w * 0.2} ${y - H * 0.5}Q${m} ${y - H * 0.95} ${x + w * 0.8} ${y - H * 0.5}`, a, 2.5),
    [0, 1, 2].map((i) => shape(`M${x - 4 + (i * (w + 8)) / 3} ${y}v${-H * 0.8}l${(w + 8) / 3} ${H * 0.8 - 5}v5Z`, c) + line(`M${x - 2 + (i * (w + 8)) / 3} ${y - H * 0.6}v${H * 0.5}`, a, 2.5)).join(''),
    rect(x - 4, y - 6, w + 8, 6, c) + shape(`M${m} ${y - H * 1.35}Q${m + 3} ${y - H} ${m + w * 0.17} ${y - H * 0.8} ${m + w * 0.3} ${y - H * 0.45} ${m + w * 0.15} ${y - 6}H${m - w * 0.15}Q${m - w * 0.3} ${y - H * 0.45} ${m - w * 0.17} ${y - H * 0.8} ${m - 3} ${y - H} ${m} ${y - H * 1.35}Z`, a) + (w > 40 ? [x + 6, x + w - 6].map((q) => dot(q, y - 9, 5, a)).join('') : ''),
    rect(x - 4, y - 6, w + 8, 6, c) + shape(`M${m - w * 0.25} ${y - 6}L${m} ${y - H * 1.5} ${m + w * 0.25} ${y - 6}Z`, c) + line(`M${m} ${y - H * 1.3}V${y - 8}`, a, 1.5) + (w > 40 ? [x + 5, x + w - 5].map((q) => shape(`M${q - 6} ${y - 6}l6-13 6 13Z`, a)).join('') : ''),
    rect(x - 4, y - 8, w + 8, 8, c) + Array.from({ length: Math.round((w + 8) / 12) }, (_, i) => rect(x - 4 + i * 12, y - 14, 7, 7, c)).join('') + line(`M${x - 2} ${y - 4}h${w + 4}`, a, 2),
    shape(`M${l - 4} ${y + 8}L${m} ${y - H * 1.45} ${r + 4} ${y + 8}h-11L${m} ${y - H * 1.45 + 14} ${l + 7} ${y + 8}Z`, c) + shape(`M${x + 3} ${y}L${m} ${y - H * 1.45 + 14} ${x + w - 3} ${y}Z`, a) + dot(m, y - H * 0.35, w > 40 ? 5 : 3, '#fff'),
    shape(`M${l} ${y - H * 0.7}L${m} ${y - H * 0.35} ${r} ${y - H * 0.7}v6L${x + w} ${y}H${x}L${l} ${y - H * 0.7 + 6}Z`, c) + line(`M${l} ${y - H * 0.7}L${m} ${y - H * 0.35} ${r} ${y - H * 0.7}`, a, 2.5),
    shape(`M${l} ${y}V${y - 10}Q${x + w * 0.25} ${y - H * 1.4} ${m} ${y - H * 0.7}T${r} ${y - 12}V${y}Z`, c) + line(`M${l} ${y - 8}Q${x + w * 0.25} ${y - H * 1.25} ${m} ${y - H * 0.55}T${r} ${y - 9}`, a, 2),
    shape(`M${x - 4} ${y}Q${x - 2} ${y - H} ${m} ${y - H} ${x + w + 2} ${y - H} ${x + w + 4} ${y}Z`, '#B5D4F4') + line(`M${x - 4} ${y}Q${x - 2} ${y - H} ${m} ${y - H} ${x + w + 2} ${y - H} ${x + w + 4} ${y}ZM${m} ${y - H}V${y}M${x + w * 0.25} ${y - H * 0.85}V${y}M${x + w * 0.75} ${y - H * 0.85}V${y}`, c, 2.5),
    [0.05, 0.35, 0.62].map((q, i) => shape(`M${x + w * q} ${y}Q${x + w * q + 2} ${y - H * [0.8, 1.2, 0.75][i]} ${x + w * (q + 0.36)} ${y - H * [0.8, 1.2, 0.75][i]} ${x + w * (q + 0.22)} ${y - H * 0.4} ${x + w * (q + 0.34)} ${y}Z`, i === 1 ? a : c)).join('') + rect(x - 4, y - 4, w + 8, 4, c),
    rect(x - 4, y - 6, w + 8, 6, c) + [0.1, 0.28, 0.5, 0.7, 0.9].map((q, i) => dot(x + w * q, y - 8, i % 2 ? 5 : 7, i % 2 ? '#97C459' : '#639922')).join('') + [0.2, 0.6, 0.8].map((q) => dot(x + w * q, y - 13, 2, a)).join('')
  ][t]
}

/** Window shapes: cross bar, shutter, round, arched, four panes and diamond. */
export function windowPane(k: number, x: number, y: number, w: number, h: number, f: string, s: string) {
  return k === 0 ? rect(x, y, w, h, f) + line('M' + (x + w / 2) + ' ' + y + 'v' + h, s, 1) : k === 1 ? rect(x + 1, y - 3, w - 2, h + 5, f, 1) + line('M' + (x + 1) + ' ' + (y + h / 2) + 'h' + (w - 2), s, 1) : k === 2 ? dot(x + w / 2, y + h / 2, w / 2 + .5, f) + line('M' + x + ' ' + (y + h / 2) + 'h' + w, s, 1) : k === 4 ? rect(x, y, w, h, f, 2) + line(`M${x} ${y + h / 2}h${w}M${x + w / 2} ${y}v${h}`, s, 1.2) : k === 5 ? shape(`M${x + w / 2} ${y - 1}L${x + w + 1} ${y + h / 2} ${x + w / 2} ${y + h + 1} ${x - 1} ${y + h / 2}Z`, f) + line(`M${x} ${y + h / 2}h${w}`, s, 1) : shape('M' + x + ' ' + (y + h) + 'V' + (y + w / 2) + 'a' + w / 2 + ' ' + w / 2 + ' 0 01' + w + ' 0V' + (y + h) + 'Z', f)
}

/**
 * The station building of theme `i` (0-11) at level `l`: 0 a wooden halt, 1 a brick station, 2 a grand terminal. Centred on
 * x = 0 and standing on y = 40.
 */
export function stationBuilding(i: number, l: number, night: boolean): string {
  const [wall, r, a] = PALETTE[i]
  // The yellow house would be as bright as its lit windows.
  const b = night && i === 5 ? '#BA7517' : wall
  const k = i % 4
  const ln = b === '#ffffff' ? '#D3D1C7' : r
  const lit = l === 0 && !night ? '#E6F1FB' : '#FAC775'
  let h = ''
  if (l === 0) {
    h += rect(-36, -6, 72, 46, b)
    for (let q = 0; q < 4; q++) h += i % 2 ? line('M' + (-24 + q * 16) + ' -5V39', ln, .7) : line('M-36 ' + (4 + q * 10) + 'H36', ln, .7)
    h += roof(i, -36, -6, 72, r, a) + rect(-9, 14, 18, 26, r, i % 3 * 4) + dot(5, 28, 1.5, a) + windowPane(k, -31, 10, 13, 13, lit, r) + windowPane(k, 18, 10, 13, 13, lit, r)
    return h + (i % 3 === 0 ? rect(-33, 26, 17, 4, r) + [-29, -24, -19].map((x) => dot(x, 24, 2.5, '#D4537E')).join('') : i % 3 === 1 ? line('M18 33h16M20 33v7M32 33v7', '#633806', 2.5) : rect(20, 30, 12, 10, '#BA7517', 1) + dot(26, 26, 5, '#639922'))
  }
  if (l === 1) {
    h += rect(-48, -10, 96, 50, b)
    for (let q = 0; q < 4; q++) h += line('M-48 ' + q * 10 + 'H48', ln, .6)
    h += roof(i, -48, -10, 96, r, a)
    const tx = [-58, 34, -12][i % 3]
    if (i % 3 < 2) h += rect(tx, -38, 24, 78, b) + line('M' + tx + ' -38v78M' + (tx + 24) + ' -38v78', ln, .8) + roof([0, 11, 1, 3, 4, 0, 6, 1, 8, 9, 10, 11][i], tx, -38, 24, r, a) + dot(tx + 12, -24, 8, '#fff') + line('M' + (tx + 12) + ' -29v5h4', '#2C2C2C', 1.5) + windowPane(k, tx + 6, 2, 12, 14, lit, r)
    h += rect(-12, 12, 24, 28, r, i % 3 * 4) + line('M0 14v26', a, 1)
    for (const x of [-30, 18, 32]) h += windowPane(k, x, 4, 11, 14, lit, r)
    return h + (i % 2 ? rect(-18, 8, 36, 4, a) + line('M-16 12v28M16 12v28', a, 2) : shape('M-18 14L-13 6H13L18 14Z', a))
  }
  h += rect(-52, -12, 104, 52, b) + roof(i, -38, -12, 76, r, a)
  for (const x of [-64, 46]) {
    const y = i % 2 && x > 0 ? -22 : -36
    h += rect(x, y, 18, 40 - y, b) + line('M' + x + ' ' + y + 'V40M' + (x + 18) + ' ' + y + 'V40', ln, .8) + roof([0, 8, 2, 3, 4, 0, 6, 1, 8, 11, 10, 11][i], x, y, 18, r, a) + windowPane(k, x + 4, y + 8, 10, 12, lit, r) + windowPane(k, x + 4, y + 28, 10, 12, lit, r)
  }
  if (i % 3 === 0) h += [-42, -26, 18, 34].map((x) => rect(x, -6, 7, 42, '#fff') + rect(x - 1, -8, 9, 3, a)).join('')
  else if (i % 3 === 1) h += shape('M-44 36V8a15 15 0 0130 0V36ZM14 36V8a15 15 0 0130 0V36Z', night ? '#FAC775' : '#B5D4F4') + line('M-29-7V36M29-7V36M-44 14h30M14 14h30', r, 1.5)
  else for (const x of [-44, -28, 17, 33]) h += windowPane(k, x, -4, 11, 14, lit, r) + windowPane(k, x, 16, 11, 14, lit, r)
  return h + shape('M-12 40V14a12 12 0 0124 0V40Z', r) + line('M0 4v36', a, 1.5) + rect(-58, -13, 116, 3, a)
}
