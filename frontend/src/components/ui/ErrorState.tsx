import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, Compass, Copy, Lock, WifiOff } from 'lucide-react'
import { Button } from './Button'
import { cx } from './cx'
import './feedback.css'

export type ErrorVariant = 'inline' | 'page' | '404' | '403' | 'offline'

export interface ErrorStateProps {
  variant?: ErrorVariant
  title?: string
  message?: string
  onRetry?: () => void | Promise<void>
  /** Text of the retry button (translated by the caller). Default "Try again". */
  retryLabel?: string
  retrying?: boolean
  requestId?: string
  homeHref?: string
  /** Extra actions (e.g. router links for 404/403). */
  actions?: ReactNode
  className?: string
}

const DEFAULTS: Record<ErrorVariant, { title: string; message: string }> = {
  inline: {
    title: 'Something went wrong',
    message: "We couldn't load this content. Check your connection and try again.",
  },
  page: {
    title: 'Something went wrong',
    message: "We couldn't load this content. Check your connection and try again.",
  },
  '404': {
    title: 'Page not found',
    message: "The page you're looking for doesn't exist or has moved.",
  },
  '403': {
    title: "You don't have access to this page",
    message: 'If you think this is a mistake, contact support.',
  },
  offline: {
    title: "You're offline",
    message: 'Check your internet connection, then try again.',
  },
}

const ICONS = { inline: AlertTriangle, page: AlertTriangle, '404': Compass, '403': Lock, offline: WifiOff }

export function ErrorState({
  variant = 'inline',
  title,
  message,
  onRetry,
  retryLabel = 'Try again',
  retrying,
  requestId,
  homeHref = '/',
  actions,
  className,
}: ErrorStateProps) {
  const Icon = ICONS[variant]
  const d = DEFAULTS[variant]
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [copied, setCopied] = useState(false)
  const isPage = variant !== 'inline'
  const showRetry = onRetry && (variant === 'inline' || variant === 'page' || variant === 'offline')

  useEffect(() => {
    if (variant === 'page') headingRef.current?.focus()
  }, [variant])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(requestId ?? '')
      setCopied(true)
    } catch {
      /* clipboard unavailable */
    }
  }

  const Heading = isPage ? 'h1' : 'h2'
  return (
    <div
      className={cx('errstate', isPage && 'errstate--page', className)}
      role={variant === 'inline' ? 'alert' : undefined}
    >
      <Icon className="errstate__icon" size={48} aria-hidden="true" />
      <Heading ref={headingRef} tabIndex={variant === 'page' ? -1 : undefined} className="errstate__title">
        {title ?? d.title}
      </Heading>
      <p className="errstate__msg">{message ?? d.message}</p>
      {requestId && (
        <p className="errstate__ref">
          Reference: <code>{requestId}</code>
          <button type="button" className="errstate__copy" aria-label="Copy reference" onClick={copy}>
            <Copy size={16} aria-hidden="true" />
          </button>
          <span className="visually-hidden" role="status">
            {copied ? 'Reference copied' : ''}
          </span>
        </p>
      )}
      <div className="errstate__actions">
        {showRetry && (
          <Button onClick={() => void onRetry()} loading={retrying}>
            {retryLabel}
          </Button>
        )}
        {(variant === 'page' || variant === '404') && (
          <Button href={homeHref} variant={variant === 'page' ? 'secondary' : 'primary'}>
            Go to home page
          </Button>
        )}
        {actions}
      </div>
    </div>
  )
}
