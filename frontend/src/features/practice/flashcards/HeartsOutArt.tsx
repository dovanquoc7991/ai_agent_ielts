/**
 * Illustration for "no hearts left today": a heart split in two on a soft shadow. Decorative only: the title and text next to it carry the meaning.
 */
export function HeartsOutArt() {
  return (
    <svg viewBox="0 0 240 180" className="fc-hearts-art" focusable="false" aria-hidden="true">
      <ellipse cx="120" cy="158" rx="70" ry="9" className="fc-hearts-art__shadow" />
      {/* Left half, tipped over to the left */}
      <g transform="rotate(-9 108 100)">
        <path d="M112 146 62 98C42 79 52 50 76 45c14-3 28 3 36 15l-9 15 12 14-10 16 7 14 4 14Z" className="fc-hearts-art__half" />
        <path d="M80 56c-8 1-14 7-15 15" className="fc-hearts-art__shine" />
      </g>
      {/* Right half, tipped over to the right */}
      <g transform="rotate(9 132 100)">
        <path d="M128 146 178 98c20-19 10-48-14-53-14-3-28 3-36 15l9 15-12 14 10 16-7 14-4 14Z" className="fc-hearts-art__half fc-hearts-art__half--right" />
      </g>
      <circle cx="120" cy="86" r="2.5" className="fc-hearts-art__drop" />
      <circle cx="116" cy="102" r="2" className="fc-hearts-art__drop" />
    </svg>
  )
}
