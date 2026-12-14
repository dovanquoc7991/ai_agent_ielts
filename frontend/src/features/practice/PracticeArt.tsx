/* Hand-drawn card illustrations for the Practice page (decorative, hidden from assistive tech). */

interface ArtProps {
  className?: string
}

/** Two violet flashcards in 3D with "Aa". */
export function FlashcardArt({ className }: ArtProps) {
  return (
    <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 120 120">
      <defs>
        <linearGradient id="practice-art-fc" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a98bff" />
          <stop offset="1" stopColor="#6d3df2" />
        </linearGradient>
      </defs>
      <g transform="rotate(-16 60 64)">
        <rect x="16" y="16" width="62" height="84" rx="10" fill="#cfc2fd" />
        <rect x="16" y="16" width="62" height="84" rx="10" fill="none" stroke="#ffffff" strokeOpacity=".6" strokeWidth="2" />
      </g>
      <g transform="rotate(8 60 64)">
        <rect x="34" y="28" width="62" height="84" rx="10" fill="#3a1b9e" />
        <rect x="30" y="20" width="62" height="84" rx="10" fill="url(#practice-art-fc)" />
        <rect x="30" y="20" width="62" height="84" rx="10" fill="none" stroke="#ffffff" strokeOpacity=".5" strokeWidth="2" />
        <text x="61" y="64" textAnchor="middle" fontFamily="Inter, system-ui, sans-serif" fontWeight="800" fontSize="30" fill="#ffffff">
          Aa
        </text>
        <rect x="42" y="76" width="38" height="5" rx="2.5" fill="#ffffff" fillOpacity=".85" />
        <rect x="48" y="87" width="26" height="5" rx="2.5" fill="#ffffff" fillOpacity=".55" />
      </g>
    </svg>
  )
}

/** A gold disc with two looping arrows. */
export function RedoArt({ className }: ArtProps) {
  return (
    <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 120 120">
      <defs>
        <linearGradient id="practice-art-rd" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe7a8" />
          <stop offset="1" stopColor="#ffc94d" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="68" r="46" fill="#c98a12" />
      <circle cx="60" cy="60" r="46" fill="url(#practice-art-rd)" />
      <g fill="none" stroke="#a15f00" strokeWidth="9" strokeLinecap="round">
        <path d="M60 30 A30 30 0 0 1 90 60" />
        <path d="M60 90 A30 30 0 0 1 30 60" />
      </g>
      <g fill="#a15f00">
        <polygon points="79,58 101,58 90,74" />
        <polygon points="19,62 41,62 30,46" />
      </g>
    </svg>
  )
}

/** A teal game controller with a D-pad and four coloured buttons. */
export function GameArt({ className }: ArtProps) {
  return (
    <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 120 120">
      <defs>
        <linearGradient id="practice-art-gm" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4fd1b4" />
          <stop offset="1" stopColor="#14907c" />
        </linearGradient>
      </defs>
      <ellipse cx="60" cy="100" rx="44" ry="7" fill="#000000" fillOpacity=".18" />
      <path d="M30 38 H90 C106 38 114 54 110 76 C107 92 96 98 88 90 L80 80 H40 L32 90 C24 98 13 92 10 76 C6 54 14 38 30 38 Z" fill="#0b6b5c" />
      <path d="M30 32 H90 C106 32 114 48 110 70 C107 86 96 92 88 84 L80 74 H40 L32 84 C24 92 13 86 10 70 C6 48 14 32 30 32 Z" fill="url(#practice-art-gm)" />
      <path d="M26 40 H94" stroke="#ffffff" strokeOpacity=".45" strokeWidth="3" strokeLinecap="round" />
      <g fill="#ffffff">
        <rect x="26" y="50" width="22" height="7" rx="3.5" />
        <rect x="33.5" y="42.5" width="7" height="22" rx="3.5" />
      </g>
      <circle cx="84" cy="46" r="6" fill="#ffd166" />
      <circle cx="98" cy="56" r="6" fill="#ff7a8a" />
      <circle cx="84" cy="64" r="6" fill="#7ab8ff" />
      <circle cx="70" cy="56" r="6" fill="#ffffff" />
    </svg>
  )
}

/** Review banner: a gradient flashcard with a sparkle in front of a pale tilted card. */
export function ReviewBannerArt({ className }: ArtProps) {
  return (
    <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 220 170">
      <defs>
        <linearGradient id="vr-art-card" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3fd08a" />
          <stop offset=".5" stopColor="#3b82f6" />
          <stop offset="1" stopColor="#d946ef" />
        </linearGradient>
      </defs>
      <g transform="rotate(14 150 100)">
        <rect x="96" y="40" width="96" height="112" rx="18" fill="#cfe0fb" />
      </g>
      <rect x="38" y="22" width="96" height="116" rx="18" fill="#ffffff" />
      <rect x="42" y="18" width="96" height="116" rx="18" fill="url(#vr-art-card)" />
      <path d="M90 44c2 14 8 20 22 22-14 2-20 8-22 22-2-14-8-20-22-22 14-2 20-8 22-22z" fill="#ffffff" />
      <path d="M114 86c1 7 4 10 11 11-7 1-10 4-11 11-1-7-4-10-11-11 7-1 10-4 11-11z" fill="#ffffff" />
    </svg>
  )
}

/** Banner picture of the spelling practice: headphones with letter tiles. */
export function SpellingBannerArt({ className }: ArtProps) {
  return (
    <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 220 170">
      <g transform="rotate(-8 60 120)">
        <rect x="28" y="92" width="48" height="52" rx="12" fill="#ffd36b" />
        <text x="52" y="128" textAnchor="middle" fontSize="30" fontWeight="800" fill="#7a4a00" fontFamily="system-ui, sans-serif">B</text>
      </g>
      <g transform="rotate(10 168 120)">
        <rect x="140" y="98" width="48" height="52" rx="12" fill="#9ad7ff" />
        <text x="164" y="134" textAnchor="middle" fontSize="30" fontWeight="800" fill="#0b4a73" fontFamily="system-ui, sans-serif">D</text>
      </g>
      <path d="M62 92 C62 36 158 36 158 92" fill="none" stroke="#6d4cf0" strokeWidth="12" strokeLinecap="round" />
      <rect x="48" y="80" width="26" height="46" rx="12" fill="#6d4cf0" />
      <rect x="146" y="80" width="26" height="46" rx="12" fill="#6d4cf0" />
      <rect x="54" y="88" width="10" height="30" rx="5" fill="#b9a6ff" />
      <rect x="156" y="88" width="10" height="30" rx="5" fill="#b9a6ff" />
    </svg>
  )
}
