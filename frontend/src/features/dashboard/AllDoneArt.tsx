/* Hand-drawn party popper for "every quest of today is done" (decorative, hidden from assistive technology). */
export function AllDoneArt({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 150 112" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="60" cy="103" rx="34" ry="5" fill="#6d3df2" fillOpacity=".16" />
      {/* Cone, its stripes and its open mouth */}
      <path d="M36 100 60 44l32 30z" fill="#6d3df2" />
      <path d="m45 79 19 15M53 61l29 23" stroke="#ffc94d" strokeWidth="6" />
      <ellipse cx="76" cy="59" rx="22" ry="7" transform="rotate(43 76 59)" fill="#3a1b9e" />
      {/* Streamers */}
      <path d="M74 48c-2-14 6-12 6-24s8-12 6-18" stroke="#ff7a8a" strokeWidth="4" />
      <path d="M84 54c12-4 6-14 18-18s6-14 18-14" stroke="#35c3a3" strokeWidth="4" />
      <path d="M88 66c10 4 12-8 22-2s14-4 24 2" stroke="#ffc94d" strokeWidth="4" />
      {/* Confetti */}
      <path d="m60 20 3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z" fill="#ffc94d" />
      <circle cx="104" cy="14" r="4" fill="#ff7a8a" />
      <circle cx="126" cy="46" r="4" fill="#6d3df2" />
      <circle cx="42" cy="38" r="3.5" fill="#35c3a3" />
      <path d="m112 82 8 4m12-56 6-5M36 14l5 6" stroke="#6d3df2" strokeWidth="4" />
    </svg>
  )
}
