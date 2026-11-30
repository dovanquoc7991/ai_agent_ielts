import type { CSSProperties } from 'react'
import { useT } from '../../../i18n/i18nContext'

/** Waveform bar heights (px), centred on y 60; 12 bars keep the paint cost low. */
const WAVE = [14, 28, 42, 24, 50, 32, 18, 38, 52, 26, 44, 20]
/** Index of the transcript word underlined as a pronunciation tip. */
const TIP_WORD = 3
/**
 * The tip word starts at TIP_X and is fitted to TIP_W (textLength, spacing only) so the SVG underline
 * matches it in any font; the words before it end just left of TIP_X, the words after flow on.
 */
const TIP_X = 122
const TIP_W = 62
const wordDelay = (i: number) => ({ animationDelay: `${i * 300}ms` })
/** Gauges: centre x, label key and value (share of the ring). */
const GAUGES = [
  { cx: 44, label: 'home.ai.art.fluency', value: 0.72 },
  { cx: 180, label: 'home.ai.art.pronunciation', value: 0.64 },
] as const

/**
 * Speaking feedback art: a microphone with pulsing rings, a bouncing waveform, transcript words that
 * appear one by one (one underlined as a pronunciation tip, the underline fading in with it) and two gauges that sweep to a value
 * (ai-feedback.css). The static frame (reduced motion) shows the full transcript and filled gauges.
 */
export function SpeakingReviewArt() {
  const { t } = useT()
  const words = t('home.ai.art.transcript').split(' ')
  const before = words.slice(0, TIP_WORD)
  const after = words.slice(TIP_WORD + 1)
  return (
    <svg viewBox="0 0 320 236" className="aia" focusable="false" aria-hidden="true">
      <circle className="aisp__ring" cx="48" cy="60" r="30" />
      <circle className="aisp__ring" cx="48" cy="60" r="30" style={{ animationDelay: '1s' }} />
      <g className="aisp__mic">
        <circle className="aisp__disc" cx="48" cy="60" r="30" />
        <rect className="aia__fill" x="40" y="38" width="16" height="30" rx="8" />
        <path className="aia__stroke" d="M34 58a14 14 0 0 0 28 0M48 72v10M40 82h16" />
      </g>
      {WAVE.map((h, i) => (
        <rect
          key={i}
          className="aia__bar aisp__wave"
          x={100 + i * 17}
          y={60 - h / 2}
          width="7"
          height={h}
          rx="3"
          style={{ animationDelay: `${(i % 6) * 120}ms` }}
        />
      ))}
      <rect className="aia__panel" x="12" y="108" width="296" height="44" rx="12" />
      <text className="aia__text aisp__transcript" x={TIP_X - 4} y="135" textAnchor="end">
        {before.map((w, i) => (
          <tspan key={i} className="aisp__word" style={wordDelay(i)}>
            {i > 0 ? ` ${w}` : w}
          </tspan>
        ))}
      </text>
      <text className="aia__text aisp__transcript" x={TIP_X} y="135">
        <tspan className="aisp__word aisp__word--tip" textLength={TIP_W} lengthAdjust="spacing" style={wordDelay(TIP_WORD)}>
          {words[TIP_WORD]}
        </tspan>
        {after.map((w, i) => (
          <tspan key={i} className="aisp__word" style={wordDelay(TIP_WORD + 1 + i)}>
            {` ${w}`}
          </tspan>
        ))}
      </text>
      <rect className="aisp__word aisp__tip-line" x={TIP_X} y="139" width={TIP_W} height="2" rx="1" style={wordDelay(TIP_WORD)} />
      {GAUGES.map(({ cx, label, value }, i) => (
        <g key={label}>
          <circle className="aia__track-ring" cx={cx} cy="196" r="22" />
          <circle
            className="aia__ring aisp__gauge"
            cx={cx}
            cy="196"
            r="22"
            pathLength="1"
            style={{ '--ai-off': 1 - value, animationDelay: `${2400 + i * 300}ms` } as CSSProperties}
          />
          <circle className="aia__dot" cx={cx} cy="196" r="6" />
          <text className="aia__text aia__text--label" x={cx + 32} y="192">
            {t(label)}
          </text>
          <rect className="aia__line aia__line--strong" x={cx + 32} y="200" width="48" height="4" rx="2" />
        </g>
      ))}
    </svg>
  )
}
