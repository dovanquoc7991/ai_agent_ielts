import { useT } from '../../../i18n/i18nContext'

/** Step 4 art: an unlocked padlock next to a package badge marked "Active" (decorative). */
export function AccessArt() {
  const { t } = useT()
  return (
    <svg viewBox="0 0 160 120" className="stepart" focusable="false" aria-hidden="true">
      {/* Open shackle: the right leg is lifted clear of the body. */}
      <path className="stepart__stroke stepart__stroke--thick" d="M24 58V38a12 12 0 0 1 24 0v4" />
      <rect className="stepart__soft stepart__outline" x="12" y="56" width="48" height="44" rx="9" />
      <circle className="stepart__accent" cx="36" cy="74" r="5" />
      <rect className="stepart__accent" x="34" y="76" width="4" height="12" rx="2" />

      <rect className="stepart__panel stepart__panel--active" x="68" y="28" width="86" height="70" rx="10" />
      <rect className="stepart__line stepart__line--strong" x="78" y="40" width="44" height="6" rx="3" />
      <rect className="stepart__line" x="78" y="52" width="30" height="5" rx="2.5" />
      <rect className="stepart__pill" x="70" y="68" width="82" height="20" rx="10" />
      <text className="stepart__pill-text" x="111" y="82" textAnchor="middle">
        {t('home.steps.art.active')}
      </text>
    </svg>
  )
}
