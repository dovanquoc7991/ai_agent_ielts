import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'

/** Text lines on the sheet: y and the widths of their word runs (gaps of 6 between runs). */
const LINES: Array<{ y: number; runs: number[] }> = [
  { y: 28, runs: [40, 56, 60] },
  { y: 44, runs: [52, 62, 42] },
  { y: 60, runs: [30, 70, 58] },
  { y: 76, runs: [64, 48, 46] },
  { y: 92, runs: [44, 58, 54] },
  { y: 108, runs: [36, 80, 40] },
  { y: 124, runs: [60, 50, 34] },
]
/** Highlighted phrases: line index, run index and tone (error, suggestion, good phrase). */
const MARKS: Array<{ line: number; run: number; tone: 'error' | 'warning' | 'success' }> = [
  { line: 1, run: 1, tone: 'error' },
  { line: 3, run: 0, tone: 'warning' },
  { line: 5, run: 1, tone: 'success' },
]
const SHEET_X = 12
const runX = (runs: number[], i: number) => SHEET_X + 14 + runs.slice(0, i).reduce((s, w) => s + w + 6, 0)

const CRITERIA: Array<{ key: MessageKey; value: number }> = [
  { key: 'home.ai.art.tr', value: 0.7 },
  { key: 'home.ai.art.cc', value: 0.62 },
  { key: 'home.ai.art.lr', value: 0.76 },
  { key: 'home.ai.art.gra', value: 0.58 },
]
const BAR_X = 44
const BAR_W = 140

/**
 * Writing feedback art: an essay sheet that a scan line sweeps, three phrases that light up (error,
 * suggestion, good phrase) with a comment bubble each, four criterion bars that fill in turn and an
 * estimated band chip (ai-feedback.css). The static frame (reduced motion) shows every highlight,
 * bubble, bar and the chip.
 */
export function EssayReviewArt() {
  const { t } = useT()
  return (
    <svg viewBox="0 0 320 236" className="aia" focusable="false" aria-hidden="true">
      <g className="aiw__sheet">
        <rect className="aia__panel" x={SHEET_X} y="8" width="196" height="136" rx="12" />
        {MARKS.map(({ line, run, tone }, i) => {
          const l = LINES[line]
          const x = runX(l.runs, run)
          const w = l.runs[run]
          return (
            <g key={tone} className={`aiw__mark aiw__mark--${tone}`} style={{ animationDelay: `${300 + i * 600}ms` }}>
              <rect className="aiw__mark-bg" x={x - 3} y={l.y - 5} width={w + 6} height="14" rx="4" />
              {tone === 'error' && <path className="aiw__mark-line" d={`M${x} ${l.y + 10}h${w}`} />}
            </g>
          )
        })}
        {LINES.map(({ y, runs }) =>
          runs.map((w, i) => <rect key={`${y}-${i}`} className="aia__line" x={runX(runs, i)} y={y} width={w} height="4" rx="2" />),
        )}
        <rect className="aiw__scan" x={SHEET_X} y="10" width="196" height="3" rx="1.5" />
      </g>
      {MARKS.map(({ line, tone }, i) => {
        const y = LINES[line].y - 10
        return (
          <g key={tone} className={`aiw__bubble aiw__bubble--${tone}`} style={{ animationDelay: `${500 + i * 600}ms` }}>
            <path className="aiw__bubble-bg" d={`M226 ${y}h76a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6h-76a6 6 0 0 1-6-6v-3l-6-3 6-3v-3a6 6 0 0 1 6-6z`} />
            <circle className="aiw__bubble-dot" cx="232" cy={y + 12} r="4" />
            <rect className="aia__line aia__line--strong" x="242" y={y + 7} width="54" height="4" rx="2" />
            <rect className="aia__line" x="242" y={y + 14} width="36" height="4" rx="2" />
          </g>
        )
      })}
      {CRITERIA.map(({ key, value }, i) => {
        const y = 160 + i * 19
        return (
          <g key={key}>
            <text className="aia__text aia__text--label" x="12" y={y + 7}>
              {t(key)}
            </text>
            <rect className="aia__track" x={BAR_X} y={y} width={BAR_W} height="8" rx="4" />
            <rect
              className="aia__bar aiw__bar"
              x={BAR_X}
              y={y}
              width={Math.round(BAR_W * value)}
              height="8"
              rx="4"
              style={{ animationDelay: `${2200 + i * 250}ms` }}
            />
          </g>
        )
      })}
      <g className="aiw__chip">
        <rect className="aia__chip" x="198" y="178" width="110" height="36" rx="18" />
        <text className="aia__text aia__text--chip" x="253" y="201" textAnchor="middle">
          {t('home.ai.art.band')}
        </text>
      </g>
    </svg>
  )
}
