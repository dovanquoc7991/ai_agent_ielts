import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'

const BOOKS: MessageKey[] = ['home.art.listening', 'home.art.reading', 'home.art.writing']

/**
 * Slide 2: test booklets by skill and an IELTS band certificate with a ribbon seal. Deliberately a drawing of our
 * own, not a copy of the official Test Report Form (decorative).
 */
export function CertificateArt() {
  const { t } = useT()
  return (
    <svg viewBox="0 0 360 280" className="sart" focusable="false" aria-hidden="true">
      <g className="sart__in">
        {BOOKS.map((label, i) => (
          <g key={label} transform={`translate(${14 + i * 14} ${22 + i * 62})`}>
            <rect className="sart__panel" width="120" height="96" rx="12" />
            <rect className={i === 1 ? 'sart__chip' : 'sart__badge'} width="120" height="28" rx="12" />
            <text className="sart__text sart__text--on-accent" x="14" y="19">
              {t(label)}
            </text>
            <rect className="sart__line" x="14" y="40" width="78" height="7" rx="3.5" />
            <rect className="sart__line" x="14" y="52" width="60" height="7" rx="3.5" />
          </g>
        ))}
      </g>
      <g className="sart__pop">
        <g className="sart__float sart__float--slow">
          <rect className="sart__panel" x="128" y="36" width="216" height="200" rx="14" />
          <rect className="sart__checkbox" x="128" y="36" width="216" height="8" rx="4" />
          <rect className="sart__ring" x="138" y="54" width="196" height="172" rx="8" />
          <text className="sart__text sart__text--cert" x="236" y="86" textAnchor="middle">
            IELTS
          </text>
          <rect className="sart__line" x="176" y="98" width="120" height="7" rx="3.5" />
          <text className="sart__text sart__text--band" x="236" y="150" textAnchor="middle">
            7.5
          </text>
          <rect className="sart__line sart__line--mark" x="186" y="164" width="100" height="7" rx="3.5" />
          <path className="sart__stroke sart__stroke--accent" d="M158 204c10-12 16 8 26-4s12 6 22-2" />
        </g>
      </g>
      <g className="sart__pop" style={{ animationDelay: '500ms' }}>
        <g transform="translate(304 210)">
          <path className="sart__flame" d="M-16 12l-8 44 14-10 10 14 4-42zM16 12l8 44-14-10-10 14-4-42z" />
          <circle className="sart__star" r="28" />
          <circle className="sart__seal-ring" r="20" />
          <path className="sart__check" d="M-9 0l6 7 12-14" />
        </g>
      </g>
    </svg>
  )
}
