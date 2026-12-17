import { useMemo } from 'react'
import type { RoadmapStage } from '../../../api'
import { IELTS_LEVELS, type IeltsLevel } from '../../../api'
import { useTheme } from '../../../theme'
import { useT } from '../../../i18n/i18nContext'
import { paint } from './draw'
import { RoadmapDefs } from './RoadmapDefs'
import { stationArt } from './stationArt'
import { buildingStyles, themeOf } from './stationScene'
import './roadmap.css'

/** One station as drawn on the roadmap: its building and scene in a round frame, with the progress ring. */
export function StationPicture({ topic, level, percent, status }: Pick<RoadmapStage, 'topic' | 'percent' | 'status'> & { level: IeltsLevel }) {
  const { t } = useT()
  const night = useTheme().resolved === 'dark'
  const art = useMemo(() => {
    const [style] = buildingStyles([themeOf(topic)])
    return paint(stationArt({ topic, percent }, style, style, IELTS_LEVELS.indexOf(level), night), night)
  }, [topic, percent, level, night])
  return (
    <div className="rm-picture">
      <RoadmapDefs />
      <svg viewBox="-115 -115 230 236" role="img" aria-label={`${percent}%, ${t(`vocabRoadmap.status.${status}`)}`}>
        <g dangerouslySetInnerHTML={{ __html: art }} />
        <text y="112" textAnchor="middle" className="rm-station__percent">{percent}%</text>
      </svg>
    </div>
  )
}
