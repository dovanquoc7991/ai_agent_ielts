import { memo, useMemo, useRef } from 'react'
import { Link } from 'react-router'
import type { RoadmapStage } from '../../../api'
import { useInView } from '../../../components/motion/useInView'
import { useT } from '../../../i18n/i18nContext'
import { useTheme } from '../../../theme'
import { line, paint, place, rect, shape, sleepers } from './draw'
import { stageName, stagePath } from './levels'
import { COMPACT_WIDTH } from './LevelTravelButton'
import { butterfly, cherryTree, dandelion, firefly, grass, lantern, LANDMARKS, petal } from './scenery'
import { stationArt } from './stationArt'
import { buildingStyles, themeOf } from './stationScene'
import { alongTrack, pathOf, trackLayout } from './trackPath'
import { stopsOf, type Stop } from './upcoming'
import { useWidth } from './useWidth'
import { train } from './vehicles'

/** The station picture is drawn at this size on phones. */
const COMPACT_SCALE = 0.62
/** Pictures this close to the screen are drawn; the map has 100 stations. */
const NEAR = '1200px'

interface Spot {
  x: number
  y: number
  right: boolean
}

/** Trees, landmarks and grass around station `i`. */
function surroundings(i: number, { y, right }: Spot, compact: boolean, night: boolean): string {
  const mark = LANDMARKS[i % LANDMARKS.length](night)
  if (compact) return place(right ? 316 : 44, y + 148, mark, 0.85) + cherryTree(right ? 28 : 332, y + 106, 0.65, night) + grass(right ? 60 : 300, y + 112, night) + grass(right ? 280 : 82, y + 152, night)
  const small = LANDMARKS[(i + 3) % LANDMARKS.length](night)
  return (
    place(right ? 590 : 50, y + 158, mark, 1.15) +
    cherryTree(right ? 535 : 108, y + 172, 0.8 + (i % 3) * 0.1, night) +
    cherryTree(right ? 55 : 585, y + 92, 0.9, night) +
    grass(right ? 120 : 520, y + 78, night) +
    grass(right ? 30 : 612, y + 48, night) +
    grass(right ? 480 : 162, y + 176, night) +
    (i % 2 ? cherryTree(right ? 112 : 528, y + 66, 0.5, night) : place(right ? 105 : 530, y + 66, small, 0.8))
  )
}

/** What moves by day, kept below the names: petals off the tree under the station, a butterfly and a dandelion seed. */
function dayLife(i: number, { y, right }: Spot, compact: boolean): string {
  if (compact) return butterfly(right ? 60 : 230, y + 122, i) + petal(right ? 22 : 326, y + 90, i)
  const tree = right ? 535 : 108
  return (
    [-20, 4, 22].map((dx, n) => petal(tree + dx, y + 130 + n * 6, i + n * 2)).join('') +
    butterfly(right ? 150 : 430, y + 118, i) +
    dandelion(right ? 60 : 400, y + 178, i)
  )
}

const fireflies = (i: number, y: number, width: number) =>
  Array.from({ length: 6 }, (_, j) => firefly((((i * 97 + j * 113) % 600) + 20) * (width / 640), y + 60 + ((j * 37 + i * 19) % 120), j * 1.1 + i * 0.4)).join('')

