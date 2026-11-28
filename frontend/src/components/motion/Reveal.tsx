import { useEffect, useRef, type CSSProperties, type ElementType, type ReactNode } from 'react'
import { useReducedMotion } from '../../theme/useReducedMotion'
import './motion.css'

type Entry = { el: Element; reveal: () => void }

let observer: IntersectionObserver | null = null
const entries = new Map<Element, Entry>()

function getObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === 'undefined') return null
  observer ??= new IntersectionObserver(
    (list) => {
      for (const item of list) {
        if (!item.isIntersecting) continue
        const entry = entries.get(item.target)
        if (!entry) continue
        entry.reveal()
        observer?.unobserve(item.target)
        entries.delete(item.target)
      }
    },
    { rootMargin: '0px 0px -10% 0px', threshold: 0.12 },
  )
  return observer
}

export interface RevealProps {
  as?: ElementType
  /** Sibling index; the stagger is index * 60ms, capped at index 5. */
  index?: number
  className?: string
  children?: ReactNode
  id?: string
}

/**
 * Scroll reveal, once. Content is visible by default: `.reveal` only hides after JS adds
 * `html.js-reveal`, which never happens under reduced motion or without IntersectionObserver.
 */
export function Reveal({ as = 'div', index = 0, className, children, ...rest }: RevealProps) {
  const reduced = useReducedMotion()
  const ref = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const el = ref.current
    const io = getObserver()
    if (reduced || !el || !io) return
    document.documentElement.classList.add('js-reveal')
    const reveal = () => el.classList.add('is-in')
    entries.set(el, { el, reveal })
    io.observe(el)
    // Safety: never leave an in-viewport element hidden.
    const safety = window.setTimeout(() => {
      const r = el.getBoundingClientRect()
      if (r.top < window.innerHeight && r.bottom > 0) reveal()
    }, 3000)
    return () => {
      window.clearTimeout(safety)
      io.unobserve(el)
      entries.delete(el)
    }
  }, [reduced])

  const style = { '--reveal-delay': `${Math.min(index, 5) * 60}ms` } as CSSProperties
  const Tag = as as ElementType
  const classes = [reduced ? '' : 'reveal', className].filter(Boolean).join(' ') || undefined
  return (
    <Tag ref={ref} className={classes} style={style} {...rest}>
      {children}
    </Tag>
  )
}
