import { useT } from '../../../i18n/i18nContext'

/** Step 1 art: an upload arrow bobs, a page drops into the tray and the tray's bar fills. */
export function SubmitStepArt() {
  return (
    <svg viewBox="0 0 160 100" className="aia" focusable="false" aria-hidden="true">
      <g className="aisu__page">
        <rect className="aia__panel" x="58" y="14" width="40" height="50" rx="5" />
        <rect className="aia__line aia__line--strong" x="65" y="24" width="26" height="4" rx="2" />
        <rect className="aia__line" x="65" y="33" width="22" height="4" rx="2" />
        <rect className="aia__line" x="65" y="42" width="26" height="4" rx="2" />
        <rect className="aia__line" x="65" y="51" width="18" height="4" rx="2" />
      </g>
      <path className="aia__panel aia__panel--tray" d="M36 58h18l6 10h36l6-10h18v26a6 6 0 0 1-6 6H42a6 6 0 0 1-6-6z" />
      <rect className="aia__track" x="50" y="78" width="60" height="5" rx="2.5" />
      <rect className="aia__bar aisu__fill" x="50" y="78" width="60" height="5" rx="2.5" />
      <g className="aisu__arrow">
        <path className="aia__stroke" d="M136 52V22M126 32l10-10 10 10" />
      </g>
    </svg>
  )
}

/** Step 2 art: an "AI" chip that sparkles, dots orbiting it and a spinning progress ring. */
export function AnalyseStepArt() {
  const { t } = useT()
  return (
    <svg viewBox="0 0 160 100" className="aia" focusable="false" aria-hidden="true">
      <circle className="aia__track-ring" cx="80" cy="50" r="36" />
      <circle className="aia__ring aian__ring" cx="80" cy="50" r="36" pathLength="1" />
      <g className="aian__orbit">
        <circle className="aia__fill" cx="80" cy="6" r="4" />
        <circle className="aian__dot" cx="118" cy="72" r="3.5" />
        <circle className="aian__dot aian__dot--alt" cx="42" cy="72" r="3" />
      </g>
      <rect className="aia__chip" x="58" y="34" width="44" height="32" rx="10" />
      <text className="aia__text aia__text--chip" x="80" y="55" textAnchor="middle">
        {t('home.ai.art.ai')}
      </text>
      <path className="aian__sparkle" d="M102 24l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" />
    </svg>
  )
}

/** Step 3 art: a report card slides up, then its bars fill and the band chip pops in. */
export function ReportStepArt() {
  const { t } = useT()
  return (
    <svg viewBox="0 0 160 100" className="aia" focusable="false" aria-hidden="true">
      <g className="aire__card">
        <rect className="aia__panel aia__panel--front" x="30" y="6" width="100" height="88" rx="10" />
        <rect className="aia__line aia__line--strong" x="42" y="18" width="44" height="5" rx="2.5" />
        {[0.8, 0.6, 0.7].map((v, i) => (
          <g key={i}>
            <rect className="aia__track" x="42" y={32 + i * 12} width="76" height="6" rx="3" />
            <rect
              className="aia__bar aire__bar"
              x="42"
              y={32 + i * 12}
              width={Math.round(76 * v)}
              height="6"
              rx="3"
              style={{ animationDelay: `${600 + i * 200}ms` }}
            />
          </g>
        ))}
        <g className="aire__chip">
          <rect className="aia__chip" x="42" y="70" width="76" height="16" rx="8" />
          <text className="aia__text aia__text--chip-sm" x="80" y="82" textAnchor="middle">
            {t('home.ai.art.band')}
          </text>
        </g>
      </g>
    </svg>
  )
}
