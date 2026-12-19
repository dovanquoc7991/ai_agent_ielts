import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useT } from '../../../i18n/i18nContext'
import { useTheme } from '../../../theme'
import { dot, line, paint, place, shape, rect, sleepers } from './draw'
import { cherryTree, LANDMARKS } from './scenery'
import { stationBuilding } from './stationBuilding'
import { useWidth } from './useWidth'
import { train } from './vehicles'

/** Distance of the outer stations from the edges, and how close the train may come to them. */
const EDGE = 52
const LIMIT = 34

const tuft = (x: number, y: number) => line(`M${x} ${y}l-3-6M${x} ${y}v-8M${x} ${y}l3-6`, '#639922', 1.8) + dot(x + 6, y - 3, 1.7, '#D4537E')

/** Buildings of the stops, in turn. */
const BUILDINGS = [5, 0, 6]

/** Track, its stations and what grows between them; wider screens get more of it. */
function trackArt(width: number, stops: number[], night: boolean): string {
  const bows = Math.max(2, Math.round(width / 170))
  const step = width / bows
  const d = 'M0 62' + Array.from({ length: bows }, (_, i) => `q${step / 2} ${i % 2 ? 6 : -6} ${step} 0`).join('')
  const roadside: ((x: number) => string)[] = [
    (x) => cherryTree(x, 55, 0.4, night),
    (x) => tuft(x, 57),
    (x) => place(x, 56, shape('M-22-20l22-16 22 16Z', '#993C1D') + rect(-17, -20, 34, 20, '#FAC775') + rect(-4, -12, 8, 12, '#854F0B'), 0.55),
    (x) => cherryTree(x, 56, 0.5, night),
    (x) => place(x, 56, night ? LANDMARKS[2](true) : shape('M-11 0l5-34h12l5 34Z', '#B4B2A9') + shape('M-8-34l8-9 8 9Z', '#D85A30') + line('M0-32l17-17M0-32l-17 17M0-32l17 17M0-32l-17-17', '#854F0B', 3), 0.55),
    (x) => tuft(x, 56),
  ]
  let art = sleepers(d, 11, '3 6') + line(d, '#888780', 6) + line(d, '#F1EFE8', 2.8)
  let next = 0
  for (let j = 0; j < stops.length - 1; j++) {
    const from = stops[j] + 52
    const to = stops[j + 1] - 48
    const count = Math.max(1, Math.floor((to - from) / 46) + 1)
    for (let i = 0; i < count; i++) art += roadside[next++ % roadside.length](count > 1 ? from + ((to - from) / (count - 1)) * i : (from + to) / 2)
  }
  return paint(art + stops.map((x, i) => place(x, 36, stationBuilding(BUILDINGS[i % BUILDINGS.length], i, night), 0.46)).join(''), night)
}

export interface TrackPack {
  slug: string
  name: string
  range: string | null
}

/** Longest label that fits under a stop spaced `gap` pixels from the next. */
const clip = (text: string, gap: number) => {
  const max = Math.max(6, Math.floor(gap / 7.5))
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** The pack switch: a track as wide as the page with one station per pack (2 or more). The learner drags the train, or taps a station. */
export function LevelTrack({ packs, value, onChange }: { packs: TrackPack[]; value: number; onChange: (index: number) => void }) {
  const { t } = useT()
  const night = useTheme().resolved === 'dark'
  const ref = useRef<SVGSVGElement>(null)
  const width = useWidth(ref, 640)
  const [drag, setDrag] = useState<number | null>(null)
  const held = useRef(false)
  const stops = useMemo(() => packs.map((_, i) => EDGE + ((width - 2 * EDGE) * i) / (packs.length - 1)), [width, packs])
  const art = useMemo(() => trackArt(width, stops, night), [width, stops, night])
  const trainArt = useMemo(() => paint(place(6, 62, train(night), 0.5), night), [night])
  const current = value
  const gap = (width - 2 * EDGE) / (packs.length - 1)

  const pointerX = (e: PointerEvent<SVGSVGElement>) => Math.max(LIMIT, Math.min(width - LIMIT, e.clientX - e.currentTarget.getBoundingClientRect().left))
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    held.current = true
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onUp = (e: PointerEvent<SVGSVGElement>) => {
    if (!held.current) return
    held.current = false
    setDrag(null)
    const x = pointerX(e)
    const near = stops.reduce((best, stop, i) => (Math.abs(stop - x) < Math.abs(stops[best] - x) ? i : best), 0)
    if (near !== current) onChange(near)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return // browser shortcuts
    const last = packs.length - 1
    const to = { ArrowRight: current + 1, ArrowUp: current + 1, ArrowLeft: current - 1, ArrowDown: current - 1, Home: 0, End: last }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const next = Math.max(0, Math.min(last, to))
    if (next !== current) onChange(next)
  }

  return (
    <svg
      ref={ref}
      className="rm-levels"
      viewBox={`0 0 ${width} 100`}
      role="slider"
      tabIndex={0}
      aria-label={t('vocabRoadmap.pickPack')}
      aria-valuemin={1}
      aria-valuemax={packs.length}
      aria-valuenow={current + 1}
      aria-valuetext={packs[current].range ? t('vocabRoadmap.packValue', { name: packs[current].name, range: packs[current].range }) : packs[current].name}
      onPointerDown={onDown}
      onPointerMove={(e) => held.current && setDrag(pointerX(e))}
      onPointerUp={onUp}
      onPointerCancel={() => {
        held.current = false
        setDrag(null)
      }}
      onKeyDown={onKeyDown}
    >
      <g dangerouslySetInnerHTML={{ __html: art }} />
      {packs.map((pack, i) => (
        <g key={pack.slug} textAnchor="middle">
          <title>{pack.name}</title>
          <text x={stops[i]} y="83" className="rm-levels__name">{clip(pack.name, gap)}</text>
          {pack.range && <text x={stops[i]} y="97" className="rm-levels__band">{clip(pack.range, gap)}</text>}
        </g>
      ))}
      {/* A new width puts the train in place at once instead of driving it there. */}
      <g key={width} className={drag === null ? 'rm-levels__train' : undefined} style={{ transform: `translateX(${drag ?? stops[current]}px)` }} dangerouslySetInnerHTML={{ __html: trainArt }} />
    </svg>
  )
}
