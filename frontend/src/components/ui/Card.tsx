import { createElement, forwardRef, type HTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router'
import { cx } from './cx'
import './card.css'

export interface CardProps extends HTMLAttributes<HTMLElement> {
  variant?: 'default' | 'interactive' | 'featured' | 'glass'
  as?: 'div' | 'article' | 'li' | 'section'
  padding?: 'none' | 'sm' | 'md' | 'lg'
  /** Whole-card link; use only when the card has a single action. */
  to?: string
  children?: ReactNode
}

export const Card = forwardRef<HTMLElement, CardProps>(function Card(
  { variant = 'default', as = 'div', padding = 'md', to, className, children, ...rest },
  ref,
) {
  const classes = cx('card', `card--${variant}`, `card--pad-${padding}`, to && 'card--link', className)
  const inner = to ? (
    <Link to={to} className="card__link">
      {children}
    </Link>
  ) : (
    children
  )
  return createElement(as, { ref, className: classes, ...rest }, inner)
})
