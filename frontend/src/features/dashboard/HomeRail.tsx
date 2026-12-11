import { useMemo, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { RailDockItem } from '../../layouts/RailDockItem'
import { useT } from '../../i18n/i18nContext'
import { TodayGoalRail } from '../goals/TodayGoalRail'
import { UpNextCard } from '../schedule/ScheduleRail'
import { futureItems, lookahead, UP_NEXT_LIMIT } from '../schedule/scheduleData'
import { useScheduleItems } from '../schedule/useSchedule'
import './home-rail.css'

/**
 * Right rail of the learner home: "Up next" (the Schedule rail card) and today's goal (with the last 7 days).
 * The streak lives in the rail header.
 */
export function HomeRail({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useT()
  // The moment the rail opened: "Up next" is measured from it, as on the Schedule rail.
  const [now] = useState(() => Date.now())
  const ahead = useMemo(() => lookahead(now), [now])
  const upcoming = useScheduleItems(ahead.from, ahead.to)
  const upNext = futureItems(upcoming.data ?? [], now).slice(0, UP_NEXT_LIMIT)
  const upNextCard = <UpNextCard items={upNext} now={now} />

  if (collapsed) {
    return (
      <>
        <RailDockItem label={t('schedulePage.upNext.title')} icon={<CalendarClock size={20} />} count={upNext.length}>
          {upNextCard}
        </RailDockItem>
        <TodayGoalRail collapsed />
      </>
    )
  }
  return (
    <div className="home-rail">
      {upNextCard}
      <TodayGoalRail />
    </div>
  )
}
