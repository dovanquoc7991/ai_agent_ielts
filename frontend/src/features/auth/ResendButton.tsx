import { Button, type ButtonProps } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { RESEND_COOLDOWN_SECONDS, type ResendVerification } from './useResendVerification'

interface ResendButtonProps {
  resend: ResendVerification
  label?: string
  variant?: ButtonProps['variant']
  size?: ButtonProps['size']
  fullWidth?: boolean
}

/**
 * Resend button with a visual countdown. Ticks are aria-hidden; only the start and the end of
 * the cooldown are announced, through one polite status region.
 */
export function ResendButton({ resend, label: labelProp, variant, size, fullWidth }: ResendButtonProps) {
  const { status, cooldown, send } = resend
  const { t } = useT()
  const label = labelProp ?? t('auth.resend.label')
  const announcement = cooldown.active
    ? cooldown.started
      ? t('auth.resend.started', { seconds: RESEND_COOLDOWN_SECONDS })
      : ''
    : cooldown.ended
      ? t('auth.resend.ended')
      : ''
  return (
    <>
      <Button
        variant={variant}
        size={size}
        fullWidth={fullWidth}
        loading={status === 'sending'}
        aria-disabled={cooldown.active || undefined}
        onClick={() => void send()}
      >
        {cooldown.active ? (
          <>
            <span aria-hidden="true">{t('auth.resend.resendIn', { seconds: cooldown.secondsLeft })}</span>
            <span className="visually-hidden">{label}</span>
          </>
        ) : (
          label
        )}
      </Button>
      <span className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </span>
    </>
  )
}
