import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { ChevronDown, MoreHorizontal } from 'lucide-react'
import { Link, matchPath, NavLink, useLocation } from 'react-router'
import { useT } from '../i18n/i18nContext'
import type { DashboardNavGroup, DashboardNavItem } from './dashboardContext'
import '../components/ui/menu.css'

interface SidebarNavProps {
  groups: DashboardNavGroup[]
  /** Slim sidebar: icon-only rows (labels stay as visually hidden text and tooltips); tabs with sub-tabs open a popover. */
  collapsed?: boolean
  /** Called when a link is followed (the drawer closes on route change; this also covers the current page). */
  onNavigate?: () => void
}

/** Delay before a hover-opened "More" popover closes once the pointer leaves it. */
const HOVER_CLOSE_MS = 200

/**
 * Sidebar navigation: one flat row per top-level tab. Tabs that do not fit the available height move
 * into a "More" item at the end (measured with ResizeObserver; without it, all tabs are shown).
 */
export function SidebarNav({ groups, collapsed = false, onNavigate }: SidebarNavProps) {
  const { t } = useT()
  const { pathname } = useLocation()
  const uid = useId()
  const soonId = `${uid}-soon`
  const supported = typeof ResizeObserver !== 'undefined'
  // While `measuring`, every tab and the More row are rendered so their positions can be read.
  const [layout, setLayout] = useState({ measuring: supported, count: Number.POSITIVE_INFINITY })
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const boxRef = useRef<HTMLDivElement>(null)
  const lastHeight = useRef(-1)

  const entries = groups.flatMap((group) => group.items)
  const visibleCount = layout.measuring ? entries.length : Math.min(layout.count, entries.length)
  const hidden = entries.slice(visibleCount)
  const showMore = layout.measuring || hidden.length > 0

  useEffect(() => {
    const box = boxRef.current
    if (!supported || !box) return
    const ro = new ResizeObserver(() => {
      if (box.clientHeight === lastHeight.current) return
      setLayout((l) => ({ ...l, measuring: true }))
    })
    ro.observe(box)
    return () => ro.disconnect()
  }, [supported])

  useLayoutEffect(() => {
    const box = boxRef.current
    if (!layout.measuring || !box) return
    const limit = box.clientHeight
    lastHeight.current = limit
    const rows = Array.from(box.querySelectorAll<HTMLElement>('[data-nav-index]'))
    const moreHeight = box.querySelector<HTMLElement>('[data-nav-more]')?.offsetHeight ?? 0
    // `box` is the offset parent of every row (position: relative).
    const bottom = (el: HTMLElement) => el.offsetTop + el.offsetHeight
    let count = rows.length
    if (rows.length > 0 && bottom(rows[rows.length - 1]) > limit) {
      count = 0
      while (count < rows.length && bottom(rows[count]) + moreHeight <= limit) count++
    }
    setLayout({ measuring: false, count })
  }, [layout.measuring])

  // Collapsing swaps open sub-tab lists for popovers, which changes the row heights: measure again.
  const [measuredCollapsed, setMeasuredCollapsed] = useState(collapsed)
  if (measuredCollapsed !== collapsed) {
    setMeasuredCollapsed(collapsed)
    if (supported) setLayout((l) => ({ ...l, measuring: true }))
  }

  const toggle = (key: string) => {
    setExpanded((e) => ({ ...e, [key]: !e[key] }))
    // Opening a disclosure changes how many tabs fit.
    if (supported) setLayout((l) => ({ ...l, measuring: true }))
  }

  const leaf = (item: DashboardNavItem, sub = false) => {
    const cls = `snav__item${sub ? ' snav__item--sub' : ''}`
    const content = (
      <>
        {item.icon && <item.icon size={20} aria-hidden="true" />}
        <span className="snav__label">{item.label}</span>
      </>
    )
    if (item.to) {
      return (
        <NavLink to={item.to} end={item.end} className={cls} title={collapsed ? item.label : undefined} onClick={onNavigate}>
          {content}
        </NavLink>
      )
    }
    // A page that does not exist yet: focusable and announced, but it does nothing.
    return (
      <button
        type="button"
        className={`${cls} snav__item--soon`}
        aria-disabled="true"
        aria-describedby={soonId}
        title={collapsed ? item.label : t('nav.comingSoon')}
      >
        {content}
        <span className="snav__soon" aria-hidden="true">
          {t('nav.comingSoon')}
        </span>
      </button>
    )
  }

  const row = (item: DashboardNavItem, index: number) => {
    if (!item.children) return leaf(item)
    if (collapsed) {
      // Slim sidebar: no room for the sub-tab list, so the tab opens its sub-tabs in a popover beside it.
      const active = item.children.some((c) => c.to && matchPath({ path: c.to, end: c.end ?? false }, pathname))
      return (
        <MoreMenu
          items={[item]}
          label={item.label}
          icon={item.icon}
          active={active}
          showTitle
          soonLabel={t('nav.comingSoon')}
          onNavigate={onNavigate}
        />
      )
    }
    const key = item.id
    const open = Boolean(expanded[key])
    const subId = `${uid}-sub-${index}`
    return (
      <>
        <button
          type="button"
          className="snav__item snav__item--disclosure"
          aria-expanded={open}
          aria-controls={subId}
          onClick={() => toggle(key)}
        >
          {item.icon && <item.icon size={20} aria-hidden="true" />}
          <span className="snav__label">{item.label}</span>
          <ChevronDown size={16} aria-hidden="true" className="snav__chev" />
        </button>
        <ul id={subId} className="snav__sub" hidden={!open}>
          {item.children.map((child) => (
            <li key={child.id}>{leaf(child, true)}</li>
          ))}
        </ul>
      </>
    )
  }

  return (
    <nav aria-label={t('nav.shellNav')} className="snav">
      <span id={soonId} hidden>
        {t('nav.comingSoon')}
      </span>
      <div ref={boxRef} className="snav__box">
        <ul className="snav__list">
          {entries.slice(0, visibleCount).map((item, index) => (
            <li key={item.id} data-nav-index={index}>
              {row(item, index)}
            </li>
          ))}
        </ul>
        {showMore && (
          <div data-nav-more="" className="snav__more">
            <MoreMenu
              items={hidden}
              label={t('nav.more')}
              showTitle={collapsed}
              soonLabel={t('nav.comingSoon')}
              onNavigate={onNavigate}
            />
          </div>
        )}
      </div>
    </nav>
  )
}

