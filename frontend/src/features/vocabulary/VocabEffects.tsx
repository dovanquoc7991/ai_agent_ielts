import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useMediaQuery } from '../../components/ui/useMediaQuery'
import { confettiPieces, countUpValue } from './effectsLogic'
import './vocabulary.css'

const MOTION_OK = '(prefers-reduced-motion: no-preference)'
/** One burst lives this long (animation 1400ms + the longest delay), then the layer unmounts. */
const CONFETTI_LIFE_MS = 1800

/**
 * CSS-only confetti: at most 36 spans, fired once when mounted, transform and opacity only.
 * Not rendered at all under prefers-reduced-motion (or when matchMedia is unavailable); the caller always shows
 * its static emoji and the same text, so no information is lost.
 */
export function Confetti({ count = 32 }: { count?: number }) {
  const motion = useMediaQuery(MOTION_OK)
  const [pieces] = useState(() => confettiPieces(count))
  const [gone, setGone] = useState(false)
  useEffect(() => {
    const id = window.setTimeout(() => setGone(true), CONFETTI_LIFE_MS)
    return () => window.clearTimeout(id)
  }, [])
  if (!motion || gone) return null
  return (
    <div className="vocab-confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <span
          key={i}
          className={p.round ? 'vocab-confetti__piece vocab-confetti__piece--round' : 'vocab-confetti__piece'}
          data-hue={p.hue}
          style={{ '--dx': `${p.dx}vw`, '--dy': `${p.dy}vh`, '--rot': `${p.rot}deg`, '--delay': `${p.delay}ms` } as CSSProperties}
        />
      ))}
    </div>
  )
}

/**
 * A number that counts up once when it appears. The final text is in the DOM from the first render (tests and
 * assistive technology never wait for it); the animation only rewrites the visible text for ~900ms, and does nothing
 * under prefers-reduced-motion.
 */
export function CountUp({ value, text }: { value: number; text: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const motion = useMediaQuery(MOTION_OK)
  const textRef = useRef(text)
  useEffect(() => {
    textRef.current = text
  })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !motion || value <= 0) return
    const started = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / 900)
      el.textContent = textRef.current(countUpValue(0, value, progress))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    el.textContent = textRef.current(0)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      el.textContent = textRef.current(value)
    }
  }, [value, motion])
  return <span ref={ref}>{text(value)}</span>
}