/** Breaks a name into at most four lines. */
function nameLines(name: string, max: number): string[] {
  const lines: string[] = ['']
  for (const word of name.split(/\s+/)) {
    const last = lines[lines.length - 1]
    if (!last) lines[lines.length - 1] = word
    else if (last.length + word.length < max) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines.length > 4 ? [...lines.slice(0, 3), `${lines[3]}…`] : lines
}

interface StationProps {
  stage: Stop
  index: number
  spot: Spot
  style: number
  level: number
  compact: boolean
  width: number
  night: boolean
  next: boolean
}

const Station = memo(function Station({ stage, index, spot, style, level, compact, width, night, next }: StationProps) {
  const { t, locale } = useT()
  const ref = useRef<SVGGElement>(null)
  const inView = useInView(ref)
  const near = useInView(ref, 0, NEAR)
  const { x, y, right } = spot
  const around = useMemo(() => (near ? paint(surroundings(index, spot, compact, night) + (night ? '' : dayLife(index, spot, compact)), night) : ''), [near, index, spot, compact, night])
  const art = useMemo(() => (near ? paint(stationArt(stage, index, style, level, night), night) : ''), [near, stage, index, style, level, night])
  const lights = useMemo(() => (near && night ? paint(fireflies(index, y, width), night) : ''), [near, index, y, width, night])
  const name = stageName(stage, locale)
  const status = t(`vocabRoadmap.status.${stage.status}`)
  const side = right ? -1 : 1
  const textX = x + side * (compact ? 78 : 124)
  const room = (right ? textX : width - textX) - 8
  const lineHeight = compact ? 19 : 23
  const lines = nameLines(name, Math.floor(room / (compact ? 8 : 9.6)))
  const soon = stage.status === 'SOON'
  const station = (
    <>
      <g transform={`translate(${x} ${y}) scale(${compact ? COMPACT_SCALE : 1})`}>
        <g dangerouslySetInnerHTML={{ __html: art }} />
        <circle className="rm-station__focus" r="119" />
        <text y="112" textAnchor="middle" className="rm-station__percent">{soon ? t('vocabRoadmap.soonBadge') : `${stage.percent}%`}</text>
      </g>
      <text x={textX} y={y - 16} textAnchor={right ? 'end' : 'start'} className="rm-station__status">{t('vocabRoadmap.station', { n: index + 1, status })}</text>
      <text y={y + 7} textAnchor={right ? 'end' : 'start'} className="rm-station__name">
        {lines.map((part, n) => (
          <tspan key={n} x={textX} dy={n ? lineHeight : 0}>{part}</tspan>
        ))}
      </text>
      {stage.word_count !== undefined && (
        <text x={textX} y={y + 7 + lines.length * lineHeight} textAnchor={right ? 'end' : 'start'} className="rm-station__words">{t('vocabRoadmap.stationWords', { count: stage.word_count })}</text>
      )}
    </>
  )
  return (
    <g ref={ref} className={inView ? undefined : 'rm-paused'}>
      <g aria-hidden="true" dangerouslySetInnerHTML={{ __html: around }} />
      {soon ? (
        <g className="rm-station is-soon" role="img" aria-label={t('vocabRoadmap.soonLabel', { n: index + 1, name })}>{station}</g>
      ) : (
        <Link to={stagePath(stage.id)} className="rm-station" data-next={next || undefined} aria-label={t('vocabRoadmap.stationLabelWords', { n: index + 1, name, words: stage.word_count ?? 0, percent: stage.percent, status })}>{station}</Link>
      )}
      {lights && <g aria-hidden="true" dangerouslySetInnerHTML={{ __html: lights }} />}
    </g>
  )
})

/** The winding railway of one pack: every stage is a station with its own building, scene and progress ring. `waiting` adds the IELTS stations whose words are on the way. */
export function RoadmapMap({ stages, packName, packIndex, waiting }: { stages: RoadmapStage[]; packName: string; packIndex: number; waiting: boolean }) {
  const { t } = useT()
  const night = useTheme().resolved === 'dark'
  const ref = useRef<SVGSVGElement>(null)
  const compact = useWidth(ref, 640) < COMPACT_WIDTH
  const stops = useMemo<Stop[]>(() => (waiting ? stopsOf(stages) : stages), [stages, waiting])
  const track = useMemo(() => trackLayout(stops.length, compact), [stops.length, compact])
  const styles = useMemo(() => buildingStyles(stops.map((s) => themeOf(s.topic))), [stops])
  const nextStop = stages.findIndex((s) => s.percent < 100)

  const ground = useMemo(() => {
    const hills = track.stations
      .map(({ y }, i) => shape(`M0 ${y + 30}Q${120 + ((i * 23) % 160)} ${y - 40} 340 ${y + 20}T640 ${y - 10}V${y + 150}Q400 ${y + 190} 0 ${y + 130}Z`, i % 2 ? '#D5E8BC' : '#C0DD97'))
      .join('')
    const k = compact ? 0.75 : 1
    const rails = track.stretches.map((curves, i) => {
      const d = pathOf(curves)
      return sleepers(d, 21 * k, '4 10') + line(d, stops[i].percent === 100 ? '#1D9E75' : '#888780', 11 * k) + line(d, '#F1EFE8', 5 * k)
    })
    return paint(rect(0, 0, track.width, track.height, '#EAF3DE') + `<g transform="scale(${track.width / 640} 1)">${hills}</g>` + rails.join(''), night)
  }, [track, stops, compact, night])

  const onTop = useMemo(() => {
    const lamps = night
      ? track.stretches.slice(0, -1).flatMap((curves) =>
          [0.4, 0.62].map((share, j) => {
            const p = alongTrack(curves, share)
            return lantern(p.x + (j ? 20 : -20), p.y + (j ? 8 : -6))
          }),
        )
      : []
    // The train waits halfway to the first unfinished station; it has not left yet when that is the first one.
    if (nextStop === 0) return paint(lamps.join(''), night)
    const p = alongTrack(track.stretches[nextStop < 0 ? stages.length - 1 : nextStop - 1], 0.5)
    const left = Math.abs(p.angle) > 90
    const k = compact ? 0.8 : 1
    const waiting = `<g transform="translate(${p.x} ${p.y}) rotate(${left ? p.angle - 180 : p.angle}) scale(${left ? -k : k} ${k}) translate(14 -2)">${train(night, true)}</g>`
    return paint(lamps.join('') + waiting, night)
  }, [track, stages.length, nextStop, compact, night])

  return (
    <svg ref={ref} className={`rm-map${compact ? ' is-compact' : ''}${night ? ' is-night' : ''}`} viewBox={`0 0 ${track.width} ${track.height}`} role="group" aria-label={t('vocabRoadmap.map', { name: packName })}>
      <g aria-hidden="true" dangerouslySetInnerHTML={{ __html: ground }} />
      {stops.map((stage, i) => (
        <Station
          key={stage.id}
          stage={stage}
          index={i}
          spot={track.stations[i]}
          style={styles[i]}
          level={packIndex % 3}
          compact={compact}
          width={track.width}
          night={night}
          next={i === nextStop}
        />
      ))}
      <g aria-hidden="true" className="rm-ontop" dangerouslySetInnerHTML={{ __html: onTop }} />
    </svg>
  )
}
