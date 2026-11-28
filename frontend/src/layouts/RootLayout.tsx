import { Outlet, ScrollRestoration } from 'react-router'
import { AuthProvider } from '../features/auth/AuthProvider'
import { CartProvider } from '../features/cart/CartProvider'
import { useRouteFocus } from './useRouteFocus'

/** Top-level route element: auth state, cart, skip link, focus management and scroll restoration. */
export function RootLayout() {
  useRouteFocus()
  return (
    <AuthProvider>
      <CartProvider>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <Outlet />
        <ScrollRestoration />
      </CartProvider>
    </AuthProvider>
  )
}
