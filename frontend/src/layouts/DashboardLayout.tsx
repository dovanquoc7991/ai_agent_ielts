import { useEffect, useRef, useState } from 'react'
import { Menu as MenuIcon, PanelLeft, X } from 'lucide-react'
import { Outlet, useLocation } from 'react-router'
import { useMediaQuery } from '../components/ui/useMediaQuery'
import { VerifyEmailBanner } from '../features/auth/VerifyEmailBanner'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { useDesktopNotifications } from '../features/notifications/useDesktopNotifications'
import { QuotaBanner } from '../features/plan/QuotaBanner'
import { useT } from '../i18n/i18nContext'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'
import type { Translate } from '../i18n/types'
import { ThemeToggle } from '../theme'
import { Brand } from './Brand'
import { MiniFooter } from './MiniFooter'
import { adminNav, customerNav, type NavItemDef } from './navItems'
import { RightRail } from './RightRail'
import { SidebarNav } from './SidebarNav'
import { SidebarUserPanel } from './SidebarUserPanel'
import {
  DashboardContext,
  type DashboardNavItem,
  type DashboardVariant,
} from './dashboardContext'
import './dashboard.css'

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** localStorage keys of the desktop collapse toggles (device preferences, not tied to the account). */
const SIDEBAR_COLLAPSED_KEY = 'dash.sidebarCollapsed'
const RAIL_COLLAPSED_KEY = 'dash.railCollapsed'

/** A boolean kept in localStorage ('1' / absent); defaults to false. Blocked storage just keeps it in memory. */
function useStoredFlag(key: string): [boolean, () => void] {
  const [value, setValue] = useState(() => {
    try {
      return window.localStorage.getItem(key) === '1'
    } catch {
      return false // storage unavailable (privacy mode): fall back to the default
    }
  })
  const toggle = () => {
    const next = !value
    setValue(next)
    try {
      if (next) window.localStorage.setItem(key, '1')
      else window.localStorage.removeItem(key)
    } catch {
      // storage unavailable: the state still applies for this page view
    }
  }
  return [value, toggle]
}

export interface DashboardLayoutProps {
  variant?: DashboardVariant
  /** Route prefix used to build nav links. Defaults to /dashboard or /admin. */
  basePath?: string
}

function translateItem(t: Translate, { labelKey, children, ...item }: NavItemDef): DashboardNavItem {
  return { ...item, id: labelKey, label: t(labelKey), children: children?.map((c) => translateItem(t, c)) }
}

/**
 * Signed-in shell (customer and admin): sidebar | main | right rail.
 * - >= 1280px: three columns; the rail holds language, theme, page-specific widgets and the mini
 *   footer.
 * - 1024-1279px: no rail; a compact bar at the top of the main column holds language and theme,
 *   and the mini footer sits at the bottom of the main column.
 * - < 1024px: the sidebar is an off-canvas drawer opened from the compact bar.
 * On desktop the sidebar (>= 1024px) and the rail (>= 1280px) can each be collapsed to a slim icon bar; the choice is
 * remembered in localStorage.
 */
