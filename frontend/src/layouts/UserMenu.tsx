import { ArrowLeft, ChevronDown, LayoutDashboard, LogOut, Receipt, Shield, User as UserIcon } from 'lucide-react'
import type { User } from '../api'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { Menu, MenuItem, MenuSeparator } from '../components/ui/Menu'
import { ADMIN_AREA_AVAILABLE } from '../features/auth/redirect'
import { useLogout } from '../features/auth/useLogout'
import './usermenu.css'

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? ''
}

interface UserMenuProps {
  user: User
  /** "site" shows Dashboard and Orders; "dashboard" shows Back to site (the nav already has the rest). */
  context: 'site' | 'dashboard'
}

/** Account menu: avatar (and first name on wide screens) opening links and Log out. */
export function UserMenu({ user, context }: UserMenuProps) {
  const { logout } = useLogout()
  const first = firstName(user.name)
  return (
    <Menu
      placement="bottom-end"
      trigger={
        <Button variant="ghost" className="usermenu__trigger">
          <Avatar name={user.name} size={32} />
          {/* WCAG 2.5.3 Label in Name: no aria-label. The name is built from the content, so it
              always starts with the visible first name ("Ann, account menu"). Below 1024px the
              first name is only visually hidden, so the control still names the user. */}
          <span className="usermenu__name">{first}</span>
          <span className="visually-hidden">{first ? ', account menu' : 'Account menu'}</span>
          <ChevronDown size={16} aria-hidden="true" className="usermenu__chev" />
        </Button>
      }
    >
      <div role="presentation" className="usermenu__head">
        <span className="usermenu__head-name">{user.name}</span>
        <span className="usermenu__head-mail">{user.email}</span>
      </div>
      <MenuSeparator />
      {context === 'site' ? (
        <>
          <MenuItem to="/dashboard" icon={<LayoutDashboard size={18} />}>
            Dashboard
          </MenuItem>
          <MenuItem to="/dashboard/orders" icon={<Receipt size={18} />}>
            Orders
          </MenuItem>
          <MenuItem to="/dashboard/profile" icon={<UserIcon size={18} />}>
            Profile
          </MenuItem>
        </>
      ) : (
        <>
          <MenuItem to="/dashboard/profile" icon={<UserIcon size={18} />}>
            Profile
          </MenuItem>
          <MenuItem to="/" icon={<ArrowLeft size={18} />}>
            Back to site
          </MenuItem>
        </>
      )}
      {user.role === 'ADMIN' && ADMIN_AREA_AVAILABLE && (
        <MenuItem to="/admin" icon={<Shield size={18} />}>
          Admin
        </MenuItem>
      )}
      <MenuSeparator />
      <MenuItem onSelect={() => void logout()} icon={<LogOut size={18} />}>
        Log out
      </MenuItem>
    </Menu>
  )
}
