import { useMemo, useState } from 'react'
import { CalendarClock, Flame } from 'lucide-react'
import { RailDockItem } from '../../layouts/RailDockItem'
import { useT } from '../../i18n/i18nContext'
import { TodayGoalRail } from '../goals/TodayGoalRail'
import { StreakCard } from '../progress/ProgressRail'
import { useProgressSummary } from '../progress/useProgressSummary'
import { UpNextCard } from '../schedule/ScheduleRail'
import { futureItems, lookahead, UP_NEXT_LIMIT } from '../schedule/scheduleData'
import { useScheduleItems } from '../schedule/useSchedule'
import './home-rail.css'

/**
 * Right rail of the learner home: the study streak (the Progress rail card), "Up next" (the Schedule rail card),
 * and today's goal (with the last 7 days). Collapsed, each card is a dock entry that shows it in a popover.
 */
export function HomeRail({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useT()
  // The moment the rail opened: "Up next" is measured from it, as on the Schedule rail.
  const [now] = useState(() => Date.now())
  const ahead = useMemo(() => lookahead(now), [now])
  const upcoming = useScheduleItems(ahead.from, ahead.to)
  const upNext = futureItems(upcoming.data ?? [], now).slice(0, UP_NEXT_LIMIT)
  const streak = useProgressSummary('week').data?.study.streak
  const streakCard = streak && <StreakCard streak={streak} />
  const upNextCard = <UpNextCard items={upNext} now={now} />

  if (collapsed) {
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
      </>
    )
  }
  return (
    <div className="home-rail">
      {streakCard}
      {upNextCard}
      <TodayGoalRail />
    </div>
  )
}
