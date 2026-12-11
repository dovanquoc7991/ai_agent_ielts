import { HelpCircle } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { MiniRing } from '../../layouts/MiniRing'
import { RailDockItem } from '../../layouts/RailDockItem'
import { todayGoalPercent } from '../goals/goals'
import { useStudyGoals } from '../goals/useStudyGoals'
import { useProgressSummary } from '../progress/useProgressSummary'
import { RailCard } from '../schedule/RailCard'
import './settings.css'

/**
 * Right rail of the Settings page: today's study time against the daily goal (it follows the goal as soon as the page
 * changes it: auth cache) and a way to Help. Collapsed, each card is a dock entry with a small goal ring or help icon.
 */
export function SettingsRail({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useT()
  const { goals } = useStudyGoals()
  const week = useProgressSummary('week')
  const days = week.data?.study.by_day ?? []
  const todayMinutes = Math.round((days[days.length - 1]?.seconds ?? 0) / 60)
  const percent = todayGoalPercent(days, goals.daily)
  const goalLabel = t('settings.rail.goalProgress')

  const goalCard = (
    <RailCard id="settings-rail-goal" variant="goal" title={t('settings.rail.goalTitle')}>
      <div className="settings-rail__goal">
        <MiniRing percent={percent} label={goalLabel} />
        <p>{t('settings.rail.goalMinutes', { done: todayMinutes, goal: goals.daily })}</p>
      </div>
    </RailCard>
  )
  const helpCard = (
    <RailCard id="settings-rail-help" variant="help" title={t('settings.rail.helpTitle')}>
      <div className="settings-rail__body">
        <p className="settings-rail__muted">{t('settings.rail.helpText')}</p>
        <Button to="/dashboard/help" variant="secondary" size="sm" fullWidth>
          {t('settings.rail.helpAction')}
        </Button>
      </div>
    </RailCard>
  )

  if (collapsed) {
    return (
      <>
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
      {goalCard}
      {helpCard}
    </div>
  )
}
