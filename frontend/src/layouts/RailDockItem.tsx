import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { Badge } from '../components/ui/Badge'
import { computeSidePosition } from '../components/ui/position'

const CLOSE_DELAY_MS = 150

interface RailDockItemProps {
  /** Names the trigger (and its tooltip): the card's title. */
  label: string
  /** The card's icon, or a `visual` such as a MiniRing in its place. */
  icon?: ReactNode
  visual?: ReactNode
  /** A small count on the trigger; hidden when 0 or absent. */
  count?: number
  /** The full card, shown in a popover beside the collapsed rail. */
  children: ReactNode
}

/**
 * One entry of the collapsed right rail: an icon button that shows its card in a popover to the left of the rail on
 * hover or keyboard focus. The popover is fixed (never clipped by the rail) but stays next to the trigger in the DOM,
 * so Tab moves from the trigger into the card. It closes shortly after the pointer leaves (time to reach it), when focus
 * moves to something outside the entry, on a press outside, on Escape (focus returns to the trigger if it was inside),
 * after following a link in the card and on navigation. While a dialog opened from the card is open, it stays.
 */
export function RailDockItem({ label, icon, visual, count, children }: RailDockItemProps) {
  const { pathname } = useLocation()
  // The page the popover was opened on: navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === pathname
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<number | undefined>(undefined)
  // Set when Escape moves focus back to the trigger, so that focus does not reopen the popover.
  const skipFocusOpen = useRef(false)
  const popoverId = useId()

  const cancelClose = () => window.clearTimeout(closeTimer.current)
  const show = () => {
    cancelClose()
    setOpenOn(pathname)
  }
  const hide = useCallback(() => {
    window.clearTimeout(closeTimer.current)
    setOpenOn(null)
    setPos(null)
  }, [])
  /** A dialog opened from the card (goals, courses): the popover must not unmount it. */
  const dialogOpen = () => popoverRef.current?.querySelector('dialog[open]') != null
  useEffect(() => () => window.clearTimeout(closeTimer.current), [])

  // Beside the trigger, inside the viewport.
  const place = useCallback(() => {
    if (!triggerRef.current || !popoverRef.current) return
    const t = triggerRef.current.getBoundingClientRect()
    const p = popoverRef.current.getBoundingClientRect()
    const next = computeSidePosition(
      { top: t.top, left: t.left, width: t.width, height: t.height },
      { width: p.width, height: p.height },
      { width: window.innerWidth, height: window.innerHeight },
    )
    setPos((current) => (current && current.top === next.top && current.left === next.left ? current : next))
  }, [])
  // Measured again whenever the card changes (it can grow).
  useLayoutEffect(() => {
    if (open) place()
  }, [open, place, children])

  useEffect(() => {
    if (!open) return
    const onMove = (e: Event) => {
      // Scrolling inside the card (or a dialog opened from it) does not move the popover.
      if (e.target instanceof Node && popoverRef.current?.contains(e.target)) return
      place()
    }
    const onPointer = (e: PointerEvent) => {
      if ((e.target instanceof Node && rootRef.current?.contains(e.target)) || dialogOpen()) return
      hide()
    }
    // On the document, so a popover opened by hover closes on Escape too.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || dialogOpen()) return
      if (e.target instanceof Element && e.target.closest('dialog')) return
      const focusInside = rootRef.current?.contains(document.activeElement) ?? false
      if (focusInside) {
        e.preventDefault()
        if (document.activeElement !== triggerRef.current) skipFocusOpen.current = true
        triggerRef.current?.focus()
      }
      hide()
    }
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, place, hide])

  return (
    <div
      ref={rootRef}
      className="rail-dock__item"
      onMouseEnter={show}
      onMouseLeave={() => {
        // Not while the learner works inside the card (a field, or a dialog opened from it).
        if (dialogOpen() || popoverRef.current?.contains(document.activeElement)) return
        cancelClose()
        closeTimer.current = window.setTimeout(hide, CLOSE_DELAY_MS)
      }}
      onBlur={(e) => {
        // Only a real move of focus to something outside; a click on plain content (focus to the body) is handled by
        // the press-outside listener.
        const next = e.relatedTarget as Node | null
        if (next && !rootRef.current?.contains(next) && !dialogOpen()) hide()
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="rail-dock__trigger"
        aria-label={count ? `${label} (${count})` : label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onFocus={() => {
          if (skipFocusOpen.current) skipFocusOpen.current = false
          else show()
        }}
        onClick={show}
      >
        {visual ?? (
          <span className="rail-dock__icon" aria-hidden="true">
            {icon}
          </span>
        )}
        {count ? (
          <span className="rail-dock__count" aria-hidden="true">
            <Badge tone="accent">{count > 9 ? '9+' : count}</Badge>
          </span>
        ) : null}
      </button>
      {open && (
        <div
          ref={popoverRef}
          id={popoverId}
          className="rail-dock__popover"
          style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? 'visible' : 'hidden' }}
          onClick={(e) => {
            // Following a link from the card (it may lead to a page that keeps this rail) closes the popover.
            if (e.target instanceof Element && e.target.closest('a[href]')) hide()
          }}
        >
          {children}
        </div>
      )}
    </div>
  )
}
