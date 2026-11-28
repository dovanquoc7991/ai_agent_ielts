import { NavLink, Outlet } from 'react-router'
import { Badge } from '../components/ui/Badge'
import { ThemeToggle } from '../theme'
import { Brand } from './Brand'
import { adminNav, customerNav } from './navItems'
import {
  DashboardContext,
  type DashboardVariant,
} from './dashboardContext'
import './dashboard.css'

export interface DashboardLayoutProps {
  variant?: DashboardVariant
  /** Route prefix used to build nav links. Defaults to /dashboard or /admin. */
  basePath?: string
}

/**
 * Dashboard shell. One <nav> restyled by CSS: sidebar (>=1280), icon rail (640-1279),
 * bottom tab bar (<640). The user menu and logout arrive with auth in Sprint 3.
 */
export function DashboardLayout({ variant = 'customer', basePath }: DashboardLayoutProps) {
  const base = basePath ?? (variant === 'admin' ? '/admin' : '/dashboard')
  const navItems = variant === 'admin' ? adminNav(base) : customerNav(base)
  return (
    <DashboardContext.Provider value={{ variant, navItems }}>
      <div className={`dash dash--${variant}`}>
        <header className="dash__top">
          <Brand />
          {variant === 'admin' && <Badge tone="warning">Admin</Badge>}
          <div className="dash__top-right">
            <ThemeToggle variant="cycle" />
          </div>
        </header>
        <nav aria-label="Dashboard" className="dash__nav">
          <ul>
            {navItems.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink to={to} end={end} className="dash__item">
                  <Icon size={24} aria-hidden="true" />
                  <span className="dash__label">{label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <main id="main" tabIndex={-1} className="dash__main">
          <Outlet />
        </main>
      </div>
    </DashboardContext.Provider>
  )
}
