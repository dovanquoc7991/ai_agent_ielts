/*
 * Achievement medals: one emblem per family, four metals. Decorative; the card around it names the achievement.
 * The metal and enamel colours are the artwork itself and stay the same in both themes.
 */
import { useId } from 'react'
import type { Family, Tier } from './medals'

/** Light, base and shade of bronze, silver, gold and diamond. */
const METALS = [
  ['#ffe3c4', '#f29a55', '#b85a1e'],
  ['#ffffff', '#c3d3ee', '#6f86b5'],
  ['#fff7bf', '#ffc62e', '#d18400'],
  ['#ffffff', '#8fe8ff', '#2a9fd6'],
] as const

/** Enamel (light, deep) and the emblem, on a 24x24 grid. */
const EMBLEMS: Record<Family, { from: string; to: string; path: string }> = {
  vocabulary: { from: '#ff8fb1', to: '#e0245e', path: 'M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13M6 9h3M6 12h3M15 9h3M15 12h3' },
  review: { from: '#b79bff', to: '#6a2cf0', path: 'M12 3l9 4.5-9 4.5-9-4.5zM3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5' },
  streak: { from: '#ffb14d', to: '#f0431f', path: 'M12 3c.5 3.5 6 5.5 6 11a6 6 0 01-12 0c0-2.5 1.2-4 2.5-5 0 1.8.8 2.8 2 2.8-1-3.5.2-6.5 1.5-8.8zM12 13.5c1.5 1.5 2.5 2.5 2.5 4a2.5 2.5 0 01-5 0c0-1.2 1-2.5 2.5-4z' },
  spelling: { from: '#6fd0ff', to: '#1473e6', path: 'M4 15v-3a8 8 0 0116 0v3M4 14h3v6H5.5A1.5 1.5 0 014 18.5zM20 14h-3v6h1.5a1.5 1.5 0 001.5-1.5zM10 11v3M12 9.5v6M14 11v3' },
  game: { from: '#5ff0cf', to: '#059e86', path: 'M7 8h10c3.5 0 5 6.5 4 9.5-.8 2-3 1.5-4.5-1L15 15H9l-1.5 1.5c-1.5 2.5-3.7 3-4.5 1C2 14.5 3.5 8 7 8zM8 10.5v3M6.5 12h3M15.5 11h.01M17.5 13h.01' },
  exam: { from: '#ffd84d', to: '#e8870a', path: 'M9 4.5H7A1.5 1.5 0 005.5 6v13A1.5 1.5 0 007 20.5h10a1.5 1.5 0 001.5-1.5V6A1.5 1.5 0 0017 4.5h-2M9 3h6v3H9zM8.5 13l2.5 2.5 4.5-5' },
  listening: { from: '#9aa5ff', to: '#4038e0', path: 'M7 9a5.5 5.5 0 0111 0c0 3.5-3.5 4.5-3.8 7.5A3.2 3.2 0 018.5 18M10 9a2.5 2.5 0 015 0c0 2-2.5 2.2-2.5 4.5M3.5 6.5c-1 2-1 4 0 6' },
  reading: { from: '#8ee86a', to: '#1f9a3c', path: 'M2.5 12a3.5 3.5 0 107 0 3.5 3.5 0 00-7 0zM14.5 12a3.5 3.5 0 107 0 3.5 3.5 0 00-7 0zM9.5 11c1.5-1.2 3.5-1.2 5 0M2.5 12L4 6.5M21.5 12L20 6.5' },
  level: { from: '#c58bff', to: '#8b1fd6', path: 'M12 3a9 9 0 100 18 9 9 0 000-18zM15.5 8.5l-2 5-5 2 2-5zM12 1.5V3M12 21v1.5M1.5 12H3M21 12h1.5' },
}

const MILESTONE_ENAMEL = { from: '#7fb4ff', to: '#3563d8' }

const CENTRE = { x: 70, y: 68 }

