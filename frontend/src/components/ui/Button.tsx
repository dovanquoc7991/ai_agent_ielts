import {
  forwardRef,
  type ButtonHTMLAttributes,
  type FocusEventHandler,
  type MouseEvent,
  type MouseEventHandler,
  type ReactNode,
  type Ref,
} from 'react'
import { Link } from 'react-router'
import { useT } from '../../i18n/i18nContext'
import { cx } from './cx'
import './button.css'

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'link'
export type ButtonSize = 'sm' | 'md' | 'lg'

interface BaseProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  leftIcon?: ReactNode
  rightIcon?: ReactNode
  fullWidth?: boolean
  /** Router link target; renders an anchor. */
  to?: string
  /** Router links only: keep the scroll position (e.g. links that open a dialog over the page). */
  preventScrollReset?: boolean
  /** External link; renders an anchor with rel="noopener noreferrer". */
  href?: string
  children?: ReactNode
}

type IconOnlyProps =
  | { iconOnly: true; 'aria-label': string }
  | { iconOnly?: false; 'aria-label'?: string }

export type ButtonProps = BaseProps & IconOnlyProps

export const Button = forwardRef<HTMLElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    leftIcon,
    rightIcon,
    fullWidth,
    iconOnly,
    to,
    preventScrollReset,
    href,
    className,
    children,
    type = 'button',
    onClick,
    disabled,
    ...rest
  },
  ref,
) {
  const { t } = useT()
  const classes = cx(
    'btn',
    `btn--${variant}`,
    `btn--${size}`,
    fullWidth && 'btn--full',
    iconOnly && 'btn--icon',
    loading && 'is-loading',
    className,
  )

  const content = (
    <>
      {loading ? (
        <>
          <span className="btn__spinner" aria-hidden="true" />
          <span className="btn__dots" aria-hidden="true">
            ...
          </span>
        </>
      ) : (
        leftIcon && <span className="btn__icon" aria-hidden="true">{leftIcon}</span>
      )}
      {children != null && <span className="btn__label">{children}</span>}
      {rightIcon && <span className="btn__icon" aria-hidden="true">{rightIcon}</span>}
      {loading && <span className="visually-hidden">{t('common.loading')}</span>}
    </>
  )

  const guard = (e: MouseEvent<HTMLButtonElement>) => {
    if (loading) {
      e.preventDefault()
      return
    }
    onClick?.(e)
  }

  if (to !== undefined || href !== undefined) {
    const anchorClick = (e: MouseEvent<HTMLAnchorElement>) => {
      if (loading || disabled) {
        e.preventDefault()
        return
      }
      onClick?.(e as unknown as MouseEvent<HTMLButtonElement>)
    }
    const common = {
      className: classes,
      'aria-label': rest['aria-label'],
      'aria-busy': loading || undefined,
      'aria-disabled': loading || disabled || undefined,
      onClick: anchorClick,
      // Hover/focus handlers (e.g. prefetching what the link opens).
      onMouseEnter: rest.onMouseEnter as unknown as MouseEventHandler<HTMLAnchorElement> | undefined,
      onFocus: rest.onFocus as unknown as FocusEventHandler<HTMLAnchorElement> | undefined,
    }
    if (to !== undefined) {
      return (
        <Link ref={ref as Ref<HTMLAnchorElement>} to={to} preventScrollReset={preventScrollReset} {...common}>
          {content}
        </Link>
      )
    }
    return (
      <a
        ref={ref as Ref<HTMLAnchorElement>}
        href={href}
        rel="noopener noreferrer"
        {...common}
      >
        {content}
      </a>
    )
  }

  return (
    <button
      ref={ref as Ref<HTMLButtonElement>}
      type={type}
      className={classes}
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={guard}
      {...rest}
    >
      {content}
    </button>
  )
})
