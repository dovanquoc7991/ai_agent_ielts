import type { SpellCategory } from '../../../api'

/* Hand-drawn card pictures, one per spelling game (decorative, hidden from assistive tech). */
interface ArtProps {
  className?: string
}

const Svg = ({ className, children }: ArtProps & { children: React.ReactNode }) => (
  <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 120 120">
    {children}
  </svg>
)
const FONT = 'Inter, system-ui, sans-serif'

/** Three letter tiles. */
function AlphabetArt({ className }: ArtProps) {
  return (
    <Svg className={className}>
      <g transform="rotate(-14 34 70)">
        <rect x="12" y="38" width="40" height="46" rx="9" fill="#5b3bd0" />
        <rect x="12" y="32" width="40" height="46" rx="9" fill="#a98bff" />
        <text x="32" y="65" textAnchor="middle" fontFamily={FONT} fontWeight="800" fontSize="28" fill="#fff">A</text>
      </g>
      <g transform="rotate(10 90 70)">
        <rect x="68" y="44" width="40" height="46" rx="9" fill="#c98a12" />
        <rect x="68" y="38" width="40" height="46" rx="9" fill="#ffd36b" />
        <text x="88" y="71" textAnchor="middle" fontFamily={FONT} fontWeight="800" fontSize="28" fill="#7a4a00">C</text>
      </g>
      <rect x="40" y="52" width="42" height="48" rx="9" fill="#2c7bd1" />
      <rect x="40" y="46" width="42" height="48" rx="9" fill="#8fcbff" />
      <text x="61" y="81" textAnchor="middle" fontFamily={FONT} fontWeight="800" fontSize="30" fill="#0b4a73">B</text>
    </Svg>
  )
}

/** A "Hello, my name is" badge. */
function NameArt({ className }: ArtProps) {
  return (
    <Svg className={className}>
      <rect x="14" y="30" width="92" height="66" rx="10" fill="#0e7a66" />
      <rect x="14" y="24" width="92" height="66" rx="10" fill="#fff" />
      <path d="M14 34a10 10 0 0 1 10-10h72a10 10 0 0 1 10 10v10H14z" fill="#2fb89e" />
      <text x="60" y="40" textAnchor="middle" fontFamily={FONT} fontWeight="800" fontSize="11" fill="#fff">HELLO</text>
      <rect x="28" y="56" width="64" height="5" rx="2.5" fill="#cfd8dc" />
      <path d="M30 76c6-14 10 8 16-4s9 6 14-3 10 8 16-2" fill="none" stroke="#0e7a66" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  )
}

/** A phone with a keypad. */
function PhoneArt({ className }: ArtProps) {
  const dots = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => <circle key={`${r}${c}`} cx={46 + c * 14} cy={58 + r * 13} r="4.5" fill="#ffd36b" />))
  return (
    <Svg className={className}>
      <rect x="30" y="14" width="60" height="100" rx="14" fill="#a15f00" />
      <rect x="30" y="8" width="60" height="100" rx="14" fill="#2b2f4a" />
      <rect x="37" y="18" width="46" height="26" rx="6" fill="#bfe9ff" />
      <text x="60" y="37" textAnchor="middle" fontFamily={FONT} fontWeight="800" fontSize="14" fill="#0b4a73">07 7…</text>
      {dots}
      <circle cx="60" cy="97" r="5" fill="#4ad08a" />
    </Svg>
  )
}

/** A small house with a map pin. */
function AddressArt({ className }: ArtProps) {
  return (
    <Svg className={className}>
      <rect x="14" y="58" width="68" height="50" rx="4" fill="#2c7bd1" />
      <rect x="14" y="52" width="68" height="50" rx="4" fill="#cfe7ff" />
      <polygon points="8,56 48,22 88,56" fill="#e0584b" />
      <polygon points="8,50 48,16 88,50" fill="#ff7a6b" />
      <rect x="40" y="70" width="16" height="32" rx="3" fill="#8a5a2b" />
      <rect x="20" y="64" width="14" height="14" rx="2" fill="#fff" />
      <rect x="62" y="64" width="14" height="14" rx="2" fill="#fff" />
      <path d="M92 44c-13 0-21 10-21 21 0 14 21 36 21 36s21-22 21-36c0-11-8-21-21-21z" fill="#a8261b" transform="translate(0 4)" />
      <path d="M92 44c-13 0-21 10-21 21 0 14 21 36 21 36s21-22 21-36c0-11-8-21-21-21z" fill="#ff5a4a" />
      <circle cx="92" cy="63" r="8" fill="#fff" />
    </Svg>
  )
}

/** A calendar page with a clock. */
function DateTimeArt({ className }: ArtProps) {
  return (
    <Svg className={className}>
      <rect x="12" y="26" width="76" height="80" rx="12" fill="#b3345c" />
      <rect x="12" y="20" width="76" height="80" rx="12" fill="#fff" />
      <path d="M12 32a12 12 0 0 1 12-12h52a12 12 0 0 1 12 12v12H12z" fill="#ff6f91" />
      <rect x="28" y="12" width="7" height="16" rx="3.5" fill="#7a1d3a" />
      <rect x="65" y="12" width="7" height="16" rx="3.5" fill="#7a1d3a" />
      <text x="50" y="82" textAnchor="middle" fontFamily={FONT} fontWeight="800" fontSize="30" fill="#b3345c">12</text>
      <circle cx="88" cy="88" r="25" fill="#c98a12" />
      <circle cx="88" cy="83" r="25" fill="#ffd36b" />
      <circle cx="88" cy="83" r="19" fill="#fff" />
      <path d="M88 70v13l9 6" fill="none" stroke="#7a4a00" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  )
}

/** An envelope with an @ sign. */
function EmailWebArt({ className }: ArtProps) {
  return (
    <Svg className={className}>
      <rect x="12" y="36" width="96" height="66" rx="10" fill="#3a1b9e" />
      <rect x="12" y="30" width="96" height="66" rx="10" fill="#a98bff" />
      <path d="M16 38l44 32 44-32" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="90" cy="30" r="22" fill="#c98a12" />
      <circle cx="90" cy="26" r="22" fill="#ffd36b" />
      <text x="90" y="36" textAnchor="middle" fontFamily={FONT} fontWeight="800" fontSize="28" fill="#7a4a00">@</text>
    </Svg>
  )
}

const ART: Record<SpellCategory, (p: ArtProps) => React.ReactElement> = {
  ALPHABET: AlphabetArt,
  NAME: NameArt,
  PHONE: PhoneArt,
  ADDRESS: AddressArt,
  DATE_TIME: DateTimeArt,
  EMAIL_WEB: EmailWebArt,
}

export function SpellingGameArt({ category, className }: { category: SpellCategory; className?: string }) {
  const Art = ART[category]
  return <Art className={className} />
}