/** A point `radius` from the medal's centre, `deg` clockwise from the top. */
function at(deg: number, radius: number): [number, number] {
  const a = (deg * Math.PI) / 180
  return [+(CENTRE.x + radius * Math.sin(a)).toFixed(1), +(CENTRE.y - radius * Math.cos(a)).toFixed(1)]
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

function Gem({ x, y, r, fill }: { x: number; y: number; r: number; fill: string }) {
  return (
    <>
      <path d={`M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}z`} fill={fill} stroke="#fff" strokeWidth=".9" />
      <path d={`M${x} ${y - r}L${x} ${y}L${x - r} ${y}z`} fill="#fff" opacity=".55" />
    </>
  )
}

const Sparkle = ({ x, y, r, fill }: { x: number; y: number; r: number; fill: string }) => (
  <path d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}z`} fill={fill} />
)

/** The rays behind a gold or diamond medal. */
function burst(tier: Tier): string {
  const n = tier === 4 ? 48 : 40
  return range(n)
    .map((k) => at((k * 360) / n, k % 2 ? 52 : tier === 4 ? (k % 4 ? 62 : 70) : 60).join(','))
    .join(' ')
}

interface MedalProps {
  family: Family
  tier: Tier
  /** A badge without tiers: the family's emblem on the milestone enamel. */
  milestone?: boolean
  className?: string
}

export function Medal({ family, tier, milestone, className }: MedalProps) {
  const id = useId()
  const metal = `${id}m`
  const ring = `${id}r`
  const enamel = `${id}e`
  const gold = `${id}g`
  const [light, base, shade] = METALS[tier - 1]
  const { from, to } = milestone ? MILESTONE_ENAMEL : EMBLEMS[family]
  const { path } = EMBLEMS[family]
  const face = `url(#${metal})`
  const deep = `url(#${enamel})`
  const sparkle = tier === 4 ? '#4fd8ff' : '#ffc62e'
  const stops = (colors: readonly string[]) => colors.map((c, i) => <stop key={i} offset={[0, 0.45, 0.62, 1][i]} stopColor={c} />)

  return (
    <svg className={className} data-family={family} data-tier={tier} aria-hidden="true" focusable="false" viewBox="-4 -8 148 154">
      <defs>
        <linearGradient id={metal} x1="0" y1="0" x2="1" y2="1">{stops([light, base, light, shade])}</linearGradient>
        <linearGradient id={ring} x1="0" y1="0" x2="1" y2="1">{stops([shade, light, base, light])}</linearGradient>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">{stops([METALS[2][0], METALS[2][1], METALS[2][0], METALS[2][2]])}</linearGradient>
        <radialGradient id={enamel} cx=".38" cy=".28" r=".9">
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </radialGradient>
      </defs>

      {tier >= 3 && <polygon points={burst(tier)} fill={face} stroke={shade} strokeWidth=".8" />}
      {tier === 4 &&
        [-1, 1].map((side) =>
          range(4).map((k) => (
            <path
              key={`${side}${k}`}
              d={`M${70 + side * 44} ${52 + k * 9}q${side * 26 - side * k * 3} ${-20 + k * 2} ${side * (28 - k * 4)} ${-30 + k * 3}q${side * -2} ${26 - k * 2} ${side * -(24 - k * 3)} ${38 - k * 3}z`}
              fill={k % 2 ? '#c9f4ff' : '#ffffff'}
              stroke={METALS[3][2]}
              strokeWidth="1"
            />
          )),
        )}

      {/* Ribbon */}
      <path d="M52 100l-13 36 12-4 7 9 11-32zM88 100l13 36-12-4-7 9-11-32z" fill={deep} stroke={to} strokeWidth="1" />
      <path d="M55 108l-10 24M85 108l10 24" stroke="#fff" strokeWidth="2.2" fill="none" opacity=".85" />

      {/* Metal disc and enamel */}
      <circle cx="70" cy="71" r="49" fill={shade} />
      <circle cx="70" cy="68" r="49" fill={face} />
      <circle cx="70" cy="68" r="43.5" fill={`url(#${ring})`} />
      <circle cx="70" cy="68" r="46.3" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeDasharray={`.1 ${[9, 7, 5.6, 4.8][tier - 1]}`} />
      <circle cx="70" cy="68" r="39" fill={deep} stroke={shade} strokeWidth="1.6" />
      {range(16).map((k) => (
        <path key={k} d={`M70 68L${at(k * 22.5 - 5, 37.5).join(' ')}L${at(k * 22.5 + 5, 37.5).join(' ')}z`} fill="#fff" opacity=".17" />
      ))}
      <circle cx="70" cy="68" r="33" fill="none" stroke="#fff" strokeWidth="1" opacity=".75" />
      <circle cx="70" cy="68" r="30" fill="none" stroke="#fff" strokeWidth=".8" strokeDasharray="2 3" opacity=".7" />
      <path d="M35 58A37 37 0 01105 58Q70 42 35 58z" fill="#fff" opacity=".22" />
      <g fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={path} stroke={to} transform="translate(49.9 48.4) scale(1.8)" />
        <path d={path} stroke="#fff" transform="translate(48.4 46.4) scale(1.8)" />
      </g>

      {/* Laurel */}
      {tier >= 2 &&
        [-1, 1].map((side) =>
          range(tier === 2 ? 5 : 8).map((k) => {
            const angle = 180 - side * (28 + k * 15)
            const [ox, oy] = at(angle + side * 7, 62)
            const [ix, iy] = at(angle + side * 7, 51)
            const [bx, by] = at(angle, 56)
            return (
              <g key={`${side}${k}`} fill={face} stroke={shade}>
                <ellipse cx={ox} cy={oy} rx="7" ry="3" strokeWidth=".8" transform={`rotate(${angle - side * 35} ${ox} ${oy})`} />
                <ellipse cx={ix} cy={iy} rx="4.5" ry="2" strokeWidth=".7" transform={`rotate(${angle + side * 40} ${ix} ${iy})`} />
                {tier >= 3 && k % 2 === 0 && <circle cx={bx} cy={by} r="1.9" fill={deep} stroke="none" />}
              </g>
            )
          }),
        )}

      {tier >= 3 && [90, 270].map((deg) => <Gem key={deg} x={at(deg, 46.5)[0]} y={at(deg, 46.5)[1]} r={5} fill={from} />)}
      {tier === 4 ? (
        <>
          <path d="M50 24l-6-21 14 10 12-15 12 15 14-10-6 21z" fill={`url(#${gold})`} stroke={METALS[2][2]} strokeWidth="1.4" />
          <rect x="50" y="23" width="40" height="6" rx="3" fill={`url(#${gold})`} stroke={METALS[2][2]} />
          <Gem x={70} y={15} r={5.5} fill="#ff4d7d" />
          <Gem x={57} y={26} r={2.6} fill="#4fd8ff" />
          <Gem x={83} y={26} r={2.6} fill="#4fd8ff" />
          {[44, 70, 96].map((x) => (
            <circle key={x} cx={x} cy={x === 70 ? -2 : 3} r="2.6" fill={METALS[2][1]} />
          ))}
        </>
      ) : (
        <Gem x={70} y={19} r={5 + tier} fill={from} />
      )}

      {/* Plaque with one star per tier */}
      <path d="M38 108l-12 4 7 7-5 8 16-3zM102 108l12 4-7 7 5 8-16-3z" fill={to} />
      <path d="M40 106h60v18q-30 7-60 0z" fill={deep} stroke={face} strokeWidth="2.2" />
      {range(tier).map((k) => (
        <path
          key={k}
          transform={`translate(${70 + (k - (tier - 1) / 2) * 12} 117) scale(.6)`}
          d="M0-10l3 6.5 7 .8-5.2 4.8 1.4 7-6.2-3.5-6.2 3.5 1.4-7L-10-2.700l7-.8z"
          fill="#fff6c2"
          stroke={METALS[2][2]}
          strokeWidth="1.2"
        />
      ))}

      {tier >= 2 && (
        <>
          <Sparkle x={30} y={30} r={6} fill="#fff" />
          <Sparkle x={114} y={96} r={4.5} fill="#fff" />
        </>
      )}
      {tier >= 3 && (
        <>
          <Sparkle x={112} y={32} r={7} fill={sparkle} />
          <Sparkle x={24} y={98} r={5} fill={sparkle} />
        </>
      )}
    </svg>
  )
}
