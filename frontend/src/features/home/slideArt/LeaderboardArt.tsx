/** Slide 4: a podium with three learners and a star above the winner (decorative). */
export function LeaderboardArt() {
  return (
    <svg viewBox="0 0 360 280" className="sart" focusable="false" aria-hidden="true">
      <g className="sart__in">
        <rect className="sart__panel" x="44" y="170" width="86" height="80" rx="10" />
        <rect className="sart__panel" x="137" y="130" width="86" height="120" rx="10" />
        <rect className="sart__panel" x="230" y="192" width="86" height="58" rx="10" />
        <circle className="sart__dot sart__dot--primary" cx="87" cy="138" r="22" />
        <circle className="sart__dot sart__dot--accent" cx="180" cy="96" r="24" />
        <circle className="sart__dot sart__dot--primary" cx="273" cy="160" r="22" />
      </g>
      <path className="sart__star sart__pop" d="M180 18l8 17 19 3-14 13 3 19-16-9-16 9 3-19-14-13 19-3z" />
    </svg>
  )
}
