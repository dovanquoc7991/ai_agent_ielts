import { Outlet, ScrollRestoration } from 'react-router'
import { AuthProvider } from '../features/auth/AuthProvider'
import { LocaleSync } from '../i18n/LocaleSync'
import { useT } from '../i18n/i18nContext'
import { useRouteFocus } from './useRouteFocus'

/** Top-level route element: auth state, account locale sync, skip link, focus management and scroll restoration. */
export function RootLayout() {
  useRouteFocus()
  const { t } = useT()
  return (
    <AuthProvider>
      <LocaleSync />
      <a className="skip-link" href="#main">
        {t('shell.skipToContent')}
      </a>
      <Outlet />
      <ScrollRestoration />
    </AuthProvider>
  )
}
