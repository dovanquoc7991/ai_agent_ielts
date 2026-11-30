import { useCallback, useRef, useState } from 'react'
import { isApiError, resendVerification } from '../../api'
import { useToast } from '../../components/ui/toastContext'
import { useT } from '../../i18n/i18nContext'
import { useAuth } from './authContext'
import { useCooldown, type Cooldown } from './useCooldown'

export const RESEND_COOLDOWN_SECONDS = 60
export const RESEND_STORAGE_KEY = 'verify-resend-until'

export type ResendStatus = 'idle' | 'sending' | 'sent' | 'error'

export interface ResendVerification {
  status: ResendStatus
  cooldown: Cooldown
  send: () => Promise<void>
}

/** Resend the verification email with a 60s cooldown that survives a reload (sessionStorage). */
export function useResendVerification(): ResendVerification {
  const cooldown = useCooldown(RESEND_STORAGE_KEY)
  const toast = useToast()
  const { t } = useT()
  const { refresh } = useAuth()
  const [status, setStatus] = useState<ResendStatus>('idle')
  const busy = useRef(false)

  const send = useCallback(async () => {
    if (busy.current || cooldown.active) return
    busy.current = true
    setStatus('sending')
    try {
      await resendVerification()
      cooldown.start(RESEND_COOLDOWN_SECONDS)
      setStatus('sent')
      toast.success(t('auth.resend.toast'))
    } catch (err) {
      if (isApiError(err) && err.status === 429) {
        cooldown.start(err.retryAfter ?? RESEND_COOLDOWN_SECONDS)
        setStatus('idle')
      } else if (isApiError(err) && (err.status === 409 || err.status === 422)) {
        await refresh()
        setStatus('idle')
      } else {
        // No cooldown on failure: the button is usable again straight away.
        setStatus('error')
      }
    } finally {
      busy.current = false
    }
  }, [cooldown, refresh, toast, t])

  return { status, cooldown, send }
}
