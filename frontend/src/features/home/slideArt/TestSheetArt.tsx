import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'

const SKILLS: Array<{ label: MessageKey; width: number }> = [
  { label: 'home.art.listening', width: 0.78 },
  { label: 'home.art.reading', width: 0.64 },
  { label: 'home.art.writing', width: 0.52 },
  { label: 'home.art.speaking', width: 0.7 },
]

/**
 * Slide 1: a test sheet with a checked answer row, four skill bars, a timer and a floating band-score
 * card (decorative). While the slide is active the bars grow, the timer hand turns, the answer is
 * ticked and the back sheet and score card float gently (hero-slider.css; static under reduced motion).
 */
export function TestSheetArt() {
  const { t } = useT()
  return (
    <svg viewBox="0 0 360 280" className="sart" focusable="false" aria-hidden="true">
      <rect className="sart__panel sart__panel--back sart__float sart__float--slow" x="40" y="22" width="296" height="240" rx="18" />
      <g className="sart__in">
        <rect className="sart__panel" x="24" y="34" width="296" height="232" rx="18" />
        <rect className="sart__line" x="48" y="58" width="120" height="10" rx="5" />
        {/* Answered question: a ticked box and its line. */}
        <g className="sart__pop" style={{ animationDelay: '300ms' }}>
          <rect className="sart__checkbox" x="48" y="76" width="14" height="14" rx="4" />
          <path className="sart__check" d="M51.5 83l2.6 2.6 4.6-5.2" />
          <rect className="sart__line sart__line--mark" x="70" y="79" width="104" height="8" rx="4" />
        </g>
        <g className="sart__pop">
          <g transform="translate(270 63)">
            <circle className="sart__ring" r="20" />
            <path className="sart__stroke sart__stroke--accent" d="M0 0 L7 5" />
            {/* Minute hand. The invisible circle centres the group's box on the dial, so it turns about the centre. */}
            <g className="sart__spin">
              <circle r="14" fill="none" />
              <path className="sart__stroke sart__stroke--accent" d="M0 -12 V0" />
            </g>
          </g>
        </g>
        {SKILLS.map((s, i) => {
          const y = 112 + i * 36
          return (
            <g key={s.label}>
              <text className="sart__text" x="48" y={y}>
                {t(s.label)}
              </text>
              <rect className="sart__track" x="48" y={y + 8} width="248" height="10" rx="5" />
              <rect
                className={i === 1 ? 'sart__bar sart__bar--primary' : 'sart__bar'}
                x="48"
                y={y + 8}
                width={248 * s.width}
                height="10"
                rx="5"
                style={{ animationDelay: `${i * 90}ms` }}
              />
            </g>
          )
        })}
      </g>
      {/* Band score card, floating over the sheet's lower right corner. */}
      <g className="sart__pop" style={{ animationDelay: '500ms' }}>
        <g className="sart__float">
          <rect className="sart__chip" x="226" y="236" width="122" height="40" rx="20" />
          <text className="sart__text sart__text--chip" x="287" y="261" textAnchor="middle">
            Band 7.5
          </text>
        </g>
      </g>
    </svg>
  )
}
