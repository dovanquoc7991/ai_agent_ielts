import { dot, line, rect, shape } from './draw'
import { roof, windowPane } from './stationBuilding'
import type { House } from './stations/parts'

/** Where the ornament stands on roof shape `t`: the middle of the roof, or the right gable of a double one. `y` is the top of the wall. */
const ridge = (t: number, middle: number, y: number, w: number): [number, number] => {
  const H = Math.min(30, w * 0.36)
  const height = [H, 22, H * 0.75, H * 0.8 + 12, H / 2 + 3, H, H, 10, 28, H * 0.85, H, 5 + w * 0.28, H + 4, H * 0.95, H * 0.4 + 2.5, H * 1.35, H * 1.5, 14, H * 1.45, H * 0.35, H * 0.7, H, H * 1.05, 14][t]
  return [t === 5 ? middle + w * 0.24 : middle, y - height]
}

/** What sits on the ridge, standing on (x, y). */
function ornament(n: number, x: number, y: number, a: string, r: string): string {
  const m = (dx: number, dy: number) => `M${x + dx} ${y + dy}`
  return [
    () => line(m(0, 2) + 'v-16', r, 2) + shape(m(1, -14) + 'l13 4-13 4Z', a),
    () => line(m(0, 2) + 'v-8', r, 2.5) + dot(x, y - 9, 4, a),
    () => shape(m(0, -17) + 'l2.5 5.5 6 .5-4.5 4 1.5 6-5.5-3.2-5.5 3.2 1.5-6-4.5-4 6-.5Z', a),
    () => line(m(0, 2) + 'v-14' + m(-8, -8) + 'h16', r, 2) + shape(m(8, -12) + 'l6 4-6 4Z', a),
    () => line(m(-6, 2) + 'v-12h12v12', r, 2.5) + shape(m(-4, -1) + 'q0-7 4-7t4 7Z', a),
    () => rect(x + 8, y - 8, 8, 16, r) + rect(x + 6, y - 10, 12, 4, a) + dot(x + 14, y - 17, 3.5, '#D3D1C7') + dot(x + 19, y - 23, 5, '#D3D1C7'),
    () => line(m(0, 2) + 'v-5', r, 2) + shape(m(0, -3) + 'c-11-7-7-15-2-14l2 3 2-3c5-1 9 7-2 14Z', a),
    () => line(m(0, 2) + 'v-8', '#3B6D11', 2) + shape(m(0, -5) + 'q-12 0-11-9 10 0 11 9ZM' + x + ' ' + (y - 5) + 'q12 0 11-9-10 0-11 9Z', '#639922'),
    () => line(m(0, 2) + 'v-18' + m(-7, -12) + 'h14' + m(-4, -16) + 'h8', r, 2),
    () => dot(x, y - 6, 8.5, r) + dot(x, y - 6, 6.5, '#fff') + line(m(0, -10) + 'v4h3', '#2C2C2C', 1.5),
    () => shape(m(-9, 0) + 'v-11l5 5 4-8 4 8 5-5v11Z', a),
    () => line(m(0, 2) + 'v-6', r, 2) + shape(m(-10, -7) + 'q6-6 12-3 4-8 9-5l-3 4q-3 8-10 7-5 0-8-3Z', '#fff'),
  ][n]()
}

type Draw = { b: string; r: string; a: string; ln: string; lit: string; k: number; t: number; night: boolean }

