import { useState } from 'react'
import { Mail } from 'lucide-react'
import { Link } from 'react-router'
import { settingString } from '../api'
import { SocialIcons } from '../components/ui/SocialIcons'
import { useT } from '../i18n/i18nContext'
import { Brand } from './Brand'
import { useSiteInfo } from './siteInfo'
import './layout.css'

export function Footer() {
  const { settings, siteName, tagline } = useSiteInfo()
  const { t } = useT()
  const [year] = useState(() => new Date().getFullYear())
  // The site phone is deliberately not shown (only the Zalo button uses it).
  const email = settingString(settings, 'contact_email')
  const address = settingString(settings, 'address')
  const hasContact = Boolean(email || address)

  return (
    <footer className="ftr">
      <div className="ftr__inner">
        <div className="ftr__grid">
          <div className="ftr__brand">
            <Brand />
            {tagline && <p className="ftr__blurb">{tagline}</p>}
            {hasContact && (
              <ul className="ftr__contact" aria-label={t('footer.contactDetails')}>
                {email && (
                  <li>
                    <a href={`mailto:${email}`} className="ftr__email">
                      <Mail size={18} aria-hidden="true" />
                      <span>{email}</span>
                    </a>
                  </li>
                )}
                {address && <li className="ftr__address">{address}</li>}
              </ul>
            )}
            <SocialIcons className="ftr__social" />
          </div>
          <nav aria-label={t('footer.product')} className="ftr__group">
            <h2 className="ftr__heading">{t('footer.product')}</h2>
            <ul>
              <li>
                <Link to="/dashboard/library">{t('footer.speaking')}</Link>
              </li>
              <li>
                <Link to="/dashboard/library">{t('footer.listening')}</Link>
              </li>
              <li>
                <Link to="/dashboard/practice/vocabulary">{t('footer.vocabulary')}</Link>
              </li>
            </ul>
          </nav>
          <nav aria-label={t('footer.company')} className="ftr__group">
            <h2 className="ftr__heading">{t('footer.company')}</h2>
            <ul>
              <li>
                <Link to="/about">{t('footer.about')}</Link>
              </li>
              <li>
                <Link to="/contact">{t('footer.contact')}</Link>
              </li>
            </ul>
          </nav>
          <nav aria-label={t('footer.legal')} className="ftr__group">
            <h2 className="ftr__heading">{t('footer.legal')}</h2>
            <ul>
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
          </nav>
        </div>
        <div className="ftr__bottom">
          <p className="ftr__copy">
            {t('footer.copyright', { year, siteName })}
          </p>
        </div>
      </div>
    </footer>
  )
}
