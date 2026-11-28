import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../theme/useReducedMotion'
import './motion.css'

export interface CounterProps {
  /** Must come from a real API field. Callers omit the counter when the value is null or 0. */
  value: number
  format?: Intl.NumberFormatOptions
  duration?: number
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

/**
 * The real, final value is always in the DOM (visually hidden); the visible span is a
 * decorative tween started once when 60% visible.
 */
export function Counter({ value, format, duration = 900 }: CounterProps) {
  const reduced = useReducedMotion()
  const ref = useRef<HTMLSpanElement>(null)
  const fmt = new Intl.NumberFormat(undefined, format)
  const final = fmt.format(value)
  const [shown, setShown] = useState<number>(value)

  useEffect(() => {
    const el = ref.current
    if (reduced || !el || typeof IntersectionObserver === 'undefined') return
    let raf = 0
    let started = false
    const start = () => {
      if (started) return
      started = true
      if (document.hidden) return
      const t0 = performance.now()
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / duration)
        setShown(Math.round(value * easeOut(p)))
        if (p < 1) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          start()
          io.disconnect()
        }
      },
      { threshold: 0.6 },
    )
    io.observe(el)
    return () => {
      io.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [reduced, value, duration])

  return (
    <span className="counter" ref={ref}>
      <span className="visually-hidden">{final}</span>
      <span aria-hidden="true" style={{ minWidth: `${final.length}ch` }}>
        {reduced ? final : fmt.format(shown)}
      </span>
    </span>
  )
}