const windows = (d: Draw, at: [number, number][], w = 11, h = 14) => at.map(([x, y]) => windowPane(d.k, x, y, w, h, d.lit, d.r)).join('')
const clock = (x: number, y: number) => dot(x, y, 7, '#fff') + line(`M${x} ${y - 4}v4h3.5`, '#2C2C2C', 1.5)
const courses = (x: number, w: number, ys: number[], ln: string) => line(ys.map((y) => `M${x} ${y}h${w}`).join(''), ln, 0.6)
/** Roofs that still look right on a narrow tower. */
const SMALL = [0, 0, 2, 0, 4, 0, 6, 17, 17, 9, 10, 11, 0, 2, 17, 15, 16, 17, 16, 4, 9, 11, 0, 17]
const tower = (d: Draw, x: number, y: number, w: number) => rect(x, y, w, 40 - y, d.b) + line(`M${x} ${y}V40M${x + w} ${y}V40`, d.ln, 0.8) + roof(SMALL[d.t], x, y, w, d.r, d.a)

/** A wooden halt; each entry is a body. They return the point the ornament stands on. */
const HALTS: ((d: Draw) => [string, number, number])[] = [
  (d) => [rect(-36, -6, 72, 46, d.b) + courses(-36, 72, [4, 14, 24, 34], d.ln) + roof(d.t, -36, -6, 72, d.r, d.a) + rect(-28, 14, 18, 26, d.r, 2) + dot(-14, 28, 1.5, d.a) + windowPane(d.k, 0, 10, 13, 13, d.lit, d.r) + windowPane(d.k, 17, 10, 13, 13, d.lit, d.r) + rect(0, 30, 30, 4, d.a) + line('M3 34v6M27 34v6', d.a, 2.5), ...ridge(d.t, 0, -6, 72)],
  (d) => [rect(22, 10, 28, 30, d.b) + shape('M18 11l36 8v-5L22 3h-4Z', d.r) + windows(d, [[30, 22]], 12, 11) + rect(-38, -6, 62, 46, d.b) + line([-26, -14, -2, 10].map((x) => `M${x}-5V39`).join(''), d.ln, 0.7) + roof(d.t, -38, -6, 62, d.r, d.a) + rect(-16, 14, 18, 26, d.r, 8) + dot(-2, 28, 1.5, d.a) + windows(d, [[-33, 10], [7, 10]], 12, 13), ...ridge(d.t, -7, -6, 62)],
  (d) => [rect(-38, 30, 76, 10, '#B4B2A9') + rect(-32, -8, 64, 38, d.b) + courses(-32, 64, [2, 12, 22], d.ln) + roof(d.t, -36, -8, 72, d.r, d.a) + rect(-9, 6, 18, 24, d.r) + windows(d, [[-27, 4], [15, 4]], 12, 12) + line('M-36-6V30M36-6V30M-36 22h24M12 22h24M-28 22v8M-20 22v8M20 22v8M28 22v8', d.a, 2.5) + rect(-12, 33, 24, 7, '#D3D1C7') + rect(-9, 30, 18, 4, '#D3D1C7'), ...ridge(d.t, 0, -8, 72)],
  (d) => [rect(-25, -24, 50, 64, d.b) + courses(-25, 50, [-14, -4, 6, 16, 26], d.ln) + roof(d.t, -25, -24, 50, d.r, d.a) + rect(-29, 5, 58, 4, d.a) + windows(d, [[-17, -15], [5, -15]], 12, 13) + rect(-19, 16, 16, 24, d.r, 4) + windows(d, [[6, 17]], 12, 12) + rect(28, 26, 13, 14, '#BA7517', 1) + dot(34.5, 23, 6, '#639922'), ...ridge(d.t, 0, -24, 50)],
  (d) => [rect(-40, 0, 80, 40, d.b) + line([-30, -20, 20, 30].map((x) => `M${x} 0V40`).join(''), d.ln, 0.7) + roof(d.t, -40, 0, 80, d.r, d.a) + rect(-15, 7, 30, 17, d.lit) + shape('M-19 7l4-8h30l4 8Z', d.a) + rect(-18, 24, 36, 5, d.r) + rect(-15, 29, 30, 11, d.b) + rect(22, 12, 13, 28, d.r, 2) + windows(d, [[-35, 12]], 12, 13), ...ridge(d.t, 0, 0, 80)],
]

