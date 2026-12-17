/* Where the stations stand and how the track winds between them. Uneven on purpose, but always the same. */

const X = [160, 462, 205, 485, 150, 420, 178, 478, 215, 470, 150, 440]
const GAPS = [238, 262, 232, 256, 246, 228, 264, 240, 250, 234, 258]
/** Bend of each stretch: shift of its middle (x, y) and of the handles there. */
const BENDS = [[40, -18, 70, 10], [-50, 14, 60, 26], [30, 10, 80, -14], [-20, -16, 50, 30], [55, 8, 76, 14], [-35, -10, 84, -8], [20, 18, 56, 24], [-55, -8, 72, 12], [35, -14, 60, -12], [-25, 12, 82, 22], [45, 4, 64, 10]]
const TOP = 135
const TAIL = 247

type Point = [number, number]
/** A cubic curve: start, two handles, end. */
type Curve = [Point, Point, Point, Point]

export interface TrackLayout {
  width: number
  height: number
  stations: { x: number; y: number; right: boolean }[]
  /** The stretch after each station; the last one leads off the map. */
  stretches: Curve[][]
}

/** `compact`: the narrow map of phones, with gentler swings. */
export function trackLayout(count: number, compact = false): TrackLayout {
  const width = compact ? 360 : 640
  const swing = compact ? 0.42 : 1
  const bend = compact ? 0.5 : 1
  const stations: TrackLayout['stations'] = []
  let y = TOP
  for (let i = 0; i < count; i++) {
    if (i > 0) y += GAPS[(i - 1) % GAPS.length]
    const x = Math.round(width / 2 + (X[i % X.length] - 320) * swing)
    stations.push({ x, y, right: x > width / 2 })
  }
  const height = y + TAIL

  const stretches = stations.map((a, i): Curve[] => {
    const b = stations[i + 1]
    if (!b) return [[[a.x, a.y], [a.x + 70 * bend, a.y + 150], [width * 0.39, a.y + 110], [width / 2, height]]]
    const w = BENDS[i % BENDS.length].map((v, k) => (k % 2 ? v : v * bend))
    const s = b.x > a.x ? 1 : -1
    const m: Point = [(a.x + b.x) / 2 + w[0] * 0.6, (a.y + b.y) / 2 + w[1]]
    const before: Point = [m[0] - s * w[2], m[1] - w[3]]
    const after: Point = [2 * m[0] - before[0], 2 * m[1] - before[1]]
    return [
      [[a.x, a.y], [a.x - s * w[0] * 0.5, a.y + 150], before, m],
      [m, after, [b.x + s * 35 * bend, b.y - 150], [b.x, b.y]],
    ]
  })
  return { width, height, stations, stretches }
}

export const pathOf = (curves: Curve[]) => `M${curves[0][0].join(' ')}` + curves.map(([, b, c, d]) => `C${[b, c, d].map((p) => p.join(' ')).join(' ')}`).join('')

function curveAt([a, b, c, d]: Curve, t: number): Point {
  const u = 1 - t
  const at = (k: 0 | 1) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]
  return [at(0), at(1)]
}

/** The point at `share` (0-1) of a stretch's length and the direction there, in degrees. */
export function alongTrack(curves: Curve[], share: number): { x: number; y: number; angle: number } {
  const points = curves.flatMap((c, n) => Array.from({ length: n === 0 ? 61 : 60 }, (_, i) => curveAt(c, (i + (n === 0 ? 0 : 1)) / 60)))
  const steps = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]))
  let left = steps.reduce((sum, s) => sum + s, 0) * share
  let i = 0
  while (i < steps.length - 1 && left > steps[i]) left -= steps[i++]
  const [a, b] = [points[i], points[i + 1]]
  const part = steps[i] === 0 ? 0 : left / steps[i]
  return { x: a[0] + (b[0] - a[0]) * part, y: a[1] + (b[1] - a[1]) * part, angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI }
}
