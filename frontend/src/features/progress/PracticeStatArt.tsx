/*
 * The four icons of the Practice stat cards, drawn like the Practice page illustrations (gradient face over a darker
 * edge). Decorative: the card's label names the value.
 */
import type { ReactNode } from 'react'

function Art({ id, from, to, children }: { id: string; from: string; to: string; children: ReactNode }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 48 48">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
      </defs>
      {children}
    </svg>
  )
}

/** Words mastered: a green book with a gold star. */
export function MasteredArt() {
  return (
    <Art id="pr-art-mastered" from="#46c98a" to="#0b7a4b">
      <rect x="8" y="7" width="30" height="38" rx="6" fill="#07583a" />
      <rect x="8" y="4" width="30" height="37" rx="6" fill="url(#pr-art-mastered)" />
      <path d="M14 4v37" stroke="#ffffff" strokeOpacity=".45" strokeWidth="2" />
      <path d="M19 13h13M19 19h9" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
      <circle cx="34" cy="34" r="11" fill="#ffc94d" stroke="#ffffff" strokeWidth="2" />
      <path d="M34 27.5l1.9 3.9 4.3.6-3.1 3 .7 4.3-3.8-2-3.8 2 .7-4.3-3.1-3 4.3-.6z" fill="#8a5200" />
    </Art>
  )
}

/** Review accuracy: two violet flashcards with a check. */
export function ReviewArt() {
  return (
    <Art id="pr-art-review" from="#a98bff" to="#6d3df2">
      <rect x="5" y="9" width="27" height="33" rx="6" fill="#cfc2fd" transform="rotate(-12 18 25)" />
      <rect x="15" y="10" width="28" height="35" rx="6" fill="#3a1b9e" />
      <rect x="15" y="7" width="28" height="35" rx="6" fill="url(#pr-art-review)" />
      <path d="M21.5 24.5l5.5 5.5 10-11" fill="none" stroke="#ffffff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    </Art>
  )
}

/** Spelling accuracy: blue headphones over a letter tile. */
export function SpellingArt() {
  return (
    <Art id="pr-art-spelling" from="#62a0ff" to="#1f5fd6">
      <path d="M8 28v-6C8 12.6 15.2 6 24 6s16 6.600 16 16v6" fill="none" stroke="url(#pr-art-spelling)" strokeWidth="5" strokeLinecap="round" />
      <rect x="4" y="24" width="11" height="17" rx="5" fill="url(#pr-art-spelling)" />
      <rect x="33" y="24" width="11" height="17" rx="5" fill="url(#pr-art-spelling)" />
      <rect x="15" y="25" width="18" height="20" rx="5" fill="#c98a12" />
      <rect x="15" y="22" width="18" height="20" rx="5" fill="#ffd36b" />
      <text x="24" y="37.5" textAnchor="middle" fontFamily="Inter, system-ui, sans-serif" fontWeight="800" fontSize="15" fill="#7a4a00">
        A
      </text>
    </Art>
  )
}

/** Game score: an amber controller. */
export function ScoreArt() {
  return (
    <Art id="pr-art-score" from="#ffc94d" to="#e08a00">
      <path d="M13 15h22c7 0 11 7 9.600 17-1 7-6 9.500-9.600 5.500L31 33H17l-4 4.500C9.400 41.500 4.400 39 3.400 32 2 22 6 15 13 15z" fill="#a15f00" />
      <path d="M13 11h22c7 0 11 7 9.600 17-1 7-6 9.500-9.600 5.500L31 29H17l-4 4.500C9.400 37.500 4.400 35 3.400 28 2 18 6 11 13 11z" fill="url(#pr-art-score)" />
      <path d="M11 20.500h10M16 15.500v10" stroke="#ffffff" strokeWidth="3.500" strokeLinecap="round" />
      <circle cx="33" cy="17" r="2.800" fill="#ffffff" />
      <circle cx="38" cy="22" r="2.800" fill="#ffffff" />
    </Art>
  )
}