export function DashboardLayout({ variant = 'customer', basePath }: DashboardLayoutProps) {
  const base = basePath ?? (variant === 'admin' ? '/admin' : '/dashboard')
  const { t } = useT()
  const { pathname } = useLocation()
  const wide = useMediaQuery('(min-width: 1280px)')
  const drawerMode = !useMediaQuery('(min-width: 1024px)')
  // OS desktop notifications for new feed items (the bell list is the only in-page surface).
  useDesktopNotifications()
  const [sidebarCollapsedPref, toggleSidebar] = useStoredFlag(SIDEBAR_COLLAPSED_KEY)
  const [railCollapsedPref, toggleRail] = useStoredFlag(RAIL_COLLAPSED_KEY)
  // The drawer (< 1024px) always shows the full sidebar.
  const sidebarCollapsed = sidebarCollapsedPref && !drawerMode
  const railCollapsed = railCollapsedPref && wide

  const navGroups = (variant === 'admin' ? adminNav(base) : customerNav(base)).map((g) => ({
    id: g.labelKey,
    label: t(g.labelKey),
    items: g.items.map((item) => translateItem(t, item)),
  }))
  const navItems = navGroups
    .flatMap((g) => g.items.flatMap((item) => [item, ...(item.children ?? [])]))
    .filter((item) => item.to)

  // Stores the pathname the drawer was opened on: navigating (or leaving drawer mode) closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = drawerMode && openOn === pathname
  // Closed implicitly (navigation, or leaving drawer mode): forget the stale pathname so the drawer
  // cannot reopen by itself after a resize back or Back/Forward.
  if (!open && openOn !== null) setOpenOn(null)
  const sidebarRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  // Set by Esc / backdrop / close button: focus returns to the menu button once the drawer closes.
  // On a route change the focus goes to <main> instead (useRouteFocus).
  const restoreFocus = useRef(false)

  const closeDrawer = () => {
    restoreFocus.current = true
    setOpenOn(null)
  }

  useEffect(() => {
    if (!open) return
    restoreFocus.current = false
    const menuButton = menuButtonRef.current
    // Everything outside the drawer (main column and the root skip link) is inert while it is open.
    const inerted = [bodyRef.current, document.querySelector<HTMLElement>('.skip-link')].filter(
      (el): el is HTMLElement => el !== null,
    )
    sidebarRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
    inerted.forEach((el) => el.setAttribute('inert', ''))
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      restoreFocus.current = true
      setOpenOn(null)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      inerted.forEach((el) => el.removeAttribute('inert'))
      document.body.style.overflow = prevOverflow
      if (restoreFocus.current) menuButton?.focus()
      restoreFocus.current = false
    }
  }, [open])

  return (
    <DashboardContext.Provider value={{ variant, navGroups, navItems }}>
      <div
        className={`dash dash--${variant}${sidebarCollapsed ? ' is-sidebar-collapsed' : ''}${railCollapsed ? ' is-rail-collapsed' : ''}`}
      >
        {open && <div className="dash__backdrop" aria-hidden="true" onClick={closeDrawer} />}
        <div
          ref={sidebarRef}
          id="dash-sidebar"
          className={`dash__sidebar${open ? ' is-open' : ''}`}
          role={open ? 'dialog' : undefined}
          aria-modal={open ? true : undefined}
          aria-label={open ? t('nav.shellNav') : undefined}
        >
          <div className="dash__sidebar-top">
            <Brand compact={sidebarCollapsed} />
            {drawerMode ? (
              <button type="button" className="dash__icon-btn" aria-label={t('nav.closeSidebar')} onClick={closeDrawer}>
                <X size={20} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className="dash__toggle"
                aria-label={t(sidebarCollapsed ? 'nav.expandSidebar' : 'nav.collapseSidebar')}
                title={t(sidebarCollapsed ? 'nav.expandSidebar' : 'nav.collapseSidebar')}
                aria-expanded={!sidebarCollapsed}
                aria-controls="dash-sidebar"
                onClick={toggleSidebar}
              >
                <PanelLeft size={18} aria-hidden="true" />
              </button>
            )}
          </div>
          <SidebarNav groups={navGroups} collapsed={sidebarCollapsed} onNavigate={drawerMode ? closeDrawer : undefined} />
          <SidebarUserPanel variant={variant} collapsed={sidebarCollapsed} />
        </div>
        <div ref={bodyRef} className="dash__body">
          {!wide && (
            <div className="dash__bar">
              {drawerMode && (
                <>
                  <button
                    ref={menuButtonRef}
                    type="button"
                    className="dash__icon-btn"
                    aria-label={t('nav.openSidebar')}
                    aria-expanded={open}
                    aria-controls="dash-sidebar"
                    onClick={() => setOpenOn(pathname)}
                  >
                    <MenuIcon size={20} aria-hidden="true" />
                  </button>
                  <Brand />
                </>
              )}
              <div className="dash__bar-right">
                <LanguageSwitcher />
                <ThemeToggle />
                <NotificationBell />
              </div>
            </div>
          )}
          <main id="main" tabIndex={-1} className="dash__main">
            <VerifyEmailBanner />
            {variant === 'customer' && <QuotaBanner />}
            <Outlet />
          </main>
          {!wide && <MiniFooter />}
        </div>
        {wide && <RightRail collapsed={railCollapsed} onToggle={toggleRail} />}
      </div>
    </DashboardContext.Provider>
  )
}
