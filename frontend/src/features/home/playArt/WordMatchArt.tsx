const ROWS = [30, 54, 78]
/** Left tile index -> right tile index. */
const PAIRS: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [2, 0],
]

/** Word Match art: word and meaning tiles, connecting lines drawn pair by pair, a countdown ring. */
export function WordMatchArt() {
  return (
    <svg viewBox="0 0 160 100" className="pa" focusable="false" aria-hidden="true">
      <circle className="pa__track-ring" cx="80" cy="12" r="8" />
      <circle className="pa__ring pwm__ring" cx="80" cy="12" r="8" pathLength="1" />
      {PAIRS.map(([l, r], i) => (
        <path
          key={l}
          className="pa__link pwm__link"
          d={`M50 ${ROWS[l] + 9}C80 ${ROWS[l] + 9} 80 ${ROWS[r] + 9} 110 ${ROWS[r] + 9}`}
          pathLength="1"
          style={{ animationDelay: `${i * 600}ms` }}
        />
      ))}
      {ROWS.map((y, i) => (
        <g key={y}>
          <rect className="pa__panel" x="6" y={y} width="44" height="18" rx="5" />
          <rect className="pa__line pa__line--strong" x="13" y={y + 7} width={[24, 30, 20][i]} height="4" rx="2" />
          <rect className="pa__panel" x="110" y={y} width="44" height="18" rx="5" />
          <rect className="pa__line" x="117" y={y + 7} width={[28, 18, 26][i]} height="4" rx="2" />
        </g>
      ))}
    </svg>
  )
}
