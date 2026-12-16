import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ChevronDown, Home, Menu as MenuIcon, X } from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router'
import { Button } from '../components/ui/Button'
import { useMediaQuery } from '../components/ui/useMediaQuery'
import { displayName } from '../api'
import { Menu, MenuItem } from '../components/ui/Menu'
import { Skeleton } from '../components/ui/Skeleton'
import { useAuth } from '../features/auth/authContext'
import { useAuthHref } from '../features/auth/authDialogUrl'
import { prefetchAuthDialog } from '../features/auth/authDialogLoader'
import { ADMIN_AREA_AVAILABLE } from '../features/auth/redirect'
import { useLogout } from '../features/auth/useLogout'
import { useT } from '../i18n/i18nContext'
import { UserAvatar } from '../features/quests/UserAvatar'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'
import { ThemeToggle } from '../theme'
import { Brand } from './Brand'
import { usableFaqs, useFaqs } from '../features/faq/api'
import { HOME_SECTIONS } from '../features/home/sections'
import { mainNav, type MainNavItem } from './navItems'
import { UserMenu } from './UserMenu'
import './layout.css'

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Elements made inert while the mobile menu is modal. */
const INERT_SELECTORS = ['.infobar', '#main', 'footer']

/** Hidden "Coming soon" text that describes every not-yet-available tab (aria-describedby). */
const SOON_ID = 'hdr-coming-soon'

