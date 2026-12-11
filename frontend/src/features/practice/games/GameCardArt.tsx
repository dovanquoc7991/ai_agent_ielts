import type { GameType } from '../../../api'

/* Hand-drawn card pictures, one per game (decorative, hidden from assistive tech). */
interface ArtProps {
  className?: string
}

const FONT = 'Inter, system-ui, sans-serif'
const Svg = ({ className, children }: ArtProps & { children: React.ReactNode }) => (
  <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 120 120">
    {children}
  </svg>
)

/** Four answer bars, one ticked. */
function ChoiceArt({ className }: ArtProps) {
  return (
    <Svg className={className}>
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x="16" y={22 + i * 22} width="88" height="18" rx="9" fill={i === 1 ? '#2f9e6f' : '#7a5cf0'} />
          <rect x="16" y={18 + i * 22} width="88" height="18" rx="9" fill={i === 1 ? '#8be0b5' : '#c9b8ff'} />
          <circle cx="29" cy={27 + i * 22} r="4" fill={i === 1 ? '#fff' : '#7a5cf0'} />
        </g>
      ))}
    </Svg>
  )
}

/** A sentence with a gap. */
function ClozeArt({ className }: ArtProps) {
  return (
    <Svg className={className}>
      <rect x="12" y="30" width="96" height="64" rx="12" fill="#b4325d" />
      <rect x="12" y="24" width="96" height="64" rx="12" fill="#ffd0de" />
      <rect x="24" y="40" width="44" height="8" rx="4" fill="#e58aa8" />
      <rect x="24" y="58" width="22" height="8" rx="4" fill="#e58aa8" />
      <rect x="52" y="52" width="36" height="20" rx="6" fill="#fff" stroke="#e5547f" strokeWidth="3" strokeDasharray="5 4" />
      <rect x="94" y="58" width="6" height="8" rx="3" fill="#e58aa8" />
    </Svg>
  )
}

/** A keyboard key with a pencil. */
function TypeArt({ className }: ArtProps) {
  return (
    <Svg className={className}>
      <rect x="14" y="44" width="70" height="52" rx="12" fill="#0b6a59" />
      <rect x="14" y="36" width="70" height="52" rx="12" fill="#8ee6d1" />
      <text x="49" y="72" textAnchor="middle" fontFamily={FONT} fontWeight="800" fontSize="28" fill="#0b4a3e">abc</text>
      <g transform="rotate(35 92 60)">
        <rect x="86" y="22" width="14" height="50" rx="3" fill="#f2a93b" />
        <polygon points="86,72 100,72 93,86" fill="#ffe0b0" />
        <rect x="86" y="22" width="14" height="9" rx="3" fill="#ef6f91" />
      </g>
    </Svg>
  )
}

/** Two tiles joined by a line. */
function MatchArt({ className }: ArtProps) {
  return (
    <Svg className={className}>
      <rect x="10" y="30" width="38" height="24" rx="8" fill="#b45f08" />
      <rect x="10" y="25" width="38" height="24" rx="8" fill="#ffd89a" />
      <rect x="72" y="72" width="38" height="24" rx="8" fill="#b45f08" />
      <rect x="72" y="67" width="38" height="24" rx="8" fill="#ffd89a" />
      <path d="M48 37 C 62 37 58 79 72 79" fill="none" stroke="#e07b00" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 8" />
      <circle cx="29" cy="37" r="5" fill="#e07b00" />
      <circle cx="91" cy="79" r="5" fill="#e07b00" />
    </Svg>
  )
}

export function GameCardArt({ game, className }: { game: GameType; className?: string }) {
  switch (game) {
    case 'MULTIPLE_CHOICE':
      return <ChoiceArt className={className} />
    case 'CLOZE':
      return <ClozeArt className={className} />
    case 'TYPE_WORD':
      return <TypeArt className={className} />
    case 'MATCH_PAIRS':
      return <MatchArt className={className} />
  }
}