/** A brick station. */
const STATIONS: typeof HALTS = [
  (d) => [rect(-50, -10, 92, 50, d.b) + courses(-50, 92, [0, 10, 20, 30], d.ln) + roof(d.t, -50, -10, 92, d.r, d.a) + tower(d, 30, -34, 24) + clock(42, -22) + windows(d, [[36, 0], [36, 20], [-44, 4], [-28, 4], [12, 4]]) + rect(-10, 12, 18, 28, d.r, 8) + shape('M-16 13l5-7h20l5 7Z', d.a), ...ridge(d.t, -4, -10, 92)],
  (d) => [rect(-52, 2, 104, 38, d.b) + courses(-52, 104, [10, 20, 30], d.ln) + rect(-55, -4, 34, 6, d.r) + rect(21, -4, 34, 6, d.r) + rect(-24, -18, 48, 58, d.b) + line('M-24-18V40M24-18V40', d.ln, 0.8) + roof(d.t, -24, -18, 48, d.r, d.a) + clock(0, -6) + shape('M-13 40V20a13 13 0 0126 0v20Z', d.r) + line('M0 8v32', d.a, 1.5) + windows(d, [[-46, 10], [-34, 10], [24, 10], [36, 10]], 9, 14), ...ridge(d.t, 0, -18, 48)],
  (d) => [rect(-34, -22, 68, 62, d.b) + courses(-34, 68, [-12, -2, 8, 18, 28], d.ln) + roof(d.t, -34, -22, 68, d.r, d.a) + windows(d, [[-26, -14], [-5.5, -14], [15, -14]]) + line('M-54 14H54', d.r, 4) + shape('M-56 12L-34 2H34L56 12Z', d.a) + line('M-50 14V40M-26 14V40M26 14V40M50 14V40', d.a, 3) + rect(-11, 18, 22, 22, d.r) + windows(d, [[-29, 20], [18, 20]], 10, 12), ...ridge(d.t, 0, -22, 68)],
  (d) => [tower(d, -56, -32, 26) + clock(-43, -19) + rect(-30, -8, 80, 48, d.b) + courses(-30, 80, [2, 12, 22, 32], d.ln) + roof(d.t, -28, -8, 78, d.r, d.a) + [-22, 2, 26].map((x) => shape(`M${x} 40V18a9 9 0 0118 0v22Z`, x === 2 ? d.r : d.lit) + line(`M${x + 9} 10v30`, d.a, 1.2)).join('') + windows(d, [[-48, 0], [-48, 20]]), ...ridge(d.t, 11, -8, 78)],
  (d) => [rect(-48, -14, 96, 54, d.b) + line('M-16-14V40M16-14V40', d.ln, 0.8) + roof(d.t, -48, -14, 96, d.r, d.a) + rect(-50, 10, 100, 4, d.a) + windows(d, [[-38, -6], [-5.5, -6], [27, -6]], 11, 12) + rect(-11, 19, 22, 21, d.r) + shape('M-44 20h26v5q-6 4-13 0t-13 0ZM18 20h26v5q-6 4-13 0t-13 0Z', d.a) + windows(d, [[-38, 25], [27, 25]], 14, 10), ...ridge(d.t, 0, -14, 96)],
]