export function Header() {
  const { pathname } = useLocation()
  const auth = useAuth()
  const { t } = useT()
  // Sign In / Sign Up open the auth dialog over the current page.
  const authHref = useAuthHref()
  const prefetch = { onMouseEnter: prefetchAuthDialog, onFocus: prefetchAuthDialog }
  // Header and mobile menu auth actions. A failed startup check leaves the state unknown: show the usual
  // guest actions (the site banner offers a retry) instead of a placeholder that never resolves.
  const checking = auth.status === 'loading' && auth.sessionProblem === null
  const showGuest = auth.status === 'guest' || (auth.status === 'loading' && auth.sessionProblem !== null)
  const { logout, pending: logoutPending } = useLogout()
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const signedIn = auth.status === 'authenticated' && auth.user !== null
  // The FAQ item is dropped when there is no FAQ panel to scroll to.
  const faqs = useFaqs('home', !signedIn)
  const hasFaq = usableFaqs(faqs.data?.data).length > 0
  const navItems = mainNav(signedIn ? auth.user : null).filter((item) => item.section !== 'faq' || hasFaq)
  // The panel being read, marked in the guest header while on the home page.
  const spy = !signedIn && pathname === '/'
  const [current, setCurrent] = useState('top')
  // Stores the pathname the menu was opened on: navigating (or going desktop) closes it
  // without effects.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === pathname && !isDesktop
  const [scrolled, setScrolled] = useState(false)
  // The menu opens below the header, whose offset depends on how much of the info bar is visible.
  const [menuTop, setMenuTop] = useState(0)
  const headerRef = useRef<HTMLElement>(null)
  const burgerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // The header is sticky only once the info bar above it has scrolled away: shade it only when stuck.
    const onScroll = () => {
      const top = headerRef.current?.getBoundingClientRect().top ?? 0
      setScrolled(window.scrollY > 0 && top <= 0)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!spy) return
    const onScroll = () => {
      const line = (headerRef.current?.getBoundingClientRect().bottom ?? 0) + 40
      let id = 'top'
      for (const section of HOME_SECTIONS) {
        const el = document.getElementById(section.id)
        if (el && el.getBoundingClientRect().top <= line) id = section.id
      }
      // The last panel may be too short to reach the line.
      const page = document.documentElement
      if (window.scrollY > 0 && window.scrollY + window.innerHeight >= page.scrollHeight - 2) id = 'get-advice'
      setCurrent(id)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [spy])

  useEffect(() => {
    if (!open) return
    const menu = menuRef.current
    const burger = burgerRef.current
    menu?.querySelector<HTMLElement>(FOCUSABLE)?.focus()

    const inerted = INERT_SELECTORS.flatMap((s) => Array.from(document.querySelectorAll(s)))
    inerted.forEach((el) => el.setAttribute('inert', ''))
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    // A resize or rotation while open can move the header's bottom edge: keep the menu below it.
    const measure = () => setMenuTop(headerRef.current?.getBoundingClientRect().bottom ?? 0)
    window.addEventListener('resize', measure)
    window.addEventListener('orientationchange', measure)

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpenOn(null)
        burger?.focus()
        return
      }
      if (e.key !== 'Tab' || !menu || !burger) return
      const items = [burger, ...Array.from(menu.querySelectorAll<HTMLElement>(FOCUSABLE))]
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (e.shiftKey && active === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      } else if (!items.includes(active as HTMLElement)) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', measure)
      window.removeEventListener('orientationchange', measure)
      inerted.forEach((el) => el.removeAttribute('inert'))
      document.body.style.overflow = prevOverflow
    }
  }, [open])

  const toggle = () => {
    if (!open) setMenuTop(headerRef.current?.getBoundingClientRect().bottom ?? 0)
    setOpenOn(open ? null : pathname)
  }
  // Clicking a link closes the menu even when it points at the current page (no pathname change).
  const closeMenu = () => setOpenOn(null)

  const sectionLink = (item: MainNavItem, className: string, onClick?: () => void) => (
    <Link
      to={item.to!}
      className={className}
      aria-current={spy && item.section === current ? 'location' : undefined}
      preventScrollReset
      onClick={onClick}
    >
      {item.section === 'top' && !onClick ? (
        <>
          <Home size={24} aria-hidden="true" />
          <span className="visually-hidden">{t(item.labelKey)}</span>
        </>
      ) : (
        t(item.labelKey)
      )}
    </Link>
  )

  const desktopItem = (item: MainNavItem) => {
    if (item.section) return sectionLink(item, item.section === 'top' ? 'hdr__link hdr__link--icon' : 'hdr__link')
    if (item.items) {
      return (
        <Menu
          // Every entry is "Coming soon" for now: keep them reachable so keyboard and screen reader
          // users can discover them. The panel is opaque so it stays readable over the hero slider.
          focusableDisabled
          className="hdr__menu"
          trigger={
            <button type="button" className="hdr__link hdr__link--menu">
              {t(item.labelKey)}
              <ChevronDown size={16} className="hdr__chevron" aria-hidden="true" />
            </button>
          }
        >
          {item.items.map((sub) =>
            sub.to ? (
              <MenuItem key={sub.labelKey} to={sub.to}>
                {t(sub.labelKey)}
              </MenuItem>
            ) : (
              <MenuItem key={sub.labelKey} disabled>
                {t(sub.labelKey)}
                <span className="hdr__soon">{t('nav.comingSoon')}</span>
              </MenuItem>
            ),
          )}
        </Menu>
      )
    }
    if (!item.to) {
      // A page that does not exist yet: focusable and announced, but it does nothing (no onClick).
      return (
        <>
          <button
            type="button"
            className="hdr__link hdr__link--soon"
            aria-disabled="true"
            aria-describedby={SOON_ID}
            title={t('nav.comingSoon')}
          >
            {t(item.labelKey)}
          </button>
          {/* Sighted keyboard users get no title tooltip: the hint shows under the tab while it is focused. */}
          <span className="hdr__soon-tip" aria-hidden="true">
            {t('nav.comingSoon')}
          </span>
        </>
      )
    }
    return (
      <NavLink to={item.to} end={item.end} className="hdr__link">
        {t(item.labelKey)}
      </NavLink>
    )
  }

  const mobileItem = (item: MainNavItem) => {
    if (item.items) {
      const headingId = `mmenu-group-${item.labelKey}`
      return (
        <li key={item.labelKey}>
          <p id={headingId} className="mmenu__group">
            {t(item.labelKey)}
          </p>
          <ul className="mmenu__sublist" aria-labelledby={headingId}>
            {item.items.map(mobileItem)}
          </ul>
        </li>
      )
    }
    if (item.section) return <li key={item.labelKey}>{sectionLink(item, 'mmenu__link', closeMenu)}</li>
    return (
      <li key={item.labelKey}>
        {item.to ? (
          <NavLink to={item.to} end={item.end} className="mmenu__link" onClick={closeMenu}>
            {t(item.labelKey)}
          </NavLink>
        ) : (
          <button type="button" className="mmenu__link mmenu__link--soon" aria-disabled="true" aria-describedby={SOON_ID}>
            {t(item.labelKey)}
            <span className="mmenu__soon" aria-hidden="true">
              {t('nav.comingSoon')}
            </span>
          </button>
        )}
      </li>
    )
  }

  return (
    <header ref={headerRef} className={`hdr${scrolled ? ' is-scrolled' : ''}`}>
      <div className="hdr__inner">
        <Brand onDark />
        <nav aria-label={t('nav.main')} className="hdr__nav">
          <ul>
            {navItems.map((item) => (
              <li key={item.labelKey}>{desktopItem(item)}</li>
            ))}
          </ul>
        </nav>
        <span id={SOON_ID} hidden>
          {t('nav.comingSoon')}
        </span>
        {/* Language, theme, then Sign In / Sign Up (>= 1024px; below that they live in the mobile menu) or
            the account menu, then the burger (< 1024px). */}
        <div className="hdr__right">
          <LanguageSwitcher />
          <ThemeToggle />
          {checking && (
            <div className="hdr__auth-skel" aria-hidden="true">
              <Skeleton variant="rect" width={96} height={36} />
              <Skeleton variant="rect" width={84} height={36} />
            </div>
          )}
          {showGuest && (
            <div className="hdr__auth">
              {/* Slim (36px) buttons; on touch screens btn--sm extends the hit area to 44px. */}
              <Button variant="ghost" size="sm" to={authHref('login')} preventScrollReset {...prefetch}>
                {t('nav.login')}
              </Button>
              <Button size="sm" to={authHref('register')} preventScrollReset {...prefetch}>
                {t('nav.register')}
              </Button>
            </div>
          )}
          {auth.status === 'authenticated' && auth.user && <UserMenu user={auth.user} />}
          <button
            ref={burgerRef}
            type="button"
            className="hdr__burger"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? t('nav.closeMenu') : t('nav.openMenu')}
            onClick={toggle}
          >
            {open ? <X size={24} aria-hidden="true" /> : <MenuIcon size={24} aria-hidden="true" />}
          </button>
        </div>
      </div>
      <div
        id="mobile-menu"
        ref={menuRef}
        className="mmenu"
        style={{ '--mmenu-top': `${menuTop}px` } as CSSProperties}
        hidden={!open}
        role={open ? 'dialog' : undefined}
        aria-modal={open ? true : undefined}
        aria-label={t('nav.menu')}
      >
        {open && (
          <>
            <ul className="mmenu__list">
              {navItems.filter((item) => !item.landing).map(mobileItem)}
            </ul>
            {checking && (
              <div className="mmenu__auth" aria-hidden="true">
                <Skeleton variant="rect" height={44} />
                <Skeleton variant="rect" height={44} />
              </div>
            )}
            {showGuest && (
              <div className="mmenu__auth">
                <Button variant="secondary" fullWidth to={authHref('login')} preventScrollReset {...prefetch} onClick={closeMenu}>
                  {t('nav.login')}
                </Button>
                <Button fullWidth to={authHref('register')} preventScrollReset {...prefetch} onClick={closeMenu}>
                  {t('nav.register')}
                </Button>
              </div>
            )}
            {auth.status === 'authenticated' && auth.user && (
              <div>
                <div className="mmenu__user">
                  <UserAvatar size={40} />
                  <div className="mmenu__user-text">
                    <strong>{displayName(auth.user)}</strong>
                    <span>{auth.user.email}</span>
                  </div>
                </div>
                <ul className="mmenu__list">
                  <li>
                    <NavLink to="/dashboard" end className="mmenu__link" onClick={closeMenu}>
                      {t('nav.dashboard')}
                    </NavLink>
                  </li>
                  <li>
                    <NavLink to="/dashboard/profile" className="mmenu__link" onClick={closeMenu}>
                      {t('nav.profile')}
                    </NavLink>
                  </li>
                  {auth.user.role === 'ADMIN' && ADMIN_AREA_AVAILABLE && (
                    <li>
                      <NavLink to="/admin" className="mmenu__link" onClick={closeMenu}>
                        {t('nav.admin')}
                      </NavLink>
                    </li>
                  )}
                </ul>
                <div className="mmenu__auth">
                  <Button variant="secondary" fullWidth loading={logoutPending} onClick={() => {
                      setOpenOn(null)
                      void logout()
                    }}>
                    {t('nav.logout')}
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </header>
  )
}
