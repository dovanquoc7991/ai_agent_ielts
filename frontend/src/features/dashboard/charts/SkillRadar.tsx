import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from 'recharts'
import { useReducedMotion } from '../../../theme/useReducedMotion'
import { useTokenColors } from './useTokenColors'

export interface SkillRadarProps {
  data: { label: string; band: number }[]
  max?: number
  summary: string
  height?: number
}

/** Radar of band per skill. Decorative SVG + text summary. */
export function SkillRadar({ data, max = 9, summary, height = 260 }: SkillRadarProps) {
  const reduced = useReducedMotion()
  const colors = useTokenColors(['primary-text', 'border', 'text-muted'])

  return (
    <div className="dh-chart dh-radar">
      <div aria-hidden="true" className="dh-chart__svg">
        <ResponsiveContainer width="100%" height={height} initialDimension={{ width: height, height }}>
          <RadarChart accessibilityLayer={false} data={data} outerRadius="72%">
            <PolarGrid stroke={colors.border} />
            <PolarAngleAxis dataKey="label" tick={{ fill: colors['text-muted'], fontSize: 13 }} />
            <PolarRadiusAxis domain={[0, max]} tick={false} axisLine={false} tickCount={4} />
            <Radar
              dataKey="band"
              stroke={colors['primary-text']}
              strokeWidth={2}
              fill={colors['primary-text']}
              fillOpacity={0.22}
              dot={{ r: 3, fill: colors['primary-text'] }}
              isAnimationActive={!reduced}
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <p className="visually-hidden">{summary}</p>
    </div>
  )
}
