import { useState } from 'react'
import { Link } from 'react-router'
import { useT } from '../i18n/i18nContext'
import { useSiteInfo } from './siteInfo'

/** Compact footer of the signed-in shell (right rail, or the bottom of the main column below 1280px). */
export function MiniFooter() {
  const { siteName } = useSiteInfo()
  const { t } = useT()
  const [year] = useState(() => new Date().getFullYear())
  return (
    <footer className="minifooter">
      <ul className="minifooter__links">
        <li>
          <Link to="/about">{t('footer.about')}</Link>
        </li>
        <li>
          <Link to="/contact">{t('footer.contact')}</Link>
        </li>
        <li>
          <Link to="/terms">{t('footer.terms')}</Link>
        </li>
        <li>
          <Link to="/privacy">{t('footer.privacy')}</Link>
        </li>
        <li>
          <Link to="/refund-policy">{t('footer.refund')}</Link>
        </li>
      </ul>
      <p className="minifooter__copy">{t('footer.copyright', { year, siteName })}</p>
    </footer>
  )
}
