import type { ReactNode } from 'react'
import { Pie, PieChart, ResponsiveContainer } from 'recharts'
import { useReducedMotion } from '../../../theme/useReducedMotion'
import { useTokenColors } from './useTokenColors'

export interface DonutSegment {
  key: string
  value: number
  /** Design token name, e.g. "primary". */
  token: string
}

export interface DonutChartProps {
  segments: DonutSegment[]
  /** Key value shown as real text in the middle (e.g. "7 / 10"). */
  center: ReactNode
  /** Visually hidden text equivalent of the chart. */
  summary: string
  size?: number
}

/** Ring / donut. With no value at all, a full track ring is drawn. Decorative SVG + text summary. */
export function DonutChart({ segments, center, summary, size = 148 }: DonutChartProps) {
  const reduced = useReducedMotion()
  const colors = useTokenColors(['neutral-soft', ...segments.map((s) => s.token)])
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0)
  const data =
    total > 0
      ? segments.filter((s) => s.value > 0).map((s) => ({ name: s.key, value: s.value, fill: colors[s.token] }))
      : [{ name: 'track', value: 1, fill: colors['neutral-soft'] }]
  const thickness = Math.round(size * 0.12)

  return (
    <div className="dh-chart dh-donut" style={{ width: size, height: size }}>
      <div aria-hidden="true" className="dh-chart__svg">
        <ResponsiveContainer width="100%" height={size} initialDimension={{ width: size, height: size }}>
          <PieChart accessibilityLayer={false}>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius={size / 2 - thickness}
              outerRadius={size / 2}
              startAngle={90}
              endAngle={-270}
              paddingAngle={data.length > 1 ? 2 : 0}
              cornerRadius={data.length > 1 ? 4 : 0}
              stroke="none"
              isAnimationActive={!reduced}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="dh-donut__center" aria-hidden="true">
        {center}
      </div>
      <p className="visually-hidden">{summary}</p>
    </div>
  )
}
