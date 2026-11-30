import { Link, Outlet } from 'react-router'
import { useT } from '../i18n/i18nContext'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'
import { ThemeToggle } from '../theme'
import { Brand } from './Brand'
import './auth.css'

/**
 * Minimal chrome for auth screens: a full-width header (logo left; language and theme right), then the form
 * centred in a single column with the legal links below it.
 */
export function AuthLayout() {
  const { t } = useT()
  return (
    <div className="authl">
      <header className="authl__bar">
        <Brand />
        <div className="authl__actions">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="authl__main">
        <Outlet />
        <p className="authl__legal">
          <Link to="/terms">{t('auth.legalTerms')}</Link>
          <Link to="/privacy">{t('auth.legalPrivacy')}</Link>
        </p>
      </main>
    </div>
  )
}
