import { Outlet, ScrollRestoration } from 'react-router'
import { AuthProvider } from '../features/auth/AuthProvider'
import { useRouteFocus } from './useRouteFocus'

/** Top-level route element: auth state, skip link, focus management and scroll restoration. */
export function RootLayout() {
  useRouteFocus()
  return (
    <AuthProvider>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <Outlet />
      <ScrollRestoration />
    </AuthProvider>
  )
}
