import { useEffect, useRef, useState } from 'react'
import { Menu as MenuIcon, X } from 'lucide-react'
import { NavLink, useLocation } from 'react-router'
import { Button } from '../components/ui/Button'
import { useMediaQuery } from '../components/ui/useMediaQuery'
import { ThemeToggle } from '../theme'
import { Brand } from './Brand'
import { MAIN_NAV } from './navItems'
import './layout.css'


const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Elements made inert while the mobile menu is modal. */
const INERT_SELECTORS = ['#main', 'footer']

export function Header() {
  const { pathname } = useLocation()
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
          <div className="hdr__auth">
            <Button variant="ghost" to="/login">
              Log in
            </Button>
            <Button to="/register">Register</Button>
          </div>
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
                  <NavLink to={item.to} end={item.end} className="mmenu__link">
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            <div className="mmenu__auth">
              <Button variant="secondary" fullWidth to="/login">
                Log in
              </Button>
              <Button fullWidth to="/register">
                Register
              </Button>
            </div>
          </>
        )}
      </div>
    </header>
  )
}
