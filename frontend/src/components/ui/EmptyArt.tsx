import type { ReactNode } from 'react'
import './empty-art.css'

export type EmptyArtName =
  | 'search'
  | 'passages'
  | 'groups'
  | 'media'
  | 'exams'
  | 'users'
  | 'calendar'
  | 'messages'
  | 'audit'
  | 'faq'
  | 'words'
  | 'decks'
  | 'flashcards'
  | 'topics'
  | 'import'
  | 'soon'
  | 'podium'

/** Each picture is drawn on a 160x120 board with the same soft backdrop; colours come from the theme tokens (empty-art.css). */
const ART: Record<EmptyArtName, ReactNode> = {
  search: (
    <>
      <circle className="ea__paper" cx="72" cy="52" r="26" />
      <path className="ea__line" d="M60 46h24M60 58h14" />
      <path className="ea__stroke ea__stroke--thick" d="M92 72l20 20" />
      <circle className="ea__ring" cx="72" cy="52" r="26" />
    </>
  ),
  passages: (
    <>
      <rect className="ea__paper ea__paper--back" x="54" y="18" width="62" height="82" rx="8" transform="rotate(7 85 59)" />
      <rect className="ea__paper" x="44" y="16" width="62" height="86" rx="8" />
      <rect className="ea__fill" x="54" y="27" width="26" height="7" rx="3.5" />
      <path className="ea__line" d="M54 46h42M54 57h42M54 68h42M54 79h26" />
    </>
  ),
  groups: (
    <>
      {[22, 48, 74].map((y) => (
        <g key={y}>
          <rect className="ea__paper" x="36" y={y} width="88" height="22" rx="8" />
          <circle className="ea__fill" cx="50" cy={y + 11} r="5" />
          <path className="ea__line" d={`M62 ${y + 11}h48`} />
        </g>
      ))}
    </>
  ),
  media: (
    <>
      <rect className="ea__paper" x="32" y="26" width="96" height="64" rx="10" />
      <clipPath id="ea-media-clip">
        <rect x="32" y="26" width="96" height="64" rx="10" />
      </clipPath>
      <path className="ea__soft" clipPath="url(#ea-media-clip)" d="M32 80l26-22 20 16 14-10 36 26v10H32Z" />
      <circle className="ea__fill" cx="80" cy="54" r="15" />
      <path className="ea__white" d="M76 47l12 7-12 7Z" />
    </>
  ),
  exams: (
    <>
      <rect className="ea__paper" x="46" y="14" width="68" height="92" rx="8" />
      {[32, 54, 76].map((y) => (
        <g key={y}>
          <path className="ea__stroke" d={`M56 ${y}l4 4 8-9`} />
          <path className="ea__line" d={`M76 ${y}h26`} />
        </g>
      ))}
    </>
  ),
  users: (
    <>
      <circle className="ea__soft" cx="106" cy="46" r="13" />
      <path className="ea__soft" d="M88 96v-6a18 18 0 0 1 36 0v6Z" />
      <circle className="ea__paper" cx="68" cy="44" r="16" />
      <path className="ea__fill" d="M40 100v-8a28 28 0 0 1 56 0v8Z" />
    </>
  ),
  calendar: (
    <>
      <rect className="ea__paper" x="36" y="26" width="88" height="74" rx="10" />
      <path className="ea__fill" d="M36 46v-10a10 10 0 0 1 10-10h68a10 10 0 0 1 10 10v10Z" />
      <path className="ea__stroke" d="M58 18v14M102 18v14" />
      {[0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => <rect key={`${r}-${c}`} className={r === 1 && c === 2 ? 'ea__fill' : 'ea__soft'} x={48 + c * 18} y={56 + r * 14} width="10" height="8" rx="2.5" />))}
    </>
  ),
  messages: (
    <>
      <rect className="ea__paper" x="32" y="32" width="96" height="66" rx="10" />
      <path className="ea__stroke" d="M36 40l44 32 44-32" />
      <circle className="ea__badge" cx="124" cy="34" r="10" />
    </>
  ),
  audit: (
    <>
      <rect className="ea__paper" x="38" y="16" width="64" height="88" rx="8" />
      <path className="ea__line" d="M50 34h38M50 48h38M50 62h22" />
      <circle className="ea__fill" cx="104" cy="84" r="22" />
      <circle className="ea__white-ring" cx="104" cy="84" r="14" />
      <path className="ea__white-stroke" d="M104 76v8l6 4" />
    </>
  ),
  faq: (
    <>
      <path className="ea__paper" d="M40 24h60a12 12 0 0 1 12 12v22a12 12 0 0 1-12 12H66l-14 12V70h-12a12 12 0 0 1-12-12V36a12 12 0 0 1 12-12Z" transform="translate(-4 0)" />
      <path className="ea__stroke" d="M62 40a8 8 0 1 1 10 8c-3 1-4 3-4 6M68 62v.5" transform="translate(-6 0)" />
      <path className="ea__fill" d="M86 62h40a10 10 0 0 1 10 10v12a10 10 0 0 1-10 10h-6v10l-14-10H86a10 10 0 0 1-10-10V72a10 10 0 0 1 10-10Z" transform="translate(-6 -4)" />
      <path className="ea__white-stroke" d="M90 76h28M90 86h18" transform="translate(-6 -4)" />
    </>
  ),
  words: (
    <>
      <path className="ea__paper" d="M80 36C66 28 48 28 34 34v56c14-6 32-6 46 2Z" />
      <path className="ea__paper" d="M80 36c14-8 32-8 46-2v56c-14-6-32-6-46 2Z" />
      <path className="ea__line" d="M44 46c10-3 20-3 28 1M44 58c10-3 20-3 28 1M90 47c8-4 18-4 28-1M90 59c8-4 18-4 28-1" />
      <path className="ea__fill" d="M104 20v22l6-5 6 5V20Z" />
    </>
  ),
  decks: (
    <>
      <rect className="ea__soft" x="44" y="22" width="72" height="66" rx="10" transform="rotate(-9 80 55)" />
      <rect className="ea__paper ea__paper--back" x="44" y="24" width="72" height="66" rx="10" transform="rotate(6 80 57)" />
      <rect className="ea__paper" x="44" y="28" width="72" height="66" rx="10" />
      <rect className="ea__fill" x="56" y="42" width="30" height="8" rx="4" />
      <path className="ea__line" d="M56 62h48M56 74h30" />
    </>
  ),
  flashcards: (
    <>
      <rect className="ea__paper" x="38" y="26" width="84" height="64" rx="12" />
      <rect className="ea__fill" x="52" y="40" width="34" height="8" rx="4" />
      <path className="ea__line" d="M52 60h56M52 72h36" />
      <circle className="ea__fill" cx="116" cy="88" r="14" />
      <path className="ea__white-stroke" d="M110 88a6 6 0 0 1 10-4M122 88a6 6 0 0 1-10 4" />
    </>
  ),
  topics: (
    <>
      <g transform="rotate(-12 80 48)">
        <path className="ea__soft" d="M42 30h50l16 14-16 14H42a6 6 0 0 1-6-6V36a6 6 0 0 1 6-6Z" />
      </g>
      <g transform="rotate(6 80 78)">
        <path className="ea__paper" d="M46 62h54l16 15-16 15H46a6 6 0 0 1-6-6V68a6 6 0 0 1 6-6Z" />
        <circle className="ea__fill" cx="54" cy="77" r="5" />
        <path className="ea__line" d="M66 77h28" />
      </g>
    </>
  ),
  import: (
    <>
      <path className="ea__paper" d="M46 16h44l24 24v58a6 6 0 0 1-6 6H46a6 6 0 0 1-6-6V22a6 6 0 0 1 6-6Z" transform="translate(-4 0)" />
      <path className="ea__soft" d="M86 16v18a6 6 0 0 0 6 6h18Z" transform="translate(-4 0)" />
      <path className="ea__line" d="M52 56h40M52 68h26" />
      <circle className="ea__fill" cx="108" cy="90" r="17" />
      <path className="ea__white-stroke" d="M108 98V82M101 88l7-7 7 7" />
    </>
  ),
  podium: (
    <>
      <path className="ea__soft" d="M34 72h30v32H34a4 4 0 0 1-4-4V76a4 4 0 0 1 4-4Z" />
      <path className="ea__soft" d="M96 82h30a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H96Z" />
      <path className="ea__paper" d="M64 60h32v44H64Z" />
      <path className="ea__line" d="M74 80l6-4v18M41 85h13M106 93h13" />
      <path className="ea__fill" d="m80 16 5.5 11.5 12.5 1.7-9 8.800 2.200 12.5L80 44.5 68.800 50.5 71 38l-9-8.800 12.5-1.7Z" />
      <path className="ea__stroke" d="M46 36l6 5M114 36l-6 5M50 58h-5M110 58h5" />
    </>
  ),
  soon: (
    <>
      <path className="ea__soft" d="M80 38 36 52v38l44 14 44-14V52Z" />
      <path className="ea__paper" d="M36 52l44 14v38L36 90Z" />
      <path className="ea__paper ea__paper--back" d="M124 52 80 66v38l44-14Z" />
      <path className="ea__paper" d="M80 38 36 52l44 14 44-14Z" />
      <path className="ea__fill" d="M62 45l44 14v12L62 57Z" />
    </>
  ),
}

/** Decorative picture for an empty page; the title and text next to it carry the meaning. */
export function EmptyArt({ name }: { name: EmptyArtName }) {
  return (
    <svg viewBox="0 0 160 120" className="ea" focusable="false" aria-hidden="true">
      <ellipse className="ea__shadow" cx="80" cy="110" rx="46" ry="6" />
      <circle className="ea__blob" cx="80" cy="58" r="50" />
      {ART[name]}
    </svg>
  )
}
