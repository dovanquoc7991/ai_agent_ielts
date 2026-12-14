import { useState } from 'react'
import { ChartPie, Crown, LayoutDashboard, LogOut, Package, Settings, Shield, User as UserIcon } from 'lucide-react'
import { displayName } from '../api'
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
import { useLevel } from '../features/quests/hooks'
import { UserAvatar } from '../features/quests/UserAvatar'
import type { DashboardVariant } from './dashboardContext'

/** Customer plan subtitle: the plan tier the server reports (ADR-018). */
function PlanName() {
  const { t } = useT()
  const plan = useMyPlan().data
  if (!plan) return null
  return <span className="sidebar-user__plan">{t(planCopyKeys[planKeyOf(plan.tier)].name)}</span>
}

/** The level in words, so the aura's colour is never the only sign of it. */
function LevelName() {
  const { t, formatNumber } = useT()
  const level = useLevel().data
  if (!level) return null
  return <span className="sidebar-user__plan">{t('quests.level', { level: formatNumber(level.level) })}</span>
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

/**
 * Sidebar upgrade prompt and the signed-in user's account card. Collapsed (slim sidebar): only the avatar, which opens
 * the account actions menu.
 */
export function SidebarUserPanel({ variant, collapsed = false }: { variant: DashboardVariant; collapsed?: boolean }) {
  const { user } = useAuth()
  const { t } = useT()
  const { logout } = useLogout()
  const [activeDialog, setActiveDialog] = useState<AccountActionDialog>(null)
  if (!user) return null
  const avatar = (size: 32 | 40) => (
    <UserAvatar size={size} />
  )
  return (
    <div className="sidebar-user">
      {variant !== 'admin' && !collapsed && <UpgradeCard />}
      <div className="sidebar-user__card">
        {!collapsed && (
          <>
            {avatar(40)}
            <div className="sidebar-user__who">
              <span className="sidebar-user__name" title={displayName(user)}>
                {displayName(user)}
              </span>
              {variant === 'admin' ? (
                <span className="sidebar-user__plan">{t('nav.admin')}</span>
              ) : (
                <span className="sidebar-user__meta">
                  <LevelName />
                  <PlanName />
                </span>
              )}
            </div>
          </>
        )}
        <Menu
          placement={collapsed ? 'top-start' : 'top-end'}
          trigger={
            collapsed ? (
              <Button variant="ghost" iconOnly aria-label={t('nav.userActions')} title={displayName(user)} className="sidebar-user__avatar-btn">
                {avatar(32)}
              </Button>
            ) : (
              <Button variant="ghost" size="sm" iconOnly aria-label={t('nav.userActions')}>
                <Settings size={19} aria-hidden="true" />
              </Button>
            )
          }
        >
          <MenuItem onSelect={() => setActiveDialog('profile')} icon={<UserIcon size={18} />}>
            {t('nav.profile')}
          </MenuItem>
          <MenuItem onSelect={() => setActiveDialog('usage')} icon={<ChartPie size={18} />}>
            {t('nav.usageLimits')}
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
      <AccountActionDialogs
        active={activeDialog}
        onClose={() => setActiveDialog(null)}
        onShowUsage={() => setActiveDialog('usage')}
      />
    </div>
  )
}
