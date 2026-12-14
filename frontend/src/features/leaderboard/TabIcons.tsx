/*
 * Hand-drawn icons of the leaderboard tabs. Two tones of `currentColor`, so they follow the tab's text colour in
 * every state and theme. Decorative: `Tabs` hides them from assistive technology.
 */
import type { ReactNode } from 'react'

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
    >
      {children}
    </svg>
  )
}

const TINT = { fill: 'currentColor', fillOpacity: 0.28 }
const SOLID = { fill: 'currentColor', stroke: 'none' }

/** Today: a flame with its inner core. */
export function DayIcon() {
  return (
    <Icon>
      <path d="M12.5 2.8c.6 3.4 6 6 6 11.2a6.5 6.5 0 0 1-13 0c0-2.7 1.3-4.6 2.9-5.9.1 1.5.8 2.5 1.8 2.9-.4-3.2.5-6.1 2.3-8.2z" {...TINT} />
      <path d="M12 12.5c1.6 1.7 2.6 3 2.6 4.5a2.6 2.6 0 0 1-5.2 0c0-1.5 1-2.8 2.6-4.5z" {...SOLID} />
    </Icon>
  )
}

/** This week: a calendar page with seven day marks. */
export function WeekIcon() {
  return (
    <Icon>
      <path d="M3.5 9.5V8a2.5 2.5 0 0 1 2.5-2.5h12A2.5 2.5 0 0 1 20.5 8v1.5z" {...TINT} />
      <rect x="3.5" y="5.5" width="17" height="15" rx="2.5" />
      <path d="M8 3v4M16 3v4" />
      {[7.5, 10.5, 13.5, 16.5].map((x) => (
        <circle key={x} cx={x} cy="13" r="1.1" {...SOLID} />
      ))}
      {[7.5, 10.5, 13.5].map((x) => (
        <circle key={x} cx={x} cy="16.8" r="1.1" {...SOLID} />
      ))}
    </Icon>
  )
}

/** All time: a trophy cup with a star. */
export function AllTimeIcon() {
  return (
    <Icon>
      <path d="M7 3.5h10V9a5 5 0 0 1-10 0z" {...TINT} />
      <path d="M7 5H3.8v1.5A3.5 3.5 0 0 0 7.3 10M17 5h3.2v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v3.5M8 20.5h8M9.5 20.5v-1a2 2 0 0 1 2-2h1a2 2 0 0 1 2 2v1" />
      <path d="m12 5.6.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2L9.1 7.7l2-.3z" {...SOLID} />
    </Icon>
  )
}
