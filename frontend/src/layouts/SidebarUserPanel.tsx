import { useState } from 'react'
import { Crown, LayoutDashboard, LogOut, Package, Settings, Shield, User as UserIcon } from 'lucide-react'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { Menu, MenuItem, MenuSeparator } from '../components/ui/Menu'
import { AccountActionDialogs, type AccountActionDialog } from './AccountActionDialogs'
import { useAuth } from '../features/auth/authContext'
import { ADMIN_AREA_AVAILABLE } from '../features/auth/redirect'
import { useLogout } from '../features/auth/useLogout'
import { nextTier } from '../features/plan/quota'
import { useMyPlan } from '../features/plan/usePlan'
import { planCopyKeys, planKeyOf, PRICING_PATH } from '../features/pricing/plans'
import { useT } from '../i18n/i18nContext'
import type { DashboardVariant } from './dashboardContext'

/** Customer plan subtitle: the plan tier the server reports (ADR-018). */
function PlanName() {
  const { t } = useT()
  const plan = useMyPlan().data
  if (!plan) return null
  return <span className="sidebar-user__plan">{t(planCopyKeys[planKeyOf(plan.tier)].name)}</span>
}

function UpgradeCard() {
  const { t } = useT()
  const plan = useMyPlan().data
  const target = plan ? nextTier(plan.tier) : null
  if (!target) return null

  const titleKey = target === 'PLUS' ? 'pricing.plans.plus.name' : 'pricing.plans.premium.name'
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
      <Button to={PRICING_PATH} variant="accent" size="sm" fullWidth className="sidebar-upgrade__action">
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
      {variant !== 'admin' && <UpgradeCard />}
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
          <MenuItem to={PRICING_PATH} icon={<Package size={18} />}>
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
