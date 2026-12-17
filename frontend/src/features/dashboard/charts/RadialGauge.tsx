import type { ReactNode } from 'react'
import { PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer } from 'recharts'
import { useReducedMotion } from '../../../theme/useReducedMotion'
import { useTokenColors } from './useTokenColors'

export interface RadialGaugeProps {
  value: number
  /** Drawn as a thin outer ring so the gap to the value is visible. */
  target: number
  max: number
  /** Real text in the middle (e.g. the current band). */
  center: ReactNode
  summary: string
  size?: number
}

/** A 240° gauge: outer ring = target, inner ring = current value. Decorative SVG + text summary. */
export function RadialGauge({ value, target, max, center, summary, size = 168 }: RadialGaugeProps) {
  const reduced = useReducedMotion()
  const colors = useTokenColors(['primary-text', 'border-strong', 'neutral-soft'])
  // RadialBarChart draws the first entry innermost.
  const data = [
    { name: 'value', value, fill: colors['primary-text'] },
    { name: 'target', value: target, fill: colors['border-strong'] },
  ]

  return (
    <div className="dh-chart dh-gauge" style={{ width: size, height: size }}>
      <div aria-hidden="true" className="dh-chart__svg">
        <ResponsiveContainer width="100%" height={size} initialDimension={{ width: size, height: size }}>
          <RadialBarChart
            accessibilityLayer={false}
            data={data}
            innerRadius="58%"
            outerRadius="100%"
            startAngle={210}
            endAngle={-30}
            barCategoryGap="18%"
          >
            <PolarAngleAxis type="number" domain={[0, max]} tick={false} axisLine={false} />
            <RadialBar
              dataKey="value"
              cornerRadius={8}
              background={{ fill: colors['neutral-soft'] }}
              isAnimationActive={!reduced}
            />
          </RadialBarChart>
        </ResponsiveContainer>
      </div>
      <div className="dh-gauge__center" aria-hidden="true">
        {center}
      </div>
      <p className="visually-hidden">{summary}</p>
    </div>
  )
}
