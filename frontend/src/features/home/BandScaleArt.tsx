import { useEffect, useRef, useState } from 'react'
import { useInView } from '../../components/motion/useInView'
import './home.css'

const SKILLS = [
  { label: 'Listening', width: 78, primary: false },
  { label: 'Reading', width: 64, primary: true },
  { label: 'Writing', width: 52, primary: false },
  { label: 'Speaking', width: 70, primary: false },
]

const RULER_X0 = 40
const RULER_W = 352

/**
 * Decorative "score report" illustration (inline SVG + CSS, no raster, no numbers that carry meaning).
 * The only visible text is the honesty label. Animations pause off-screen and when the tab is hidden.
 */
export function BandScaleArt({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref)
  const [tabVisible, setTabVisible] = useState(() => typeof document === 'undefined' || !document.hidden)

  useEffect(() => {
    const onVis = () => setTabVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const play = inView && tabVisible
  return (
    <div ref={ref} className={`art ${className ?? ''}`.trim()} data-play={play ? 'true' : 'false'} aria-hidden="true">
      <span className="art__chip art__chip--a">
        <span className="art__chip-dot" />
        Reading
      </span>
      <span className="art__chip art__chip--b">
        <span className="art__chip-tick" />
        <span className="art__chip-tick art__chip-tick--long" />
        <span className="art__chip-tick" />
      </span>
      <svg viewBox="0 0 480 420" focusable="false" className="art__svg">
        <rect className="art__layer art__layer--back" x="52" y="48" width="408" height="348" rx="24" />
        <rect className="art__layer art__layer--mid" x="34" y="36" width="408" height="348" rx="24" />
        <g className="art__front">
          <rect className="art__card" x="16" y="24" width="408" height="348" rx="24" />
          {/* header: ruler glyph and the honesty label */}
          <g className="art__glyph" transform="translate(40 46)">
            <rect x="0" y="0" width="28" height="14" rx="3" />
            <path d="M5 0v6M10 0v4M15 0v6M20 0v4M25 0v6" />
          </g>
          <rect className="art__pill" x="236" y="42" width="156" height="26" rx="13" />
          <text className="art__text art__text--pill" x="314" y="59" textAnchor="middle">
            Illustrative preview
          </text>
          {SKILLS.map((s, i) => {
            const y = 96 + i * 52
            return (
              <g key={s.label}>
                <text className="art__text" x={RULER_X0} y={y}>
                  {s.label}
                </text>
                <rect className="art__track" x={RULER_X0} y={y + 8} width={RULER_W} height="12" rx="6" />
                <rect
                  className={`art__fill ${s.primary ? 'art__fill--primary' : ''}`}
                  x={RULER_X0}
                  y={y + 8}
                  width={(RULER_W * s.width) / 100}
                  height="12"
                  rx="6"
                  style={{ animationDelay: `${i * 100}ms` }}
                />
              </g>
            )
          })}
          {/* band ruler: ticks every 0.5, long ticks and numerals at whole numbers */}
          <line className="art__axis" x1={RULER_X0} x2={RULER_X0 + RULER_W} y1="318" y2="318" />
          {Array.from({ length: 19 }, (_, i) => {
            const x = RULER_X0 + (RULER_W * i) / 18
            const whole = i % 2 === 0
            return (
              <g key={i}>
                <line className="art__tick" x1={x} x2={x} y1="318" y2={whole ? 332 : 326} strokeWidth={whole ? 2 : 1} />
                {whole && (
                  <text className="art__text art__text--num" x={x} y="348" textAnchor="middle">
                    {i / 2}
                  </text>
                )}
              </g>
            )
          })}
          <path className="art__marker" d="M236 304l7 7-7 7-7-7z" />
        </g>
      </svg>
    </div>
  )
}
