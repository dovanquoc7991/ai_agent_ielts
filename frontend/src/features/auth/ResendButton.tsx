import { Button, type ButtonProps } from '../../components/ui/Button'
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
export function ResendButton({ resend, label = 'Resend verification email', variant, size, fullWidth }: ResendButtonProps) {
  const { status, cooldown, send } = resend
  const announcement = cooldown.active
    ? cooldown.started
      ? `Email sent. You can resend in ${RESEND_COOLDOWN_SECONDS} seconds.`
      : ''
    : cooldown.ended
      ? 'You can resend now.'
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
            <span aria-hidden="true">Resend in {cooldown.secondsLeft}s</span>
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
