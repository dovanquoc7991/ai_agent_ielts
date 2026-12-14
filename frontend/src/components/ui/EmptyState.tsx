import { createElement, type ReactNode } from 'react'
import { Ruler } from 'lucide-react'
import { cx } from './cx'
import { EmptyArt, type EmptyArtName } from './EmptyArt'
import './feedback.css'

export interface EmptyStateProps {
  icon?: ReactNode
  /** Text only: no icon or picture above the title. */
  hideIcon?: boolean
  /** A picture for this kind of empty page instead of the icon badge. */
  art?: EmptyArtName
  title: string
  description?: string
  action?: ReactNode
  align?: 'start' | 'center'
  size?: 'sm' | 'md'
  headingLevel?: 2 | 3 | 4
  className?: string
}

export function EmptyState({
  icon,
  hideIcon,
  art,
  title,
  description,
  action,
  align = 'center',
  size = 'md',
  headingLevel = 2,
  className,
}: EmptyStateProps) {
  return (
    <div className={cx('empty', `empty--${align}`, `empty--${size}`, className)}>
      {art && (
        <span className="empty__art" aria-hidden="true">
          <EmptyArt name={art} />
        </span>
      )}
      {!art && !hideIcon && (
        <span className="empty__icon" aria-hidden="true">
          {icon ?? <Ruler size={28} />}
        </span>
      )}
      {createElement(`h${headingLevel}`, { className: 'empty__title' }, title)}
      {description && <p className="empty__desc">{description}</p>}
      {action && <div className="empty__action">{action}</div>}
    </div>
  )
}
