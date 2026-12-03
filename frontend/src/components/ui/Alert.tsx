import type { ReactNode } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { useT } from '../../i18n/i18nContext'
import { cx } from './cx'
import './feedback.css'

export type AlertTone = 'info' | 'success' | 'warning' | 'error'

const ICONS = { info: Info, success: CheckCircle2, warning: AlertTriangle, error: AlertCircle }

export interface AlertProps {
  tone?: AlertTone
  title?: string
  onDismiss?: () => void
  action?: ReactNode
  className?: string
  /** Override the live-region role. Use "none" for static notices. */
  role?: 'alert' | 'status' | 'none'
  children?: ReactNode
}

export function Alert({ tone = 'info', title, onDismiss, action, className, role: roleProp, children }: AlertProps) {
  const { t } = useT()
  const Icon = ICONS[tone]
  const auto = tone === 'error' || tone === 'warning' ? 'alert' : 'status'
  const role = roleProp === 'none' ? undefined : (roleProp ?? auto)
  return (
    <div role={role} className={cx('alert', `alert--${tone}`, className)}>
      <Icon className="alert__icon" size={20} aria-hidden="true" />
      <div className="alert__body">
        {title && <p className="alert__title">{title}</p>}
        {children && <div className="alert__text">{children}</div>}
        {action && <div className="alert__action">{action}</div>}
      </div>
      {onDismiss && (
        <button type="button" className="alert__close" aria-label={t('common.dismiss')} onClick={onDismiss}>
          <X size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
