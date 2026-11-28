import { NavLink, Outlet } from 'react-router'
import { Avatar } from '../components/ui/Avatar'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { useAuth } from '../features/auth/authContext'
import { useLogout } from '../features/auth/useLogout'
import { VerifyEmailBanner } from '../features/auth/VerifyEmailBanner'
import { ThemeToggle } from '../theme'
import { Brand } from './Brand'
import { adminNav, customerNav } from './navItems'
import {
  DashboardContext,
  type DashboardVariant,
} from './dashboardContext'
import { UserMenu } from './UserMenu'
import './dashboard.css'
import './usermenu.css'

export interface DashboardLayoutProps {
  variant?: DashboardVariant
  /** Route prefix used to build nav links. Defaults to /dashboard or /admin. */
  basePath?: string
}

/**
 * Dashboard shell. One <nav> restyled by CSS: sidebar (>=1280), icon rail (640-1279),
 * bottom tab bar (<640). The topbar carries the user menu; the wide sidebar a user card.
 */
export function DashboardLayout({ variant = 'customer', basePath }: DashboardLayoutProps) {
  const base = basePath ?? (variant === 'admin' ? '/admin' : '/dashboard')
  const navItems = variant === 'admin' ? adminNav(base) : customerNav(base)
  const { user } = useAuth()
  const { logout, pending } = useLogout()
  return (
    <DashboardContext.Provider value={{ variant, navItems }}>
      <div className={`dash dash--${variant}`}>
        <header className="dash__top">
          <Brand />
          {variant === 'admin' && <Badge tone="warning">Admin</Badge>}
          <div className="dash__top-right">
            <ThemeToggle variant="cycle" />
            {user && <UserMenu user={user} context="dashboard" />}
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
          {user && (
            <div className="dash__usercard">
              <div className="dash__usercard-who">
                <Avatar name={user.name} size={40} />
                <div className="dash__usercard-text">
                  <strong>{user.name}</strong>
                  <span>{user.email}</span>
                </div>
              </div>
              <Button variant="ghost" size="sm" loading={pending} onClick={() => void logout()}>
                Log out
              </Button>
            </div>
          )}
        </nav>
        <main id="main" tabIndex={-1} className="dash__main">
          <VerifyEmailBanner />
          <Outlet />
        </main>
      </div>
    </DashboardContext.Provider>
  )
}
