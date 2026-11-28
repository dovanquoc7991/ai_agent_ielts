import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cx } from './cx'
import './feedback.css'

export type SkeletonVariant = 'text' | 'title' | 'avatar' | 'card' | 'table-row' | 'stat' | 'rect'

export interface SkeletonProps {
  variant?: SkeletonVariant
  width?: string | number
  height?: string | number
  /** Number of text lines (variant "text"); the last is 60% wide. */
  lines?: number
  /** Shapes fade in only after this delay (CSS), so fast loads never flash. */
  delayMs?: number
  className?: string
}

export function Skeleton({ variant = 'rect', width, height, lines = 1, delayMs = 150, className }: SkeletonProps) {
  const style = { width, height, '--sk-delay': `${delayMs}ms` } as CSSProperties
  if (variant === 'text' && lines > 1) {
    return (
      <div className={cx('sk-lines', className)} aria-hidden="true" style={style}>
        {Array.from({ length: lines }, (_, i) => (
          <span key={i} className="sk sk--text" style={i === lines - 1 ? { width: '60%' } : undefined} />
        ))}
      </div>
    )
  }
  return <span className={cx('sk', `sk--${variant}`, className)} aria-hidden="true" style={style} />
}

const MIN_VISIBLE_MS = 300

export interface SkeletonRegionProps {
  loading: boolean
  skeleton: ReactNode
  children: ReactNode
  label?: string
  delayMs?: number
  className?: string
}

/** Shows `skeleton` while loading (after delayMs, for at least 300ms), then `children`. */
export function SkeletonRegion({
  loading,
  skeleton,
  children,
  label = 'Loading',
  delayMs = 150,
  className,
}: SkeletonRegionProps) {
  const [show, setShow] = useState(false)
  const shownAt = useRef(0)

  useEffect(() => {
    let t: number | undefined
    if (loading) {
      t = window.setTimeout(() => {
        shownAt.current = Date.now()
        setShow(true)
      }, delayMs)
    } else if (show) {
      const left = Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt.current))
      t = window.setTimeout(() => setShow(false), left)
    }
    return () => window.clearTimeout(t)
  }, [loading, delayMs, show])

  const showingSkeleton = loading || show
  return (
    <div className={className} aria-busy={showingSkeleton || undefined}>
      {showingSkeleton ? (
        <>
          <span className="visually-hidden" role="status">
            {label}...
          </span>
          {show && skeleton}
        </>
      ) : (
        children
      )}
    </div>
  )
}
