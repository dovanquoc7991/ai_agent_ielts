import { CreditCard, HelpCircle } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { MiniRing } from '../../layouts/MiniRing'
import { RailDockItem } from '../../layouts/RailDockItem'
import { todayGoalPercent } from '../goals/goals'
import { useStudyGoals } from '../goals/useStudyGoals'
import { nextTier, QUOTA_TIMEZONE } from '../plan/quota'
import { QuotaUsageList } from '../plan/QuotaUsageList'
import { useMyPlan } from '../plan/usePlan'
import { planCopyKeys, planKeyOf, PRICING_PATH } from '../pricing/plans'
import { useProgressSummary } from '../progress/useProgressSummary'
import { RailCard } from '../schedule/RailCard'
import './settings.css'

/**
 * Right rail of the Settings page: the plan with this month's quota use (and the way to upgrade below the top tier),
 * today's study time against the daily goal (it follows the goal as soon as the page changes it: auth cache) and a way
 * to Help. Collapsed, each card is a dock entry: remaining tests, a small goal ring and the help icon.
 */
export function SettingsRail({ collapsed = false }: { collapsed?: boolean }) {
  const { t, formatDate } = useT()
  const plan = useMyPlan().data
  const { goals } = useStudyGoals()
  const week = useProgressSummary('week')
  const days = week.data?.study.by_day ?? []
  const todayMinutes = Math.round((days[days.length - 1]?.seconds ?? 0) / 60)
  const percent = todayGoalPercent(days, goals.daily)
  const goalLabel = t('settings.rail.goalProgress')

  const planCard = plan && (
    <RailCard id="settings-rail-plan" variant="settings" title={t('settings.rail.planTitle')} subtitle={t(planCopyKeys[planKeyOf(plan.tier)].name)}>
      <div className="settings-rail__body">
        <p className="settings-rail__muted">
          {t('settings.rail.planPeriod', { date: formatDate(plan.resets_at, { dateStyle: 'medium', timeZone: plan.timezone ?? QUOTA_TIMEZONE }) })}
        </p>
        <QuotaUsageList plan={plan} bars className="settings-rail__quota" />
        {nextTier(plan.tier) && (
          <Button to={PRICING_PATH} variant="accent" size="sm" fullWidth>
            {t('pricing.upgrade')}
          </Button>
        )}
      </div>
    </RailCard>
  )
  const goalCard = (
    <RailCard id="settings-rail-goal" variant="settings" title={t('settings.rail.goalTitle')}>
      <div className="settings-rail__goal">
        <MiniRing percent={percent} label={goalLabel} />
        <p>{t('settings.rail.goalMinutes', { done: todayMinutes, goal: goals.daily })}</p>
      </div>
    </RailCard>
  )
  const helpCard = (
    <RailCard id="settings-rail-help" variant="settings" title={t('settings.rail.helpTitle')}>
      <div className="settings-rail__body">
        <p className="settings-rail__muted">{t('settings.rail.helpText')}</p>
        <Button to="/dashboard/help" variant="secondary" size="sm" fullWidth>
          {t('settings.rail.helpAction')}
        </Button>
      </div>
    </RailCard>
  )

  if (collapsed) {
    // Tests left this month across the limited kinds; no count when every kind is unlimited.
    const remaining = plan ? Object.values(plan.quotas).reduce((sum, q) => sum + (q?.remaining ?? 0), 0) : 0
    return (
      <>
        {planCard && (
          <RailDockItem label={t('settings.rail.planTitle')} icon={<CreditCard size={20} />} count={remaining}>
            {planCard}
          </RailDockItem>
        )}
        <RailDockItem label={t('settings.rail.goalTitle')} visual={<MiniRing percent={percent} label={goalLabel} />}>
          {goalCard}
        </RailDockItem>
        <RailDockItem label={t('settings.rail.helpTitle')} icon={<HelpCircle size={20} />}>
          {helpCard}
        </RailDockItem>
      </>
    )
  }
  return (
    <div className="settings-rail">
      {planCard}
      {goalCard}
      {helpCard}
    </div>
  )
}
