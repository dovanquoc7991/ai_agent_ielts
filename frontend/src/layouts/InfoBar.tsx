import { Link } from 'react-router'
import { BANNER } from '../config/banner'
import { useT } from '../i18n/i18nContext'
import './layout.css'

const EXTERNAL = /^(https?:)?\/\//i

/**
 * Full-width promotion strip above the public header (not sticky: it scrolls away). Shows the text
 * (and optional coupon code) from src/config/banner.ts centred on the brand gradient; with an href the
 * whole strip is a link. Renders nothing when the config is null. A periodic decorative shine sweeps
 * across it (CSS only, off under reduced motion).
 */
export function InfoBar() {
  const { locale, t } = useT()
  if (!BANNER) return null
  const content = (
    <span className="infobar__content">
      <span className="infobar__text">{BANNER.text[locale]}</span>
      {BANNER.code && (
        <>
          {' '}
          <span className="infobar__code">{BANNER.code}</span>
        </>
      )}
    </span>
  )
  return (
    <section className="infobar" aria-label={t('shell.advertisement')}>
      {!BANNER.href ? (
        <div className="infobar__banner">{content}</div>
      ) : EXTERNAL.test(BANNER.href) ? (
        <a className="infobar__banner" href={BANNER.href} target="_blank" rel="noopener noreferrer">
          {content}{' '}
          <span className="visually-hidden">{t('common.opensInNewTab')}</span>
        </a>
      ) : (
        <Link className="infobar__banner" to={BANNER.href}>
          {content}
        </Link>
      )}
    </section>
  )
}
