import { useT } from '../../../i18n/i18nContext'

/** Step 3 art: a payment card behind a receipt with a lock and a "Paid" status pill (decorative). */
export function PayArt() {
  const { t } = useT()
  return (
    <svg viewBox="0 0 160 120" className="stepart" focusable="false" aria-hidden="true">
      <rect className="stepart__soft stepart__outline" x="8" y="14" width="104" height="66" rx="10" />
      <rect className="stepart__outline stepart__none" x="20" y="28" width="18" height="14" rx="3" />
      <path className="stepart__stroke" d="M20 35h18M29 28v14" />
      <rect className="stepart__line stepart__line--strong" x="20" y="56" width="60" height="6" rx="3" />
      <rect className="stepart__line" x="20" y="66" width="34" height="5" rx="2.5" />

      <rect className="stepart__panel" x="60" y="40" width="94" height="72" rx="10" />
      <path className="stepart__stroke" d="M75 58v-4a5 5 0 0 1 10 0v4" />
      <rect className="stepart__accent" x="72" y="57" width="16" height="13" rx="3" />
      <rect className="stepart__line stepart__line--strong" x="96" y="56" width="44" height="5" rx="2.5" />
      <rect className="stepart__line" x="96" y="65" width="28" height="5" rx="2.5" />
      <rect className="stepart__pill" x="62" y="84" width="90" height="20" rx="10" />
      <text className="stepart__pill-text" x="107" y="98" textAnchor="middle">
        {t('home.steps.art.paid')}
      </text>
    </svg>
  )
}
