import { useMemo, useState } from 'react'
import { CalendarClock, CreditCard, Flame } from 'lucide-react'
import type { MyPlan } from '../../api'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { RailDockItem } from '../../layouts/RailDockItem'
import { TodayGoalRail } from '../goals/TodayGoalRail'
import { nextTier, QUOTA_TIMEZONE } from '../plan/quota'
import { QuotaUsageList } from '../plan/QuotaUsageList'
import { useMyPlan } from '../plan/usePlan'
import { planCopyKeys, planKeyOf, PRICING_PATH } from '../pricing/plans'
import { StreakCard } from '../progress/ProgressRail'
import { useProgressSummary } from '../progress/useProgressSummary'
import { RailCard } from '../schedule/RailCard'
import { UpNextCard } from '../schedule/ScheduleRail'
import { futureItems, lookahead, UP_NEXT_LIMIT } from '../schedule/scheduleData'
import { useScheduleItems } from '../schedule/useSchedule'
import './home-rail.css'

/** The plan with this month's quota use per limited kind and, below the top tier, the way to upgrade. */
function PlanCard({ plan }: { plan: MyPlan }) {
  const { t, formatDate } = useT()
  return (
    <RailCard id="home-plan-title" variant="plan" title={t('dashboardHome.planCard.title', { plan: t(planCopyKeys[planKeyOf(plan.tier)].name) })}>
      <div className="home-plan">
        <p className="home-plan__period">
          {t('settings.rail.planPeriod', { date: formatDate(plan.resets_at, { dateStyle: 'medium', timeZone: plan.timezone ?? QUOTA_TIMEZONE }) })}
        </p>
        <QuotaUsageList plan={plan} bars className="home-plan__quota" />
        {nextTier(plan.tier) && (
          <Button to={PRICING_PATH} variant="accent" size="sm" className="home-plan__upgrade">
            {t('pricing.upgrade')}
          </Button>
        )}
      </div>
    </RailCard>
  )
}

/**
 * Right rail of the learner home: the study streak (the Progress rail card), "Up next" (the Schedule rail card),
 * today's goal (with the last 7 days) and the plan; the last two use the Up next card frame. Collapsed, each card is
 * a dock entry that shows it in a popover.
 */
export function HomeRail({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useT()
  // The moment the rail opened: "Up next" is measured from it, as on the Schedule rail.
  const [now] = useState(() => Date.now())
  const ahead = useMemo(() => lookahead(now), [now])
  const upcoming = useScheduleItems(ahead.from, ahead.to)
  const upNext = futureItems(upcoming.data ?? [], now).slice(0, UP_NEXT_LIMIT)
  const streak = useProgressSummary('week').data?.study.streak
  const plan = useMyPlan().data

  const streakCard = streak && <StreakCard streak={streak} />
  const upNextCard = <UpNextCard items={upNext} now={now} />
  const planCard = plan && <PlanCard plan={plan} />

  if (collapsed) {
    // Tests left this month across the limited kinds; no count when every kind is unlimited.
    const remaining = plan ? Object.values(plan.quotas).reduce((sum, q) => sum + (q?.remaining ?? 0), 0) : 0
    return (
      <>
        {streakCard && (
          <RailDockItem label={t('progressPage.rail.streakTitle')} icon={<Flame size={20} fill="currentColor" className="pr-dock-flame" />} count={streak.current}>
            {streakCard}
          </RailDockItem>
        )}
        <RailDockItem label={t('schedulePage.upNext.title')} icon={<CalendarClock size={20} />} count={upNext.length}>
          {upNextCard}
        </RailDockItem>
        <TodayGoalRail collapsed />
        {planCard && (
          <RailDockItem label={t('settings.rail.planTitle')} icon={<CreditCard size={20} />} count={remaining}>
            {planCard}
          </RailDockItem>
        )}
      </>
    )
  }
  return (
    <div className="home-rail">
      {streakCard}
      {upNextCard}
      <TodayGoalRail />
      {planCard}
    </div>
  )
}
