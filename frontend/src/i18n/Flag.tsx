import { useId } from 'react'
import type { Locale } from './types'

/*
 * Decorative inline flags for the language switcher (flag emoji do not render on Windows).
 * Both are circular: a square, centred crop of the flag clipped to a circle, with a thin ring.
 * The switcher sizes them to the text (about 1.125em).
 */

function FlagUK({ clip }: { clip: string }) {
  // Simplified Union Flag (no counterchanged diagonals): indistinguishable at icon size.
  return (
    <svg viewBox="10 0 40 40" className="flag" data-locale="en" aria-hidden="true" focusable="false">
      <clipPath id={clip}>
        <circle cx="30" cy="20" r="20" />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect width="60" height="40" fill="#012169" />
        <path d="M0,0 L60,40 M60,0 L0,40" stroke="#fff" strokeWidth="8" />
        <path d="M0,0 L60,40 M60,0 L0,40" stroke="#C8102E" strokeWidth="3" />
        <path d="M30,0 v40 M0,20 h60" stroke="#fff" strokeWidth="12" />
        <path d="M30,0 v40 M0,20 h60" stroke="#C8102E" strokeWidth="7" />
      </g>
      <circle className="flag__ring" cx="30" cy="20" r="19.5" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function FlagVN({ clip }: { clip: string }) {
  return (
    <svg viewBox="5 0 20 20" className="flag" data-locale="vi" aria-hidden="true" focusable="false">
      <clipPath id={clip}>
        <circle cx="15" cy="10" r="10" />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect width="30" height="20" fill="#DA251D" />
        {/* The star's points span y 4–18.2 (centre ≈ 11.85): shifted up to centre it at y 10. */}
        <g transform="translate(0,-1.85)">
          <polygon
            fill="#FFCD00"
            points="15,4 16.763,9.427 22.469,9.427 17.853,12.781 19.616,18.208 15,14.854 10.384,18.208 12.147,12.781 7.531,9.427 13.237,9.427"
          />
        </g>
      </g>
      <circle className="flag__ring" cx="15" cy="10" r="9.75" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** The flag shown for a UI language: United Kingdom for English, Vietnam for Vietnamese. */
export function Flag({ locale }: { locale: Locale }) {
  // Several flags share the page (trigger + menu): each needs its own clipPath id.
  const clip = `flag-clip${useId().replace(/:/g, '')}`
  return locale === 'vi' ? <FlagVN clip={clip} /> : <FlagUK clip={clip} />
}