/** A grand terminal. */
const TERMINALS: typeof HALTS = [
  (d) => [rect(-62, 0, 124, 40, d.b) + rect(-65, -5, 130, 5, d.a) + rect(-34, -22, 68, 62, d.b) + roof(d.t, -34, -22, 68, d.r, d.a) + [-30, -18, 12, 24].map((x) => rect(x, -18, 6, 58, '#fff')).join('') + rect(-36, -22, 72, 4, d.a) + clock(0, -9) + shape('M-9 40V14a9 9 0 0118 0v26Z', d.r) + windows(d, [[-57, 8], [-44, 8], [33, 8], [46, 8]], 10, 22), ...ridge(d.t, 0, -22, 68)],
  (d) => [rect(-44, -10, 88, 50, d.b) + roof(d.t, -42, -10, 84, d.r, d.a) + tower(d, -64, -34, 20) + tower(d, 44, -34, 20) + windows(d, [[-59, -24], [-59, 0], [49, -24], [49, 0]], 10, 14) + shape('M-30 40V20a30 26 0 0160 0v20Z', d.night ? '#FAC775' : '#B5D4F4') + line('M-30 22h60M-15-2V40M15-2V40M0-6V22', d.r, 1.5) + rect(-9, 24, 18, 16, d.r) + rect(-46, -12, 92, 3, d.a), ...ridge(d.t, 0, -10, 84)],
  (d) => [rect(-62, -2, 124, 42, d.b) + courses(-62, 124, [8, 18, 28], d.ln) + rect(-65, -8, 130, 6, d.r) + rect(-65, -2, 130, 2, d.a) + rect(-17, -44, 34, 84, d.b) + line('M-17-44V40M17-44V40', d.ln, 0.8) + roof(d.t, -17, -44, 34, d.r, d.a) + clock(0, -32) + windows(d, [[-12, -20], [2, -20]], 10, 13) + rect(-19, -3, 38, 3, d.a) + shape('M-11 40V16a11 11 0 0122 0v24Z', d.r) + windows(d, [[-56, 8], [-42, 8], [-29, 8], [19, 8], [32, 8], [46, 8]], 9, 18), ...ridge(d.t, 0, -44, 34)],
  (d) => [rect(-60, 16, 120, 24, d.b) + rect(-62, 12, 124, 4, d.r) + rect(-46, -12, 92, 24, d.b) + rect(-48, -16, 96, 4, d.r) + rect(-30, -36, 60, 20, d.b) + roof(d.t, -30, -36, 60, d.r, d.a) + windows(d, [[-24, -32], [-5, -32], [14, -32], [-40, -6], [-23, -6], [13, -6], [30, -6]], 10, 12) + clock(0, 0) + windows(d, [[-54, 22], [-40, 22], [-27, 22], [18, 22], [31, 22], [44, 22]], 9, 12) + rect(-12, 18, 24, 22, d.r, 3) + line('M0 18v22', d.a, 1.5), ...ridge(d.t, 0, -36, 60)],
  (d) => [rect(-50, -18, 100, 58, d.b) + roof(d.t, -46, -18, 92, d.r, d.a) + rect(-54, -20, 108, 3, d.a) + windows(d, [[-38, -12], [-22, -12], [-5.5, -12], [11, -12], [27, -12]], 11, 12) + rect(-52, 6, 104, 3, d.a) + [-38, -21, 5, 22].map((x) => shape(`M${x} 40V20a8 8 0 0116 0v20Z`, d.lit)).join('') + shape('M-11 40V18a11 11 0 0122 0v22Z', d.r) + [-64, 48].map((x) => tower(d, x, -8, 16) + windows(d, [[x + 4, 2], [x + 4, 22]], 8, 12)).join(''), ...ridge(d.t, 0, -18, 92)],
]

/** Walls on which a blue window would not show. */
const BLUE = ['#B5D4F4', '#85B7EB', '#AFA9EC', '#CECBF6']

/** The building of a station at level 0 (wooden halt), 1 (brick station) or 2 (grand terminal), standing on y = 40. */
export function stationHouse([wall, r, a, t, body, k, top]: House, level: number, night: boolean): string {
  const d: Draw = { b: wall, r, a, ln: wall === '#ffffff' ? '#D3D1C7' : r, lit: level > 0 || night ? '#FAC775' : BLUE.includes(wall) ? '#E6F1FB' : '#B5D4F4', k, t, night }
  const [art, x, y] = [HALTS, STATIONS, TERMINALS][level][body](d)
  return ornament(top, x, y, a, r) + art
}
