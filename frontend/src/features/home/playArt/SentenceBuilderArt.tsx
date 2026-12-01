import type { CSSProperties } from 'react'

/** Chips in their final sentence slot, with the offset each one slides in from. */
const CHIPS = [
  { x: 14, w: 36, dx: 70, dy: -42 },
  { x: 56, w: 44, dx: -44, dy: -48 },
  { x: 106, w: 30, dx: -8, dy: -40 },
]

/** Sentence Builder art: word chips slide into the sentence bar in order, then a check pops. */
export function SentenceBuilderArt() {
  return (
    <svg viewBox="0 0 160 100" className="pa" focusable="false" aria-hidden="true">
      <rect className="pa__slot" x="6" y="56" width="148" height="32" rx="8" />
      {CHIPS.map((c, i) => (
        <g
          key={c.x}
          className="psb__chip"
          style={{ '--dx': `${c.dx}px`, '--dy': `${c.dy}px`, animationDelay: `${i * 400}ms` } as CSSProperties}
        >
          <rect className="pa__chip" x={c.x} y="63" width={c.w} height="18" rx="9" />
          <rect className="pa__chip-line" x={c.x + 8} y="70" width={c.w - 16} height="4" rx="2" />
        </g>
      ))}
      <g className="psb__check">
        <circle className="pa__ok" cx="142" cy="22" r="11" />
        <path className="pa__ok-mark" d="M137 22l3.5 3.5 6.5-7" />
      </g>
    </svg>
  )
}
