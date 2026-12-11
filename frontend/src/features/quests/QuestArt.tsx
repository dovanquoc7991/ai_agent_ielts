/* Hand-drawn quest and badge pictures, one per kind of activity (decorative, hidden from assistive tech). */
import { useId, type ReactNode } from 'react'
import type { Activity } from './questKeys'

interface ArtProps {
  className?: string
}

/** Every picture shares the 120x120 canvas and one two-stop gradient. */
function Art({ className, from, to, children }: ArtProps & { from: string; to: string; children: (fill: string) => ReactNode }) {
  const id = useId()
  return (
    <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 120 120">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
      </defs>
      {children(`url(#${id})`)}
    </svg>
  )
}

/** A stack of two cards with a turn-over arrow. */
function ReviewCards(props: ArtProps) {
  return (
    <Art {...props} from="#a98bff" to="#6d3df2">
      {(fill) => (
        <>
          <rect x="34" y="18" width="62" height="80" rx="11" fill="#cfc2fd" transform="rotate(12 65 58)" />
          <rect x="24" y="30" width="62" height="80" rx="11" fill="#3a1b9e" />
          <rect x="22" y="23" width="62" height="80" rx="11" fill={fill} />
          <path d="M38 62 a16 16 0 1 1 6 12" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" />
          <polygon points="29,56 49,56 39,72" fill="#fff" />
        </>
      )}
    </Art>
  )
}

/** An open word book with a bookmark and a plus. */
function WordBook(props: ArtProps) {
  return (
    <Art {...props} from="#ff8fa3" to="#e0446a">
      {(fill) => (
        <>
          <path d="M12 34 Q36 24 60 38 Q84 24 108 34 V96 Q84 88 60 102 Q36 88 12 96 Z" fill="#a82448" />
          <path d="M16 28 Q38 18 60 32 V94 Q38 82 16 90 Z" fill="#fff" />
          <path d="M104 28 Q82 18 60 32 V94 Q82 82 104 90 Z" fill="#ffe3e9" />
          <path d="M26 44 Q38 40 50 46 M26 58 Q38 54 50 60 M26 72 Q38 68 50 74" fill="none" stroke="#e99aad" strokeWidth="5" strokeLinecap="round" />
          <circle cx="86" cy="64" r="22" fill={fill} />
          <path d="M86 53 V75 M75 64 H97" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
        </>
      )}
    </Art>
  )
}

/** A game pad. */
function Pad(props: ArtProps) {
  return (
    <Art {...props} from="#4fd1b4" to="#14907c">
      {(fill) => (
        <>
          <path d="M30 40 H90 C106 40 114 56 110 78 C107 94 96 100 88 92 L80 82 H40 L32 92 C24 100 13 94 10 78 C6 56 14 40 30 40 Z" fill="#0b6b5c" />
          <path d="M30 32 H90 C106 32 114 48 110 70 C107 86 96 92 88 84 L80 74 H40 L32 84 C24 92 13 86 10 70 C6 48 14 32 30 32 Z" fill={fill} />
          <path d="M37 44 V62 M28 53 H46" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
          <circle cx="82" cy="45" r="7" fill="#ffd166" />
          <circle cx="94" cy="60" r="7" fill="#ff7a8a" />
          <circle cx="72" cy="60" r="7" fill="#fff" />
        </>
      )}
    </Art>
  )
}

/** Headphones around a letter. */
function Headset(props: ArtProps) {
  return (
    <Art {...props} from="#6cc0ff" to="#1f7ae0">
      {(fill) => (
        <>
          <path d="M20 74 V60 a40 40 0 0 1 80 0 V74" fill="none" stroke="#1456a8" strokeWidth="12" strokeLinecap="round" />
          <rect x="10" y="62" width="28" height="42" rx="13" fill="#1456a8" />
          <rect x="14" y="58" width="28" height="42" rx="13" fill={fill} />
          <rect x="82" y="62" width="28" height="42" rx="13" fill="#1456a8" />
          <rect x="78" y="58" width="28" height="42" rx="13" fill={fill} />
          <text x="60" y="86" textAnchor="middle" fontFamily="Inter, system-ui, sans-serif" fontWeight="800" fontSize="30" fill="#1f7ae0">
            Ab
          </text>
        </>
      )}
    </Art>
  )
}

