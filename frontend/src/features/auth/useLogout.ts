import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router'
import { useToast } from '../../components/ui/toastContext'
import { useT } from '../../i18n/i18nContext'
import { useAuth } from './authContext'

/** Logs out, clears the cache (done by the provider), returns home and tells the user. */
export function useLogout() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const { t } = useT()
  const [pending, setPending] = useState(false)

  const run = useCallback(async () => {
    if (pending) return
    setPending(true)
    try {
      await logout()
      navigate('/', { replace: true })
      toast.info(t('auth.logout.done'))
    } catch {
      toast.error(t('auth.logout.failed'))
    } finally {
      setPending(false)
    }
  }, [logout, navigate, toast, pending, t])

  return { logout: run, pending }
}
