import type { ReactNode } from 'react'
import './motion.css'

/** Fades a page in on mount (CSS only, opacity; disabled by the reduced-motion rules). */
export function PageTransition({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={['page-enter', className].filter(Boolean).join(' ')}>{children}</div>
}