/** An answer sheet with ticks and a pencil. */
function ExamSheet(props: ArtProps) {
  return (
    <Art {...props} from="#ffd166" to="#f29e18">
      {(fill) => (
        <>
          <rect x="22" y="18" width="66" height="92" rx="10" fill="#b9730a" />
          <rect x="18" y="12" width="66" height="92" rx="10" fill="#fff" />
          <rect x="36" y="6" width="30" height="14" rx="6" fill={fill} />
          <path d="M28 40 l6 6 10-11 M28 62 l6 6 10-11" fill="none" stroke="#14907c" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M52 42 H72 M52 64 H72 M30 84 H62" stroke="#ecc77e" strokeWidth="6" strokeLinecap="round" />
          <g transform="rotate(35 92 72)">
            <rect x="84" y="36" width="17" height="56" rx="4" fill={fill} />
            <polygon points="84,92 101,92 92.5,108" fill="#ffe7b8" />
            <polygon points="89,101 96,101 92.5,108" fill="#4a3413" />
          </g>
        </>
      )}
    </Art>
  )
}

/** A clock face for study time. */
function Clock(props: ArtProps) {
  return (
    <Art {...props} from="#8fd3ff" to="#3d8bea">
      {(fill) => (
        <>
          <rect x="50" y="8" width="20" height="14" rx="5" fill="#1456a8" />
          <circle cx="60" cy="69" r="44" fill="#1456a8" />
          <circle cx="60" cy="63" r="44" fill={fill} />
          <circle cx="60" cy="63" r="31" fill="#fff" />
          <path d="M60 44 V63 L74 72" fill="none" stroke="#1456a8" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="60" cy="63" r="5" fill="#f29e18" />
        </>
      )}
    </Art>
  )
}

/** A flame for day streaks. */
function Flame(props: ArtProps) {
  return (
    <Art {...props} from="#ffc24d" to="#f2542d">
      {(fill) => (
        <>
          <ellipse cx="60" cy="108" rx="34" ry="6" fill="#000" fillOpacity=".16" />
          <path d="M62 8 C68 30 96 44 96 74 C96 94 80 108 60 108 C40 108 24 94 24 74 C24 58 33 48 40 40 C41 50 46 56 52 56 C46 38 52 20 62 8 Z" fill={fill} />
          <path d="M61 56 C66 68 78 74 78 88 C78 99 70 106 60 106 C50 106 42 99 42 88 C42 78 56 70 61 56 Z" fill="#ffe27a" />
        </>
      )}
    </Art>
  )
}

/** A star shield for levels and totals. */
function Shield(props: ArtProps) {
  return (
    <Art {...props} from="#b59bff" to="#5b32d6">
      {(fill) => (
        <>
          <path d="M60 14 L102 30 V62 C102 88 82 104 60 114 C38 104 18 88 18 62 V30 Z" fill="#3a1b9e" />
          <path d="M60 8 L102 24 V56 C102 82 82 98 60 108 C38 98 18 82 18 56 V24 Z" fill={fill} />
          <polygon points="60,30 68,48 88,50 73,63 78,83 60,72 42,83 47,63 32,50 52,48" fill="#ffd166" />
        </>
      )}
    </Art>
  )
}

/** The banner's cup. */
export function TrophyArt({ className }: ArtProps) {
  return (
    <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 48 48">
      <path d="M13 7h22v12a11 11 0 01-22 0z" fill="#ffc94d" />
      <path d="M13 11H7c0 7 3 10 8 11M35 11h6c0 7-3 10-8 11" fill="none" stroke="#ffc94d" strokeWidth="3.5" />
      <path d="M21 29h6v7h-6zM15 36h18v6H15z" fill="#e09a12" />
      <path d="M24 11l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="#fff" />
    </svg>
  )
}

const ARTS: Record<Activity, (props: ArtProps) => ReactNode> = {
  review: ReviewCards,
  word: WordBook,
  game: Pad,
  spelling: Headset,
  exam: ExamSheet,
  study: Clock,
  streak: Flame,
  level: Shield,
}

export function QuestArt({ activity, className }: ArtProps & { activity: Activity }) {
  const Picture = ARTS[activity]
  return <Picture className={className} />
}
