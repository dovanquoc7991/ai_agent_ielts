import { useId } from 'react'
import { useT } from '../../i18n/i18nContext'

/** Gold, silver and bronze for the podium places, the accent for the rest, grey before being ranked. */
const toneOf = (rank: number | null) => (rank === null ? 'none' : rank <= 3 ? (['gold', 'silver', 'bronze'] as const)[rank - 1] : 'other')

/** The learner's rank on a hand-drawn medal. The number is read as "Rank n"; the drawing is decorative. */
export function RankMedal({ rank, mini = false }: { rank: number | null; mini?: boolean }) {
  const { t, formatNumber } = useT()
  const fill = useId()
  const label = rank === null ? '-' : formatNumber(rank)
  return (
    <span className={`lb-medal lb-medal--${toneOf(rank)}${mini ? ' lb-medal--mini' : ''}`}>
      <span className="visually-hidden">
        {t('leaderboard.rank')} {label}
      </span>
      {/* The small one leaves out the sparkles and crops to the medal. */}
      <svg viewBox={mini ? '16 6 88 106' : '0 0 120 112'} aria-hidden="true" focusable="false">
        <linearGradient id={fill} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="lb-medal__from" />
          <stop offset="1" className="lb-medal__to" />
        </linearGradient>
        {/* Ribbon tails */}
        <path className="lb-medal__ribbon" d="M40 70 28 106l13-5 8 11 11-32zM80 70l12 36-13-5-8 11-11-32z" />
        {/* Scalloped rim, disc and inner ring */}
        <circle className="lb-medal__rim" cx="60" cy="50" r="40" fill={`url(#${fill})`} />
        <circle cx="60" cy="50" r="40" fill="none" stroke={`url(#${fill})`} strokeWidth="9" strokeDasharray="0.1 12.566" strokeLinecap="round" />
        <circle className="lb-medal__disc" cx="60" cy="50" r="30" />
        {/* Sparkles */}
        {!mini && (
          <path className="lb-medal__spark" d="m12 24 2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5zM104 6l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM109 62l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5z" />
        )}
        <text className="lb-medal__number" x="60" y="51" textAnchor="middle" dominantBaseline="central" fontSize={label.length > 3 ? 18 : label.length > 2 ? 24 : 32}>
          {label}
        </text>
      </svg>
    </span>
  )
}
