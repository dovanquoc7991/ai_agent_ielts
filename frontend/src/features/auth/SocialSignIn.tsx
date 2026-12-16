import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link, useSearchParams } from 'react-router'
import { SOCIAL_PROVIDER_NAMES, SOCIAL_PROVIDERS, socialRedirectUrl, type SocialProvider } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { getSafeNext } from './redirect'

/** Brand-coloured marks, drawn inline (decorative: the label always names the provider). */
export function ProviderMark({ provider, size = 20 }: { provider: SocialProvider; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      {provider === 'google' ? (
        <>
          <path
            fill="#4285F4"
            d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.63h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.8Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.3A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.3V6.6H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.4l4.01-3.1Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.77c1.76 0 3.34.6 4.59 1.8l3.44-3.45A11.96 11.96 0 0 0 12 0 12 12 0 0 0 1.27 6.6l4.01 3.1C6.22 6.88 8.87 4.77 12 4.77Z"
          />
        </>
      ) : (
        <>
          <path
            fill="#1877F2"
            d="M24 12a12 12 0 1 0-13.88 11.85v-8.38H7.08V12h3.04V9.36c0-3 1.79-4.67 4.53-4.67 1.31 0 2.68.24 2.68.24v2.95h-1.51c-1.49 0-1.95.93-1.95 1.87V12h3.32l-.53 3.47h-2.79v8.38A12 12 0 0 0 24 12Z"
          />
          <path
            fill="#fff"
            d="M16.67 15.47 17.2 12h-3.32V9.75c0-.94.46-1.87 1.95-1.87h1.51V4.93s-1.37-.24-2.68-.24c-2.74 0-4.53 1.66-4.53 4.67V12H7.08v3.47h3.04v8.38a12.1 12.1 0 0 0 3.76 0v-8.38h2.79Z"
          />
        </>
      )}
    </svg>
  )
}

/**
 * "Continue with Google / Facebook" under the sign-in and sign-up forms. Each is a plain link:
 * a full-page navigation to the API, which sends the browser to the provider and back.
 * Both buttons are always shown; a provider without OAuth credentials answers with
 * `?social_error=unavailable`, which this page explains.
 */
export function SocialSignIn({ next }: { next: string | null }) {
  const { t } = useT()
  const providers = SOCIAL_PROVIDERS
  const safeNext = getSafeNext(next)
  return (
    <div className="social-signin">
      <p className="social-signin__or">
        <span>{t('auth.social.or')}</span>
      </p>
      {providers.map((p) => (
        <Button
          key={p}
          variant="secondary"
          size="lg"
          fullWidth
          href={socialRedirectUrl(p, safeNext)}
          leftIcon={<ProviderMark provider={p} />}
        >
          {t('auth.social.continueWith', { provider: SOCIAL_PROVIDER_NAMES[p] })}
        </Button>
      ))}
      <p className="social-signin__terms">
        {t('legal.socialAgree')}{' '}
        <Link to="/terms" target="_blank">
          {t('legal.termsLink')}
        </Link>
        {' · '}
        <Link to="/privacy-policy" target="_blank">
          {t('legal.privacyLink')}
        </Link>
      </p>
    </div>
  )
}

const ERROR_CODES = [
  'unavailable',
  'cancelled',
  'failed',
  'no_email',
  'link_required',
  'unverified_email',
  'link_admin',
  'suspended',
  'already_linked',
  'verify_email',
  'rate_limited',
] as const

type SocialErrorCode = (typeof ERROR_CODES)[number]

function toCode(raw: string): SocialErrorCode {
  return (ERROR_CODES as readonly string[]).includes(raw) ? (raw as SocialErrorCode) : 'failed'
}

/**
 * Shows the `?social_error=` the API redirect left on this page, then removes only that parameter
 * from the URL (history replace, so `next` stays) so a reload or a shared link does not repeat it.
 * Unknown codes read as "failed". The message takes focus once when it arrives so it is read
 * first (pages must not autofocus a field over it). `focusRef` exposes the focus target to a
 * dialog that sets initial focus itself.
 */
export function SocialErrorAlert({ focusRef }: { focusRef?: RefObject<HTMLDivElement | null> } = {}) {
  const { t } = useT()
  const [params, setParams] = useSearchParams()
  const raw = params.get('social_error')
  const ownRef = useRef<HTMLDivElement>(null)
  const ref = focusRef ?? ownRef
  const [code, setCode] = useState<SocialErrorCode | null>(() => (raw === null ? null : toCode(raw)))
  if (raw !== null && toCode(raw) !== code) setCode(toCode(raw))

  useEffect(() => {
    if (raw === null) return
    ref.current?.focus()
    setParams(
      (prev) => {
        const nextParams = new URLSearchParams(prev)
        nextParams.delete('social_error')
        return nextParams
      },
      { replace: true },
    )
  }, [raw, setParams])

  if (!code) return null
  return (
    <div ref={ref} tabIndex={-1} className="auth-alert">
      <Alert tone={code === 'cancelled' || code === 'rate_limited' ? 'warning' : 'error'} onDismiss={() => setCode(null)}>
        {t(`auth.social.errors.${code}`)}
      </Alert>
    </div>
  )
}
