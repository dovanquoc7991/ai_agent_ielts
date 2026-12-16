import { Outlet, ScrollRestoration } from 'react-router'
import { AuthDialog } from '../features/auth/AuthDialog'
import { AuthProvider } from '../features/auth/AuthProvider'
import { CookieNotice } from '../features/cookies/CookieNotice'
import { HeartNotifier } from '../features/plan/HeartNotifier'
import { RewardNotifier } from '../features/quests/RewardNotifier'
import { PracticeLoaderProvider } from '../features/practice/loading/PracticeLoaderProvider'
import { LocaleSync } from '../i18n/LocaleSync'
import { useT } from '../i18n/i18nContext'
import { useRouteFocus } from './useRouteFocus'

/**
 * Top-level route element: auth state, account locale sync, skip link, the auth / onboarding dialog,
 * focus management and scroll restoration.
 */
export function RootLayout() {
  useRouteFocus()
  const { t } = useT()
  return (
    <AuthProvider>
      <LocaleSync />
      <a className="skip-link" href="#main">
        {t('shell.skipToContent')}
      </a>
      <PracticeLoaderProvider>
        <Outlet />
      </PracticeLoaderProvider>
      <AuthDialog />
      <CookieNotice />
      <ScrollRestoration />
      <RewardNotifier />
      <HeartNotifier />
    </AuthProvider>
  )
}
