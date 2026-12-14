/** Hand-drawn trophy for the result page (decorative). */
export function TrophyArt() {
  return (
    <svg className="fc-trophy" viewBox="0 0 170 150" fill="none" aria-hidden="true">
      <ellipse cx="85" cy="138" rx="46" ry="7" className="fc-trophy__shadow" />
      <path d="M50 30H28c0 24 10 38 30 42" className="fc-trophy__handle" />
      <path d="M120 30h22c0 24-10 38-30 42" className="fc-trophy__handle" />
      <path d="M48 18h74v28c0 22-16 38-37 38S48 68 48 46Z" className="fc-trophy__cup" />
      <path d="M60 22h14v26c0 14 6 24 14 30-18-2-28-16-28-32Z" className="fc-trophy__shine" />
      <rect x="76" y="84" width="18" height="22" rx="3" className="fc-trophy__stem" />
      <rect x="58" y="106" width="54" height="16" rx="6" className="fc-trophy__cup" />
      <rect x="66" y="122" width="38" height="10" rx="4" className="fc-trophy__stem" />
      <path d="M85 31l5.4 11 12 1.6-8.8 8.3 2.2 12L85 58l-10.8 5.9 2.2-12-8.8-8.3 12-1.6Z" className="fc-trophy__star" />
    </svg>
  )
}
