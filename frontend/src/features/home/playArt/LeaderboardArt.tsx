import { useT } from '../../../i18n/i18nContext'

/** Podium places, left to right: 2, 1, 3. */
const PODIUM = [
  { rank: 2, x: 40, top: 100, cx: 70 },
  { rank: 1, x: 130, top: 76, cx: 160 },
  { rank: 3, x: 220, top: 116, cx: 250 },
]
const BASE = 150

/**
 * Leaderboard card art: podium bars rise in, avatars sit on top with a crown bobbing over #1, an
 * "XP +120" chip floats up, and the highlighted row below climbs from 5th to 4th once (play-learn.css).
 * The static frame is the final state.
 */
export function LeaderboardArt() {
  const { t } = useT()
  return (
    <svg viewBox="0 0 320 230" className="pa" focusable="false" aria-hidden="true">
      {PODIUM.map((p, i) => (
        <g key={p.rank}>
          <rect
            className={`pa__bar plb__bar plb__bar--${p.rank}`}
            x={p.x}
            y={p.top}
            width="60"
            height={BASE - p.top}
            rx="8"
            style={{ animationDelay: `${i * 150}ms` }}
          />
          <text className="pa__text pa__text--rank" x={p.x + 30} y={p.top + 24} textAnchor="middle">
            {p.rank}
          </text>
          <g className="plb__avatar" style={{ animationDelay: `${300 + i * 150}ms` }}>
            <circle className={`pa__avatar pa__avatar--${p.rank}`} cx={p.cx} cy={p.top - 20} r="16" />
            <circle className="pa__avatar-head" cx={p.cx} cy={p.top - 24} r="5" />
            <path className="pa__avatar-head" d={`M${p.cx - 9} ${p.top - 11}a9 7 0 0 1 18 0z`} />
          </g>
        </g>
      ))}
      <path className="plb__crown" d="M146 32l5 9 9-12 9 12 5-9-3 16h-22z" />
      <g className="plb__xp">
        <rect className="pa__pill pa__pill--accent" x="222" y="40" width="76" height="26" rx="13" />
        <text className="pa__text pa__text--pill pa__text--accent" x="260" y="57" textAnchor="middle">
          {t('home.play.art.xp', { n: 120 })}
        </text>
      </g>
      <line className="pa__base" x1="24" x2="296" y1={BASE} y2={BASE} />
      {/* Rank numbers stay put; the rows move. */}
      <text className="pa__text pa__text--num" x="32" y="181" textAnchor="middle">
        4
      </text>
      <text className="pa__text pa__text--num" x="32" y="211" textAnchor="middle">
        5
      </text>
      <g className="plb__row plb__row--up">
        <rect className="pa__row pa__row--you" x="44" y="164" width="252" height="24" rx="12" />
        <circle className="pa__avatar pa__avatar--you" cx="58" cy="176" r="8" />
        <rect className="pa__bar" x="74" y="172" width="120" height="8" rx="4" />
      </g>
      <g className="plb__row plb__row--down">
        <rect className="pa__row" x="44" y="194" width="252" height="24" rx="12" />
        <circle className="pa__avatar" cx="58" cy="206" r="8" />
        <rect className="pa__line" x="74" y="202" width="96" height="8" rx="4" />
      </g>
    </svg>
  )
}
