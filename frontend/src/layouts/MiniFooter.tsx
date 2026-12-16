import { useState } from 'react'
import { Link } from 'react-router'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'
import { useT } from '../i18n/i18nContext'
import { ThemeToggle } from '../theme'
import { useSiteInfo } from './siteInfo'

interface MiniFooterProps {
  /** The slim rail: language and theme only. */
  compact?: boolean
  /** Off where the slim rail already holds language and theme. */
  controls?: boolean
  /** Off when another footer on the page is the page's footer landmark. */
  landmark?: boolean
}

/** Compact footer of the signed-in shell: in the right rail, or at the bottom of the main column below 1280px. */
export function MiniFooter({ compact = false, controls = true, landmark = true }: MiniFooterProps) {
  const { siteName } = useSiteInfo()
  const { t } = useT()
  const [year] = useState(() => new Date().getFullYear())
  const Tag = landmark ? 'footer' : 'div'
  return (
    <Tag className={`minifooter${compact ? ' minifooter--compact' : ''}`}>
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
            <li>
              <Link to="/terms">{t('footer.terms')}</Link>
            </li>
            <li>
              <Link to="/privacy-policy">{t('footer.privacyPolicy')}</Link>
            </li>
            <li>
              <Link to="/cookie-policy">{t('footer.cookiePolicy')}</Link>
            </li>
          </ul>
          <p className="minifooter__copy">{t('footer.copyright', { year, siteName })}</p>
        </>
      )}
      {controls && (
        <div className="minifooter__controls">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      )}
    </Tag>
  )
}
