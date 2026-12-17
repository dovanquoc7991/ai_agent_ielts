import type { RoadmapStage } from '../../../api'
import { animated, dot, glow, line, moon, place, rect, shape, stars } from './draw'
import { grass } from './scenery'
import { buildingOf, sceneOf, themeOf } from './stationScene'

const RING = 107
const ROUND = 2 * Math.PI * RING

/** The round picture of a station: its theme's scene behind the building, and the progress ring. */
export function stationArt(stage: Pick<RoadmapStage, 'topic' | 'percent'>, i: number, style: number, level: number, night: boolean): string {
  const { sky, art } = sceneOf(themeOf(stage.topic))
  const nightSky = ['rgb(20,28,66)', 'rgb(32,26,70)', 'rgb(16,36,66)'][i % 3]
  const heavens = stars([[-70, -58], [-38, -82], [-12, -68], [28, -84], [72, -30], [-84, -20], [8, -92]]) + moon(52, -70, 9) + (i % 3 === 1 ? animated('shooting', line('M30-80l18-10', 'rgb(255,255,255)', 2), i) : '')
  const platform = night
    ? [-50, 50].map((x) => glow(x, 52, 22) + line(`M${x} 74V54`, '#888780', 2.5) + dot(x, 52, 4, '#FAC775')).join('')
    : [-60, -20, 20, 60].map((x) => grass(x, 74, night)).join('')
  const done = stage.percent === 100
  const part = (ROUND * stage.percent) / 100
  return (
    (night ? glow(0, 0, 150) : '') +
    dot(0, 0, 114, night ? 'rgb(14,22,44)' : '#fff') +
    '<g clip-path="url(#rm-clip)">' +
    rect(-100, -100, 200, 200, night ? nightSky : sky) +
    (night ? heavens : '') +
    shape('M-100 40Q0 26 100 40V100H-100Z', '#97C459') +
    place(0, 14, art(night) + place(0, 5, buildingOf(style, level, night), 0.88) + rect(-130, 40, 260, 9, '#B4B2A9'), 0.8) +
    platform +
    `</g><circle r="${RING}" fill="none" stroke="#D3D1C7" stroke-width="11"/>` +
    (part ? `<circle r="${RING}" fill="none" stroke="${done ? '#1D9E75' : '#378ADD'}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${part.toFixed(1)} ${ROUND.toFixed(1)}" transform="rotate(-90)"/>` : '') +
    rect(-31, 93, 62, 27, done ? '#0F6E56' : stage.percent ? '#185FA5' : '#5F5E5A', 13)
  )
}
