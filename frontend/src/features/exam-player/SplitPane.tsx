import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useMediaQuery } from '../../components/ui/useMediaQuery'
import { clampRatio, defaultRatio, DIVIDER_PX, MIN_PANE_PX, ratioAfterKey, ratioBounds, SPLIT_MIN_WIDTH } from './logic/split'

/**
 * The state of a two-pane split (Reading: passage | questions, Writing: prompt | editor): the width of the box, the
 * share of the first pane (dragged or keyboard-set), and the grid columns. `wide` says both panes fit side by side.
 */
export function useSplitPane() {
  const wide = useMediaQuery(`(min-width: ${SPLIT_MIN_WIDTH}px)`)
  const desktop = useMediaQuery('(min-width: 1024px)')
  const boxRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    setWidth(box.clientWidth || window.innerWidth)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width || window.innerWidth))
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  const [chosen, setChosen] = useState<number | null>(null)
  const ratio = clampRatio(chosen ?? defaultRatio(desktop), width)
  const bounds = ratioBounds(width)
  const dragTo = (e: PointerEvent<HTMLDivElement>) => {
    const rect = boxRef.current?.getBoundingClientRect()
    if (rect && rect.width > 0) setChosen(clampRatio(((e.clientX - rect.left) / rect.width) * 100, rect.width))
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = ratioAfterKey(e.key, ratio, width)
    if (next === null) return
    e.preventDefault()
    setChosen(next)
  }
  const columns = `minmax(${MIN_PANE_PX}px, ${ratio}fr) ${DIVIDER_PX}px minmax(${MIN_PANE_PX}px, ${100 - ratio}fr)`
  return { wide, boxRef, ratio, bounds, columns, dragTo, onKey }
}

interface DividerProps {
  split: ReturnType<typeof useSplitPane>
  label: string
  valueText: string
  /** Ids of the two panes the divider resizes. */
  controls: string
}

/** The draggable, keyboard-operable divider with the square arrows handle. */
export function SplitDivider({ split, label, valueText, controls }: DividerProps) {
  const dragging = useRef(false)
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-controls={controls}
      aria-valuenow={split.ratio}
      aria-valuemin={split.bounds.min}
      aria-valuemax={split.bounds.max}
      aria-valuetext={valueText}
      tabIndex={0}
      className="xp-divider"
      onKeyDown={split.onKey}
      onPointerDown={(e) => {
        e.preventDefault()
        dragging.current = true
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }}
      onPointerMove={(e) => dragging.current && split.dragTo(e)}
      onPointerUp={(e) => {
        dragging.current = false
        e.currentTarget.releasePointerCapture?.(e.pointerId)
      }}
      onPointerCancel={() => {
        dragging.current = false
      }}
    >
      <span className="xp-divider__handle" aria-hidden="true">
        <svg width="22" height="12" viewBox="0 0 22 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 6h18M6 2 2 6l4 4M16 2l4 4-4 4" />
        </svg>
      </span>
    </div>
  )
}
