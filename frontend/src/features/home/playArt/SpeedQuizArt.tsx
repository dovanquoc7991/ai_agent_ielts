const OPTIONS = [
  { x: 6, y: 34 },
  { x: 84, y: 34 },
  { x: 6, y: 66 },
  { x: 84, y: 66 },
]
/** Index of the right answer: the last option to light up. */
const CORRECT = 3

/**
 * Speed Quiz art: options light up one by one, the right one flashes green (its dot turns green with it),
 * a streak flame grows and +10 floats up.
 */
export function SpeedQuizArt() {
  return (
    <svg viewBox="0 0 160 100" className="pa" focusable="false" aria-hidden="true">
      <path
        className="psq__flame"
        d="M16 28c-7 0-10-5-10-10 0-6 5-8 5-14 4 3 6 6 6 9 1-2 2-3 2-5 3 3 7 6 7 11 0 5-4 9-10 9z"
      />
      <rect className="pa__track" x="34" y="14" width="64" height="6" rx="3" />
      <rect className="pa__bar psq__streak" x="34" y="14" width="44" height="6" rx="3" />
      <text className="pa__text pa__text--score psq__score" x="132" y="22" textAnchor="middle">
        +10
      </text>
      {OPTIONS.map((o, i) => (
        <g key={i}>
          <rect className="pa__panel" x={o.x} y={o.y} width="70" height="24" rx="6" />
          {i === CORRECT ? (
            <rect className="pa__correct psq__correct" x={o.x} y={o.y} width="70" height="24" rx="6" />
          ) : (
            <rect
              className="pa__scan psq__scan"
              x={o.x}
              y={o.y}
              width="70"
              height="24"
              rx="6"
              style={{ animationDelay: `${i * 500}ms` }}
            />
          )}
          <circle className="pa__dot" cx={o.x + 12} cy={o.y + 12} r="5" />
          {/* Static frame: green over the neutral dot; animated, it fades in with the correct flash. */}
          {i === CORRECT && <circle className="pa__ok psq__ok" cx={o.x + 12} cy={o.y + 12} r="5" />}
          <rect className="pa__line pa__line--strong" x={o.x + 22} y={o.y + 10} width={[36, 30, 40, 32][i]} height="4" rx="2" />
        </g>
      ))}
    </svg>
  )
}