interface MoreMenuProps {
  items: DashboardNavItem[]
  label: string
  /** Button icon (default: the "More" dots). */
  icon?: ComponentType<{ size?: number; 'aria-hidden'?: boolean | 'true' }>
  /** One of the entries is the current page (slim sidebar). */
  active?: boolean
  /** Show the label as a tooltip (slim sidebar, where it is visually hidden). */
  showTitle?: boolean
  soonLabel: string
  onNavigate?: () => void
}

type OpenedBy = 'hover' | 'click'

/**
 * "More" popover: opens on mouse hover, and on click / Enter / Space / ArrowDown.
 * Arrow keys, Home and End move between entries (coming-soon entries included, so they can be
 * discovered); Esc closes and returns focus to the button. Reuses the menu.css look.
 */
function MoreMenu({ items, label, icon: Icon = MoreHorizontal, active = false, showTitle = false, soonLabel, onNavigate }: MoreMenuProps) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const openedBy = useRef<OpenedBy>('click')
  const focusFirst = useRef(false)
  const closeTimer = useRef(0)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const uid = useId()
  const buttonId = `${uid}-button`
  const panelId = `${uid}-panel`

  const entries = () => Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])

  const show = (by: OpenedBy, moveFocus: boolean) => {
    window.clearTimeout(closeTimer.current)
    if (!open) openedBy.current = by
    else if (by === 'click') openedBy.current = 'click'
    focusFirst.current = moveFocus
    if (open && moveFocus) entries()[0]?.focus()
    setOpen(true)
  }

  const close = (restoreFocus: boolean) => {
    window.clearTimeout(closeTimer.current)
    setOpen(false)
    setPos(null)
    if (restoreFocus) buttonRef.current?.focus()
  }

  // Place the panel to the right of the button, kept inside the viewport (position: fixed).
  useLayoutEffect(() => {
    if (!open || !buttonRef.current || !panelRef.current) return
    const b = buttonRef.current.getBoundingClientRect()
    const p = panelRef.current.getBoundingClientRect()
    const pad = 8
    const left = Math.max(pad, Math.min(b.right + pad, window.innerWidth - p.width - pad))
    const top = Math.max(pad, Math.min(b.top, window.innerHeight - p.height - pad))
    setPos({ top, left })
  }, [open])

  const positioned = pos !== null
  useEffect(() => {
    if (!open || !positioned || !focusFirst.current) return
    focusFirst.current = false
    entries()[0]?.focus()
  }, [open, positioned])

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) close(false)
    }
    const onResize = () => close(false)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  useEffect(() => () => window.clearTimeout(closeTimer.current), [])

  const onPointerEnter = (e: ReactPointerEvent) => {
    if (e.pointerType !== 'mouse') return
    window.clearTimeout(closeTimer.current)
    if (!open) show('hover', false)
  }

  const onPointerLeave = (e: ReactPointerEvent) => {
    if (e.pointerType !== 'mouse' || !open || openedBy.current === 'click') return
    closeTimer.current = window.setTimeout(() => {
      // Keep keyboard focus somewhere sensible when it was inside the panel.
      close(Boolean(panelRef.current?.contains(document.activeElement)))
    }, HOVER_CLOSE_MS)
  }

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (open && !wrapRef.current?.contains(e.relatedTarget as Node | null)) close(false)
  }

  const onButtonClick = () => {
    if (open && openedBy.current === 'click') close(false)
    else show('click', true)
  }

  const onButtonKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      show('click', true)
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      close(true)
    }
  }

  const onPanelKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = entries()
    const idx = list.indexOf(document.activeElement as HTMLElement)
    const go = (i: number) => {
      e.preventDefault()
      list[(i + list.length) % list.length]?.focus()
    }
    switch (e.key) {
      case 'ArrowDown':
        go(idx + 1)
        break
      case 'ArrowUp':
        go(idx - 1)
        break
      case 'Home':
        go(0)
        break
      case 'End':
        go(list.length - 1)
        break
      case 'Escape':
        e.preventDefault()
        e.stopPropagation()
        close(true)
        break
      case 'Tab':
        close(true)
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        ;(document.activeElement as HTMLElement | null)?.click()
        break
    }
  }

  const entry = (item: DashboardNavItem, sub = false) => {
    const content = (
      <>
        {item.icon && (
          <span className="menu__icon" aria-hidden="true">
            <item.icon size={18} />
          </span>
        )}
        <span className="menu__label">{item.label}</span>
      </>
    )
    const cls = `menu__item${sub ? ' snav__menu-sub' : ''}`
    if (item.to) {
      return (
        <Link
          key={item.id}
          role="menuitem"
          tabIndex={-1}
          className={cls}
          to={item.to}
          onClick={() => {
            close(false)
            onNavigate?.()
          }}
        >
          {content}
        </Link>
      )
    }
    return (
      <div key={item.id} role="menuitem" tabIndex={-1} aria-disabled="true" className={cls}>
        {content}
        <span className="snav__soon snav__soon--menu">{soonLabel}</span>
      </div>
    )
  }

  return (
    <div
      ref={wrapRef}
      className="snav__more-wrap"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onBlur={onBlur}
    >
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        className={`snav__item${active ? ' is-active' : ''}`}
        title={showTitle ? label : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={onButtonClick}
        onKeyDown={onButtonKeyDown}
      >
        <Icon size={20} aria-hidden="true" />
        <span className="snav__label">{label}</span>
      </button>
      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="menu"
          tabIndex={-1}
          aria-labelledby={buttonId}
          className="menu__panel snav__menu"
          style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: 'hidden' }}
          onKeyDown={onPanelKeyDown}
        >
          {items.map((item) =>
            item.children ? (
              <div key={item.id} role="group" aria-label={item.label}>
                <div role="presentation" className="snav__menu-heading">
                  {item.label}
                </div>
                {item.children.map((child) => entry(child, true))}
              </div>
            ) : (
              entry(item)
            ),
          )}
        </div>
      )}
    </div>
  )
}
