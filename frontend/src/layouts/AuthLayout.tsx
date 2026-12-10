import { Outlet } from 'react-router'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'
import { ThemeToggle } from '../theme'
import { Brand } from './Brand'
import './auth.css'

/**
 * Minimal chrome for auth screens: a full-width header (logo left; language and theme right), then the form
 * centred in a single column.
 */
export function AuthLayout() {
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
      </main>
    </div>
  )
}
