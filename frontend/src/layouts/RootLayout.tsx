import { Outlet, ScrollRestoration } from 'react-router'
import { useRouteFocus } from './useRouteFocus'

/** Top-level route element: skip link, focus management and scroll restoration. */
export function RootLayout() {
  useRouteFocus()
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <Outlet />
      <ScrollRestoration />
    </>
  )
}
