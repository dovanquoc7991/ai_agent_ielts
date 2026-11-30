import {
  cloneElement,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { Link } from 'react-router'
import { cx } from './cx'
import { computePosition, type Placement } from './position'
import './menu.css'

const MenuContext = createContext<{ close: (restoreFocus?: boolean) => void } | null>(null)

const ITEM_SELECTOR = '[role^="menuitem"]:not([aria-disabled="true"])'
/** With `focusableDisabled`: disabled items are reachable too (selecting them still does nothing). */
const ITEM_SELECTOR_ALL = '[role^="menuitem"]'

export interface MenuProps {
  /** A Button (or any element forwarding ref and props to a focusable element). */
  trigger: ReactElement<Record<string, unknown>>
  placement?: Placement
  /** Show a single disabled "Loading..." item. */
  loading?: boolean
  className?: string
  /**
   * Let arrow keys, Home/End and typeahead reach aria-disabled items, so keyboard and screen reader
   * users can discover them (for example "Coming soon" entries). Default: disabled items are skipped.
   */
  focusableDisabled?: boolean
  children?: ReactNode
}

export function Menu({
  trigger,
  placement = 'bottom-start',
  loading,
  className,
  focusableDisabled,
  children,
}: MenuProps) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const triggerRef = useRef<HTMLElement | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const focusTarget = useRef<'first' | 'last'>('first')
  const typeahead = useRef({ buffer: '', timer: 0 })
  const uid = useId()
  const triggerId = (trigger.props.id as string | undefined) ?? `${uid}-trigger`
  const panelId = `${uid}-panel`

  const setTriggerRef = useCallback((el: HTMLElement | null) => {
    triggerRef.current = el
  }, [])

  const close = useCallback((restoreFocus = true) => {
    setOpen(false)
    setPos(null)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  const items = useCallback(
    () =>
      Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(focusableDisabled ? ITEM_SELECTOR_ALL : ITEM_SELECTOR) ?? [],
      ),
    [focusableDisabled],
  )

  // Position first. The panel is rendered with visibility:hidden until it is placed, and browsers
  // ignore focus() on hidden elements, so the focus move happens in the effect below, after the
  // placed (visible) render.
  useLayoutEffect(() => {
    if (!open || !panelRef.current || !triggerRef.current) return
    const t = triggerRef.current.getBoundingClientRect()
    const panel = panelRef.current
    panel.style.minWidth = `${Math.max(t.width, 180)}px`
    const r = panel.getBoundingClientRect()
    const p = computePosition(
      { top: t.top, left: t.left, width: t.width, height: t.height },
      { width: r.width, height: r.height },
      placement,
      { width: window.innerWidth, height: window.innerHeight },
    )
    setPos({ top: p.top, left: p.left })
  }, [open, placement])

  const positioned = pos !== null
  useEffect(() => {
    if (!open || !positioned) return
    const list = items()
    const target = focusTarget.current === 'last' ? list[list.length - 1] : list[0]
    // Nothing selectable (loading / empty): keep keyboard focus inside the menu on the panel itself.
    ;(target ?? panelRef.current)?.focus()
  }, [open, positioned, items])

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const n = e.target as Node
      if (panelRef.current?.contains(n) || triggerRef.current?.contains(n)) return
      close(false)
    }
    const onResize = () => close(false)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('resize', onResize)
    }
  }, [open, close])

  const openWith = (which: 'first' | 'last') => {
    focusTarget.current = which
    setOpen(true)
  }

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      close(true)
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const which = e.key === 'ArrowDown' ? 'first' : 'last'
    if (open) {
      const list = items()
      ;(which === 'first' ? list[0] : list[list.length - 1])?.focus()
    } else {
      openWith(which)
    }
  }

  const onPanelKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = items()
    const idx = list.indexOf(document.activeElement as HTMLElement)
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        list[(idx + 1) % list.length]?.focus()
        break
      case 'ArrowUp':
        e.preventDefault()
        list[(idx - 1 + list.length) % list.length]?.focus()
        break
      case 'Home':
        e.preventDefault()
        list[0]?.focus()
        break
      case 'End':
        e.preventDefault()
        list[list.length - 1]?.focus()
        break
      case 'Escape':
        e.preventDefault()
        e.stopPropagation()
        close(true)
        break
      case 'Tab':
        close(true) // focus returns to trigger; default Tab then moves on naturally
        break
      case ' ':
        e.preventDefault()
        ;(document.activeElement as HTMLElement | null)?.click()
        break
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const ta = typeahead.current
          window.clearTimeout(ta.timer)
          ta.buffer += e.key.toLowerCase()
          ta.timer = window.setTimeout(() => (ta.buffer = ''), 500)
          const start = ta.buffer.length > 1 ? idx : idx + 1
          const ordered = [...list.slice(start), ...list.slice(0, start)]
          ordered
            .find((el) => el.textContent?.trim().toLowerCase().startsWith(ta.buffer))
            ?.focus()
        }
    }
  }

  // oxlint-disable-next-line react/refs -- false positive: ref is only set through a callback ref
  const triggerEl = cloneElement(trigger, {
    id: triggerId,
    ref: setTriggerRef,
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? panelId : undefined,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      ;(trigger.props.onKeyDown as ((e: KeyboardEvent<HTMLElement>) => void) | undefined)?.(e)
      onTriggerKeyDown(e)
    },
    onClick: (e: MouseEvent<HTMLElement>) => {
      ;(trigger.props.onClick as ((e: MouseEvent<HTMLElement>) => void) | undefined)?.(e)
      if (open) close(false)
      else openWith('first')
    },
  })

  const hasChildren = Array.isArray(children) ? children.some(Boolean) : Boolean(children)

  return (
    <span className="menu">
      {triggerEl}
      {open && (
        <MenuContext.Provider value={{ close }}>
          <div
            ref={panelRef}
            id={panelId}
            role="menu"
            tabIndex={-1}
            aria-labelledby={triggerId}
            aria-busy={loading || undefined}
            className={cx('menu__panel', className)}
            style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: 'hidden' }}
            onKeyDown={onPanelKeyDown}
          >
            {loading ? (
              <div role="menuitem" aria-disabled="true" className="menu__item">
                <span className="btn__spinner" aria-hidden="true" /> Loading...
              </div>
            ) : hasChildren ? (
              children
            ) : (
              <div className="menu__empty">No options</div>
            )}
          </div>
        </MenuContext.Provider>
      )}
    </span>
  )
}

