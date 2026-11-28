import { useEffect, useRef, useState } from 'react'
import { Menu as MenuIcon, X } from 'lucide-react'
import { NavLink, useLocation } from 'react-router'
import { Button } from '../components/ui/Button'
import { useMediaQuery } from '../components/ui/useMediaQuery'
import { Avatar } from '../components/ui/Avatar'
import { Skeleton } from '../components/ui/Skeleton'
import { useAuth } from '../features/auth/authContext'
import { CartButton } from '../features/cart/CartButton'
import { FEATURES } from '../features/constants'
import { ADMIN_AREA_AVAILABLE } from '../features/auth/redirect'
import { useLogout } from '../features/auth/useLogout'
import { ThemeToggle } from '../theme'
import { Brand } from './Brand'
import { UserMenu } from './UserMenu'
import { MAIN_NAV } from './navItems'
import './layout.css'


const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Elements made inert while the mobile menu is modal. */
const INERT_SELECTORS = ['#main', 'footer']

export function Header() {
  const { pathname } = useLocation()
  const auth = useAuth()
  // A failed startup check leaves the state unknown: show the usual guest actions (the site banner
  // offers a retry) instead of a placeholder that never resolves.
  const checking = auth.status === 'loading' && auth.sessionProblem === null
  const showGuest = auth.status === 'guest' || (auth.status === 'loading' && auth.sessionProblem !== null)
  const { logout, pending: logoutPending } = useLogout()
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  // Stores the pathname the menu was opened on: navigating (or going desktop) closes it
  // without effects.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === pathname && !isDesktop
  const [scrolled, setScrolled] = useState(false)
  const burgerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!open) return
    const menu = menuRef.current
    const burger = burgerRef.current
    menu?.querySelector<HTMLElement>(FOCUSABLE)?.focus()

    const inerted = INERT_SELECTORS.flatMap((s) => Array.from(document.querySelectorAll(s)))
    inerted.forEach((el) => el.setAttribute('inert', ''))
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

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
      inerted.forEach((el) => el.removeAttribute('inert'))
      document.body.style.overflow = prevOverflow
    }
  }, [open])

  const toggle = () => setOpenOn(open ? null : pathname)
  // Clicking a link closes the menu even when it points at the current page (no pathname change).
  const closeMenu = () => setOpenOn(null)

  return (
    <header className={`hdr${scrolled ? ' is-scrolled' : ''}`}>
      <div className="hdr__inner">
        <Brand onNavigate={() => setOpenOn(null)} />
        <nav aria-label="Main" className="hdr__nav">
          <ul>
            {MAIN_NAV.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} className="hdr__link">
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="hdr__right">
          <ThemeToggle variant={isDesktop ? 'segmented' : 'cycle'} />
          {FEATURES.cartEnabled && <CartButton />}
          {checking && (
            <div className="hdr__auth-skel" aria-hidden="true">
              <Skeleton variant="rect" width={72} height={40} />
              <Skeleton variant="rect" width={84} height={40} />
            </div>
          )}
          {showGuest && (
            <div className="hdr__auth">
              <Button variant="ghost" to="/login">
                Log in
              </Button>
              <Button to="/register">Register</Button>
            </div>
          )}
          {auth.status === 'authenticated' && auth.user && <UserMenu user={auth.user} context="site" />}
          <button
            ref={burgerRef}
            type="button"
            className="hdr__burger"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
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
        hidden={!open}
        role={open ? 'dialog' : undefined}
        aria-modal={open ? true : undefined}
        aria-label="Menu"
      >
        {open && (
          <>
            <ul className="mmenu__list">
              {MAIN_NAV.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end} className="mmenu__link" onClick={closeMenu}>
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            {checking && (
              <div className="mmenu__auth" aria-hidden="true">
                <Skeleton variant="rect" height={44} />
                <Skeleton variant="rect" height={44} />
              </div>
            )}
            {showGuest && (
              <div className="mmenu__auth">
                <Button variant="secondary" fullWidth to="/login" onClick={closeMenu}>
                  Log in
                </Button>
                <Button fullWidth to="/register" onClick={closeMenu}>
                  Register
                </Button>
              </div>
            )}
            {auth.status === 'authenticated' && auth.user && (
              <div>
                <div className="mmenu__user">
                  <Avatar name={auth.user.name} size={40} />
                  <div className="mmenu__user-text">
                    <strong>{auth.user.name}</strong>
                    <span>{auth.user.email}</span>
                  </div>
                </div>
                <ul className="mmenu__list">
                  <li>
                    <NavLink to="/dashboard" end className="mmenu__link" onClick={closeMenu}>
                      Dashboard
                    </NavLink>
                  </li>
                  <li>
                    <NavLink to="/dashboard/orders" className="mmenu__link" onClick={closeMenu}>
                      Orders
                    </NavLink>
                  </li>
                  <li>
                    <NavLink to="/dashboard/profile" className="mmenu__link" onClick={closeMenu}>
                      Profile
                    </NavLink>
                  </li>
                  {auth.user.role === 'ADMIN' && ADMIN_AREA_AVAILABLE && (
                    <li>
                      <NavLink to="/admin" className="mmenu__link" onClick={closeMenu}>
                        Admin
                      </NavLink>
                    </li>
                  )}
                </ul>
                <div className="mmenu__auth">
                  <Button variant="secondary" fullWidth loading={logoutPending} onClick={() => {
                      setOpenOn(null)
                      void logout()
                    }}>
                    Log out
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
