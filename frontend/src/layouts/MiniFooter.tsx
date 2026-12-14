import { useState } from 'react'
import { Link } from 'react-router'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'
import { useT } from '../i18n/i18nContext'
import { ThemeToggle } from '../theme'
import { useSiteInfo } from './siteInfo'

/** Compact footer of the signed-in shell (right rail, or the bottom of the main column below 1280px). */
export function MiniFooter({ compact = false }: { compact?: boolean }) {
  const { siteName } = useSiteInfo()
  const { t } = useT()
  const [year] = useState(() => new Date().getFullYear())
  return (
    <footer className={`minifooter${compact ? ' minifooter--compact' : ''}`}>
      {!compact && (
        <>
          <ul className="minifooter__links">
            <li>
              <Link to="/about">{t('footer.about')}</Link>
            </li>
            <li>
              <Link to="/contact">{t('footer.contact')}</Link>
            </li>
            <li>
              <Link to="/payment-methods">{t('footer.paymentMethods')}</Link>
            </li>
            <li>
              <Link to="/refund-policy">{t('footer.refundPolicy')}</Link>
            </li>
          </ul>
          <p className="minifooter__copy">{t('footer.copyright', { year, siteName })}</p>
        </>
      )}
      <div className="minifooter__controls">
        <LanguageSwitcher />
        <ThemeToggle />
      </div>
    </footer>
  )
}
