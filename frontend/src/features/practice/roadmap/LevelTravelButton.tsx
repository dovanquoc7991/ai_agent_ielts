import { useMemo, useRef } from 'react'
import type { IeltsLevel } from '../../../api'
import { useT } from '../../../i18n/i18nContext'
import { useTheme } from '../../../theme'
import { line, moon, paint, place, rect, shape, stars } from './draw'
import { LEVEL_BANDS } from './levels'
import { cherryTree, cloud } from './scenery'
import { useWidth } from './useWidth'
import { plane } from './vehicles'

/** Wide enough for the map's own proportions; below it the narrow drawings are used. */
export const COMPACT_WIDTH = 520

/** The waiting plane at the end of the track: flies to the next level, or back to the first one from the last. */
export function LevelTravelButton({ to, stations, back, flying, onClick }: { to: IeltsLevel; stations: number; back: boolean; flying: boolean; onClick: () => void }) {
  const { t } = useT()
  const night = useTheme().resolved === 'dark'
  const ref = useRef<HTMLButtonElement>(null)
  const compact = useWidth(ref, 640) < COMPACT_WIDTH
  const width = compact ? 360 : 640
  const textX = compact ? 124 : 215
  const art = useMemo(() => {
    const sky = rect(0, 0, width, 110, night ? 'rgb(20,28,66)' : '#B5D4F4') + (night ? stars([[40, 18], [130, 14], [210, 22], [300, 12], [390, 20], [470, 14], [610, 20], [500, 50], [30, 56]]) + moon(width - 75, 32, 13) : '')
    const clouds = cloud(compact ? 30 : 60, 38, night) + (compact ? '' : cloud(470, 36, night))
    const ground = place(0, 0, shape(`M0 84Q${width * 0.3125} 66 ${width * 0.625} 82T${width} 78V110H0Z`, '#97C459'))
    const trees = compact ? cherryTree(338, 92, 0.6, night) : cherryTree(600, 90, 0.8, night) + cherryTree(24, 94, 0.7, night)
    return paint(sky + clouds + ground + trees + line(`M0 97H${width}`, '#5F5E5A', 4), night)
  }, [night, compact, width])
  const planeArt = useMemo(() => paint(`<g transform="translate(${compact ? 64 : 120} 88) scale(${compact ? 1 : 1.25})">${plane(night)}</g>`, night), [night, compact])
  const title = t(back ? 'vocabRoadmap.flyBack' : 'vocabRoadmap.fly', { level: t(`vocabRoadmap.level.${to}`) })
  const info = t(stations ? 'vocabRoadmap.flyInfo' : 'vocabRoadmap.flyEmpty', { band: LEVEL_BANDS[to], count: stations })

  return (
    <button ref={ref} type="button" className="rm-travel" aria-label={`${title}. ${info}`} onClick={onClick}>
      <svg viewBox={`0 0 ${width} 110`} className={`rm-travel__art${night ? ' is-night' : ''}${compact ? ' is-compact' : ''}`}>
        <g aria-hidden="true" dangerouslySetInnerHTML={{ __html: art }} />
        <g aria-hidden="true" className={flying ? 'rm-plane is-flying' : 'rm-plane'} dangerouslySetInnerHTML={{ __html: planeArt }} />
        <text x={textX} y="50" className="rm-travel__title">{title}</text>
        <text x={textX} y="69" className="rm-travel__info">{info}</text>
      </svg>
    </button>
  )
}
