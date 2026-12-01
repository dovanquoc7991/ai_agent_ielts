import { useState } from 'react'
import { ChevronDown, LayoutDashboard, LogOut, Receipt, Shield, User as UserIcon } from 'lucide-react'
import type { User } from '../api'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { Menu, MenuItem, MenuSeparator } from '../components/ui/Menu'
import { AccountActionDialogs, type AccountActionDialog } from './AccountActionDialogs'
import { ADMIN_AREA_AVAILABLE } from '../features/auth/redirect'
import { useLogout } from '../features/auth/useLogout'
import { useT } from '../i18n/i18nContext'
import './usermenu.css'

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? ''
}

interface UserMenuProps {
  user: User
}

/** Public header account menu: avatar (and first name on wide screens) opening links and Log out. */
export function UserMenu({ user }: UserMenuProps) {
  const { logout } = useLogout()
  const { t } = useT()
  const [activeDialog, setActiveDialog] = useState<AccountActionDialog>(null)
  const first = firstName(user.name)
  return (
    <>
      <Menu
        placement="bottom-end"
        trigger={
          <Button variant="ghost" size="sm" className="usermenu__trigger">
            <Avatar name={user.name} emoji={user.avatar_emoji} avatarId={user.avatar_id} imageUrl={user.avatar_image_url} size={32} />
            {/* WCAG 2.5.3 Label in Name: no aria-label. The name is built from the content, so it
                always starts with the visible first name ("Ann, account menu"). Below 1024px the
                first name is only visually hidden, so the control still names the user. */}
            <span className="usermenu__name">{first}</span>
            <span className="visually-hidden">{first ? t('nav.accountMenuAfterName') : t('nav.accountMenu')}</span>
            <ChevronDown size={16} aria-hidden="true" className="usermenu__chev" />
          </Button>
        }
      >
        <div role="presentation" className="usermenu__head">
          <span className="usermenu__head-name">{user.name}</span>
          <span className="usermenu__head-mail">{user.email}</span>
        </div>
        <MenuSeparator />
        <MenuItem to="/dashboard" icon={<LayoutDashboard size={18} />}>
          {t('nav.dashboard')}
        </MenuItem>
        <MenuItem to="/dashboard/orders" icon={<Receipt size={18} />}>
          {t('nav.orders')}
        </MenuItem>
        <MenuItem onSelect={() => setActiveDialog('profile')} icon={<UserIcon size={18} />}>
          {t('nav.profile')}
        </MenuItem>
        {user.role === 'ADMIN' && ADMIN_AREA_AVAILABLE && (
          <MenuItem to="/admin" icon={<Shield size={18} />}>
            {t('nav.admin')}
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuItem onSelect={() => void logout()} icon={<LogOut size={18} />}>
          {t('nav.logout')}
        </MenuItem>
      </Menu>
      <AccountActionDialogs active={activeDialog} onClose={() => setActiveDialog(null)} />
    </>
  )
}