export interface MenuItemProps {
  onSelect?: () => void
  to?: string
  icon?: ReactNode
  destructive?: boolean
  disabled?: boolean
  shortcut?: string
  /** Use for choice groups (theme, sort). */
  checked?: boolean
  children: ReactNode
}

export function MenuItem({ onSelect, to, icon, destructive, disabled, shortcut, checked, children }: MenuItemProps) {
  const ctx = useContext(MenuContext)
  const role = checked !== undefined ? 'menuitemradio' : 'menuitem'
  const classes = cx('menu__item', destructive && 'is-destructive')
  const content = (
    <>
      {icon && (
        <span className="menu__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="menu__label">{children}</span>
      {checked && (
        <span className="menu__check" aria-hidden="true">
          &#10003;
        </span>
      )}
      {shortcut && <kbd className="menu__shortcut">{shortcut}</kbd>}
    </>
  )
  const select = () => {
    if (disabled) return
    onSelect?.()
    ctx?.close(true)
  }
  const common = {
    role,
    tabIndex: -1,
    'aria-disabled': disabled || undefined,
    'aria-checked': checked,
    className: classes,
  }
  if (to && !disabled) {
    return (
      <Link {...common} to={to} onClick={select}>
        {content}
      </Link>
    )
  }
  return (
    <div {...common} onClick={select} onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          select()
        }
      }}>
      {content}
    </div>
  )
}

export function MenuSeparator() {
  return <div role="separator" className="menu__sep" />
}
