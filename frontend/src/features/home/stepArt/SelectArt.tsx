/** Step 2 art: two package cards, the second highlighted with a check (decorative). */
export function SelectArt() {
  return (
    <svg viewBox="0 0 160 120" className="stepart" focusable="false" aria-hidden="true">
      <rect className="stepart__panel" x="10" y="26" width="64" height="82" rx="10" />
      <rect className="stepart__line stepart__line--strong" x="20" y="38" width="30" height="6" rx="3" />
      <rect className="stepart__line" x="20" y="52" width="40" height="10" rx="5" />
      <rect className="stepart__line" x="20" y="70" width="42" height="4" rx="2" />
      <rect className="stepart__line" x="20" y="80" width="32" height="4" rx="2" />
      <rect className="stepart__line" x="20" y="92" width="44" height="8" rx="4" />

      <rect className="stepart__panel stepart__panel--active" x="84" y="14" width="66" height="94" rx="10" />
      <rect className="stepart__accent" x="94" y="28" width="32" height="6" rx="3" />
      <rect className="stepart__soft" x="94" y="42" width="42" height="12" rx="6" />
      <rect className="stepart__line" x="94" y="62" width="44" height="4" rx="2" />
      <rect className="stepart__line" x="94" y="72" width="34" height="4" rx="2" />
      <rect className="stepart__accent" x="94" y="88" width="46" height="10" rx="5" />
      <circle className="stepart__accent" cx="148" cy="16" r="11" />
      <path className="stepart__stroke stepart__stroke--on" d="M142.5 16.5l3.6 3.6 6.4-7" />
    </svg>
  )
}
