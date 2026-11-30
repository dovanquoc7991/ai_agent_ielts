/** Slide 4: a game pad, a star, a streak flame and a progress ring (decorative). */
export function GamePracticeArt() {
  // Progress ring: 70% of a 44px-radius circle.
  const c = 2 * Math.PI * 44
  return (
    <svg viewBox="0 0 360 280" className="sart" focusable="false" aria-hidden="true">
      <g className="sart__in">
        <path
          className="sart__panel"
          d="M86 110h132c30 0 50 24 54 62l6 46c3 22-22 34-38 18l-30-30h-116l-30 30c-16 16-41 4-38-18l6-46c4-38 24-62 54-62z"
        />
        <path className="sart__stroke" d="M88 152v32M72 168h32" />
        <circle className="sart__dot sart__dot--accent" cx="214" cy="158" r="9" />
        <circle className="sart__dot sart__dot--primary" cx="238" cy="180" r="9" />
      </g>
      <g className="sart__pop">
        <g transform="translate(286 70)">
          <circle className="sart__track-ring" r="44" />
          <circle className="sart__progress" r="44" strokeDasharray={`${c * 0.7} ${c}`} transform="rotate(-90)" />
          <path className="sart__star" d="M0-18l5.3 10.8 11.9 1.7-8.6 8.4 2 11.8L0 9l-10.6 5.6 2-11.8-8.6-8.4 11.9-1.7z" />
        </g>
      </g>
      <path
        className="sart__flame sart__pop"
        style={{ animationDelay: '150ms' }}
        d="M70 24c18 22 34 34 34 58a34 34 0 0 1-68 0c0-14 8-22 14-30 2 10 6 16 12 18-2-16 0-30 8-46z"
      />
    </svg>
  )
}
