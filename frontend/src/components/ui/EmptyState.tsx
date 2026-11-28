import { createElement, type ReactNode } from 'react'
import { Ruler } from 'lucide-react'
import { cx } from './cx'
import './feedback.css'

export interface EmptyStateProps {
  icon?: ReactNode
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
      <span className="empty__icon" aria-hidden="true">
        {icon ?? <Ruler size={28} />}
      </span>
      {createElement(`h${headingLevel}`, { className: 'empty__title' }, title)}
      {description && <p className="empty__desc">{description}</p>}
      {action && <div className="empty__action">{action}</div>}
    </div>
  )
}
