import { sparkle } from './sparkle'

/**
 * Slide 2: an essay card with highlighted sentences, an "AI" chip with sparkles, a band badge and
 * comment bubbles (decorative). While the slide is active a highlight scans the lines, a typing cursor
 * blinks, the bubbles pop in one after another and the badge floats (hero-slider.css; static under
 * reduced motion).
 */
export function EssayFeedbackArt() {
  return (
    <svg viewBox="0 0 360 280" className="sart" focusable="false" aria-hidden="true">
      <g className="sart__in">
        <rect className="sart__panel" x="24" y="30" width="236" height="230" rx="18" />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <rect
            key={i}
            className={i === 1 || i === 4 ? 'sart__line sart__line--mark' : 'sart__line'}
            x="46"
            y={60 + i * 26}
            width={i % 3 === 2 ? 140 : 190}
            height="10"
            rx="5"
          />
        ))}
        {/* Reading highlight: hidden until it sweeps down over the lines. */}
        <rect className="sart__scan" x="38" y="52" width="206" height="26" rx="8" />
        {/* Typing cursor after the last short line. */}
        <rect className="sart__cursor" x="192" y="186" width="3" height="18" rx="1.5" />
      </g>
      <g className="sart__pop" style={{ animationDelay: '150ms' }}>
        <rect className="sart__chip" x="6" y="8" width="58" height="30" rx="15" />
        <text className="sart__text sart__text--chip" x="35" y="28" textAnchor="middle">
          AI
        </text>
        <path className="sart__sparkle" d={sparkle(76, 12, 8)} />
        <path className="sart__sparkle" d={sparkle(84, 34, 5)} />
      </g>
      <g className="sart__pop">
        <g className="sart__float">
          <rect className="sart__badge" x="196" y="14" width="140" height="44" rx="22" />
          <text className="sart__text sart__text--badge" x="266" y="42" textAnchor="middle">
            Band 6.5
          </text>
        </g>
      </g>
      <g className="sart__pop" style={{ animationDelay: '450ms' }}>
        <path className="sart__bubble" d="M236 108h96a12 12 0 0 1 12 12v30a12 12 0 0 1-12 12h-70l-14 14v-14h-12a12 12 0 0 1-12-12v-30a12 12 0 0 1 12-12z" />
        <rect className="sart__line" x="244" y="124" width="80" height="8" rx="4" />
        <rect className="sart__line" x="244" y="140" width="56" height="8" rx="4" />
      </g>
      <g className="sart__pop" style={{ animationDelay: '750ms' }}>
        <path className="sart__bubble sart__bubble--accent" d="M250 190h76a12 12 0 0 1 12 12v24a12 12 0 0 1-12 12h-76a12 12 0 0 1-12-12v-24a12 12 0 0 1 12-12z" />
        <rect className="sart__line sart__line--on-accent" x="256" y="208" width="60" height="8" rx="4" />
      </g>
    </svg>
  )
}
