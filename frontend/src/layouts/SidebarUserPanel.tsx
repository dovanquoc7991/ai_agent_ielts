import { useState } from 'react'
import { Crown, LayoutDashboard, LogOut, Package, Settings, Shield, User as UserIcon } from 'lucide-react'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { Menu, MenuItem, MenuSeparator } from '../components/ui/Menu'
import { AccountActionDialogs, type AccountActionDialog } from './AccountActionDialogs'
import { useOverview } from '../features/account/hooks'
import { useAuth } from '../features/auth/authContext'
import { ADMIN_AREA_AVAILABLE } from '../features/auth/redirect'
import { useLogout } from '../features/auth/useLogout'
import { useT } from '../i18n/i18nContext'
import type { DashboardVariant } from './dashboardContext'

/** Customer plan subtitle: the active package from the account overview. */
function PlanName() {
  const { t } = useT()
  const query = useOverview()
  if (!query.data) return null
  const name = query.data.active_package?.package_name
  return (
    <span className="sidebar-user__plan" title={name ?? undefined}>
      {name ?? t('pricing.plans.free.name')}
    </span>
  )
}

function getUpgradePlan(packageName: string | null | undefined): 'plus' | 'premium' | null {
  const normalizedName = packageName?.toLowerCase() ?? ''
  if (/\bpremium\b/.test(normalizedName)) return null
  return /\bplus\b/.test(normalizedName) ? 'premium' : 'plus'
}

function UpgradeCard({ onExplore }: { onExplore: () => void }) {
  const { t } = useT()
  const query = useOverview()
  if (!query.data) return null
  const packageName = query.data.active_package?.package_name
  const plan = getUpgradePlan(packageName)
  if (!plan) return null

  const titleKey = plan === 'plus' ? 'pricing.plans.plus.name' : 'pricing.plans.premium.name'
  return (
    <div className="sidebar-upgrade">
      <div className="sidebar-upgrade__intro">
        <div className="sidebar-upgrade__title-row">
          <span className="sidebar-upgrade__icon">
            <Crown size={19} aria-hidden="true" />
          </span>
          <strong className="sidebar-upgrade__title">{t(titleKey)}</strong>
        </div>
        <span className="sidebar-upgrade__description">{t('pricing.upgradePromptDescription')}</span>
      </div>
      <Button
        variant="accent"
        size="sm"
        fullWidth
        className="sidebar-upgrade__action"
        onClick={onExplore}
      >
        {t('pricing.upgrade')}
      </Button>
    </div>
  )
}

/** Sidebar upgrade prompt and the signed-in user's account card. */
export function SidebarUserPanel({ variant }: { variant: DashboardVariant }) {
  const { user } = useAuth()
  const { t } = useT()
  const { logout } = useLogout()
  const [activeDialog, setActiveDialog] = useState<AccountActionDialog>(null)
  if (!user) return null
  return (
    <div className="sidebar-user">
      {variant !== 'admin' && <UpgradeCard onExplore={() => setActiveDialog('plans')} />}
      <div className="sidebar-user__card">
        <Avatar name={user.name} emoji={user.avatar_emoji} avatarId={user.avatar_id} imageUrl={user.avatar_image_url} size={40} />
        <div className="sidebar-user__who">
          <span className="sidebar-user__name" title={user.name}>
            {user.name}
          </span>
          {variant === 'admin' ? (
            <span className="sidebar-user__plan">
              {t('nav.admin')}
            </span>
          ) : (
            <PlanName />
          )}
        </div>
        <Menu
          placement="top-end"
          trigger={
            <Button variant="ghost" size="sm" iconOnly aria-label={t('nav.userActions')}>
              <Settings size={19} aria-hidden="true" />
            </Button>
          }
        >
          <MenuItem onSelect={() => setActiveDialog('profile')} icon={<UserIcon size={18} />}>
            {t('nav.profile')}
          </MenuItem>
          <MenuItem onSelect={() => setActiveDialog('plans')} icon={<Package size={18} />}>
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
      <AccountActionDialogs active={activeDialog} onClose={() => setActiveDialog(null)} />
    </div>
  )
}
