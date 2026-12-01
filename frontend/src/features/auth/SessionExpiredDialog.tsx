import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { useT } from '../../i18n/i18nContext'
import { useAuth } from './authContext'
import { homeAuthHref, withoutAuthParams } from './authDialogUrl'

/** Pages that only make sense signed in. Elsewhere the header silently becomes the guest one. */
export function isProtectedPath(pathname: string, search = ''): boolean {
  if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) return true
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return true
  // Also under RequireAuth (src/router/routes.tsx).
  if (pathname === '/checkout' || pathname.startsWith('/orders/')) return true
  if (pathname === '/verify-email') return !new URLSearchParams(search).has('signature')
  return false
}

/** Non-dismissible alertdialog shown once when a 401 ends a signed-in session on a protected page. */
export function SessionExpiredDialog() {
  const { sessionExpired, dismissSessionExpired } = useAuth()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const { t } = useT()
  const protectedPage = isProtectedPath(pathname, search)
  const open = sessionExpired && protectedPage

  useEffect(() => {
    if (sessionExpired && !protectedPage) dismissSessionExpired()
  }, [sessionExpired, protectedPage, dismissSessionExpired])

  const goToLogin = () => {
    const target = homeAuthHref('login', withoutAuthParams({ pathname, search }))
    // The flag is cleared by the effect above once the location leaves the protected page; clearing it
    // here would let RequireAuth redirect first, with its own notice.
    navigate(target, { replace: true, state: { notice: 'expired' } })
  }

  return (
    <Modal
      open={open}
      onClose={() => {}}
      dismissible={false}
      role="alertdialog"
      size="sm"
      title={t('auth.expired.title')}
      description={t('auth.expired.description')}
      footer={<Button onClick={goToLogin}>{t('auth.expired.login')}</Button>}
    />
  )
}
