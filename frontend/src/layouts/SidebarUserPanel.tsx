import { LayoutDashboard, LogOut, MoreVertical, Package, Shield, User as UserIcon } from 'lucide-react'
import { Avatar } from '../components/ui/Avatar'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Menu, MenuItem, MenuSeparator } from '../components/ui/Menu'
import { useOverview } from '../features/account/hooks'
import { useAuth } from '../features/auth/authContext'
import { ADMIN_AREA_AVAILABLE } from '../features/auth/redirect'
import { useLogout } from '../features/auth/useLogout'
import { useT } from '../i18n/i18nContext'
import type { DashboardVariant } from './dashboardContext'

/** Customer plan badge: the active package from the account overview (same query as the overview page). */
function PlanBadge() {
  const { t } = useT()
  const query = useOverview()
  // Nothing while loading or when the overview failed: the badge is informational only.
  if (!query.data) return null
  const name = query.data.active_package?.package_name
  return (
    <Badge tone={name ? 'accent' : 'neutral'} className="sidebar-user__badge">
      <span title={name ?? undefined}>{name ?? t('nav.noPackage')}</span>
    </Badge>
  )
}

/** Foot of the sidebar: avatar, name with the plan badge, and a kebab menu with account actions. */
export function SidebarUserPanel({ variant }: { variant: DashboardVariant }) {
  const { user } = useAuth()
  const { t } = useT()
  const { logout } = useLogout()
  if (!user) return null
  return (
    <div className="sidebar-user">
      <Avatar name={user.name} size={40} />
      <div className="sidebar-user__who">
        <span className="sidebar-user__name" title={user.name}>
          {user.name}
        </span>
        {variant === 'admin' ? (
          <Badge tone="warning" className="sidebar-user__badge">
            {t('nav.admin')}
          </Badge>
        ) : (
          <PlanBadge />
        )}
      </div>
      <Menu
        placement="top-end"
        trigger={
          <Button variant="ghost" size="sm" iconOnly aria-label={t('nav.userActions')}>
            <MoreVertical size={20} aria-hidden="true" />
          </Button>
        }
      >
        <MenuItem to="/dashboard/profile" icon={<UserIcon size={18} />}>
          {t('nav.profile')}
        </MenuItem>
        <MenuItem to="/packages" icon={<Package size={18} />}>
          {t('nav.browsePackages')}
        </MenuItem>
        {variant === 'admin' ? (
          <MenuItem to="/dashboard" icon={<LayoutDashboard size={18} />}>
            {t('nav.dashboard')}
          </MenuItem>
        ) : (
          user.role === 'ADMIN' &&
          ADMIN_AREA_AVAILABLE && (
            <MenuItem to="/admin" icon={<Shield size={18} />}>
              {t('nav.admin')}
            </MenuItem>
          )
        )}
        <MenuSeparator />
        <MenuItem onSelect={() => void logout()} icon={<LogOut size={18} />}>
          {t('nav.logout')}
        </MenuItem>
      </Menu>
    </div>
  )
}
