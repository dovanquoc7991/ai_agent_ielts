import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router'
import { useToast } from '../../components/ui/toastContext'
import { useAuth } from './authContext'

/** Logs out, clears the cache (done by the provider), returns home and tells the user. */
export function useLogout() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [pending, setPending] = useState(false)

  const run = useCallback(async () => {
    if (pending) return
    setPending(true)
    try {
      await logout()
      navigate('/', { replace: true })
      toast.info('You have been logged out.')
    } catch {
      toast.error('Could not log out. Please try again.')
    } finally {
      setPending(false)
    }
  }, [logout, navigate, toast, pending])

  return { logout: run, pending }
}
