/** Step 1 art: a profile card with an avatar, a name line and an email line (decorative). */
export function AccountArt() {
  return (
    <svg viewBox="0 0 160 120" className="stepart" focusable="false" aria-hidden="true">
      <rect className="stepart__soft" x="24" y="12" width="124" height="90" rx="12" />
      <rect className="stepart__panel" x="12" y="22" width="126" height="88" rx="12" />
      <circle className="stepart__soft stepart__outline" cx="42" cy="56" r="16" />
      <circle className="stepart__accent" cx="42" cy="51" r="5" />
      <path className="stepart__accent" d="M32 66.5a10 8 0 0 1 20 0z" />
      <rect className="stepart__line stepart__line--strong" x="66" y="46" width="54" height="8" rx="4" />
      <rect className="stepart__line" x="66" y="60" width="36" height="6" rx="3" />
      {/* Email row: an envelope and its line. */}
      <rect className="stepart__outline stepart__none" x="26" y="84" width="16" height="12" rx="2" />
      <path className="stepart__stroke" d="M27 86l7 5.5 7-5.5" />
      <rect className="stepart__line" x="50" y="87" width="72" height="6" rx="3" />
      <circle className="stepart__accent" cx="138" cy="22" r="10" />
      <path className="stepart__stroke stepart__stroke--on" d="M138 17.5v9M133.5 22h9" />
    </svg>
  )
}
