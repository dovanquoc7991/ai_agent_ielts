import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useReducedMotion } from '../../../theme/useReducedMotion'
import { useTokenColors } from './useTokenColors'

export interface TrendSeries {
  key: string
  name: string
  /** Design token name, e.g. "primary". */
  token: string
  /** Dashed stroke, so series differ by more than colour. */
  dashed?: boolean
}

export interface TrendLineProps {
  data: ({ label: string } & Record<string, number | string>)[]
  series: TrendSeries[]
  domain: [number, number]
  /** Formats values in the tooltip (e.g. bands as "6.0"). */
  formatValue?: (value: number) => string
  summary: string
  height?: number
}

/**
 * Line chart over time. The SVG is hidden from assistive technology: `summary` and the visible legend
 * carry the data, the tooltip is a pointer-only extra.
 */
export function TrendLine({ data, series, domain, formatValue = String, summary, height = 240 }: TrendLineProps) {
  const reduced = useReducedMotion()
  const colors = useTokenColors(['border', 'text-muted', 'surface-raised', 'text', ...series.map((s) => s.token)])
  const ticks: number[] = []
  for (let v = domain[0]; v <= domain[1]; v += 1) ticks.push(v)

  return (
    <div className="dh-chart dh-trend">
      <div aria-hidden="true" className="dh-chart__svg">
        <ResponsiveContainer width="100%" height={height} initialDimension={{ width: 480, height }}>
          <LineChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
            <CartesianGrid stroke={colors.border} vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: colors['text-muted'], fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: colors.border }}
              interval="preserveStartEnd"
            />
            <YAxis
              domain={domain}
              ticks={ticks}
              tick={{ fill: colors['text-muted'], fontSize: 12 }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              isAnimationActive={!reduced}
              contentStyle={{
                background: colors['surface-raised'],
                border: `1px solid ${colors.border}`,
                borderRadius: 8,
                color: colors.text,
              }}
              labelStyle={{ color: colors.text }}
              formatter={(value) => (typeof value === 'number' ? formatValue(value) : value)}
            />
            {series.map((s) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.name}
                stroke={colors[s.token]}
                strokeWidth={s.dashed ? 2 : 3}
                strokeDasharray={s.dashed ? '6 4' : undefined}
                dot={{ r: 3, fill: colors[s.token] }}
                activeDot={{ r: 5 }}
                isAnimationActive={!reduced}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="visually-hidden">{summary}</p>
    </div>
  )
}
