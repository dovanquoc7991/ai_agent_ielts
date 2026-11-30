import { useT } from '../../../i18n/i18nContext'

/** Spell It art: a speaker sends pulsing sound waves while the letters drop into their boxes one by one. */
export function SpellItArt() {
  const { t } = useT()
  const letters = Array.from(t('home.play.art.spell')).slice(0, 5)
  return (
    <svg viewBox="0 0 160 100" className="pa" focusable="false" aria-hidden="true">
      <path className="pa__fill" d="M52 18h8l10-8v28l-10-8h-8z" />
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          className="pa__stroke psi__wave"
          d={`M${78 + i * 8} ${16 - i * 3}c${4 + i * 2} ${5 + i * 3} ${4 + i * 2} ${11 + i * 3} 0 ${16 + i * 6}`}
          style={{ animationDelay: `${i * 400}ms` }}
        />
      ))}
      {letters.map((ch, i) => (
        <g key={i}>
          <rect className="pa__panel" x={8 + i * 30} y="56" width="24" height="30" rx="6" />
          <text
            className="pa__text pa__text--letter psi__letter"
            x={20 + i * 30}
            y="77"
            textAnchor="middle"
            style={{ animationDelay: `${i * 400}ms` }}
          >
            {ch}
          </text>
        </g>
      ))}
    </svg>
  )
}
