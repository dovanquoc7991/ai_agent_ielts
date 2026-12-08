import { useToast } from '../../components/ui/toastContext'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { describeWait, type ThrottleState } from '../auth/throttle'
import { classifyFormError } from '../auth/formErrors'

/**
 * Toasts of the autosaving Settings page: a short "Saved", or why a change was not saved. A 422 on a known field shows
 * that field's translated message (`fieldMessages`; the server's text is English only), a 429 the wait, anything else a
 * generic failure. A 429 also starts the throttle lock when one is passed.
 */
export function useSaveFeedback(fieldMessages: Partial<Record<string, MessageKey>> = {}, throttle?: ThrottleState) {
  const { t } = useT()
  const toast = useToast()
  return {
    saved: () => toast.success(t('settings.saved'), { id: 'settings-saved', duration: 2000 }),
    failed: (err: unknown) => {
      const f = classifyFormError(err, { fields: Object.keys(fieldMessages) })
      if (f.kind === 'throttled') {
        throttle?.lock(f.retryAfter)
        toast.error(t('settings.throttled', { wait: describeWait(f.retryAfter ?? 60, t) }))
        return
      }
      const field = f.kind === 'fields' ? Object.keys(f.fields).find((name) => fieldMessages[name]) : undefined
      const key = field ? fieldMessages[field] : undefined
      toast.error(t(key ?? 'settings.saveFailed'))
    },
  }
}
