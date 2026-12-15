import { PanelRight } from 'lucide-react'
import { useLocation } from 'react-router'
import { useT } from '../i18n/i18nContext'
import { ScheduleRail } from '../features/schedule/ScheduleRail'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { LibraryRail } from '../features/library/LibraryRail'
import { ProgressRail } from '../features/progress/ProgressRail'
import { HelpRail } from '../features/help/HelpRail'
import { LeaderboardMiniRail } from '../features/leaderboard/LeaderboardMiniRail'
import { LeaderboardRail } from '../features/leaderboard/LeaderboardRail'
import { SettingsRail } from '../features/settings/SettingsRail'
import { OngoingCard } from '../features/schedule/OngoingCard'
import { HomeRail } from '../features/dashboard/HomeRail'
import { PracticeRail } from '../features/practice/PracticeRail'
import { useDashboard } from './dashboardContext'
import { HeartBalance, StreakHeaderItem } from './HeaderStats'
import { MiniFooter } from './MiniFooter'
import './rail-cards.css'

interface RightRailProps {
  /** Slim bar: header controls, one dock entry per page widget, and a compact footer. */
  collapsed: boolean
  /** Absent where the rail cannot be expanded (below 1280px). */
  onToggle?: () => void
}

/**
 * Right column of the signed-in shell: header controls, then (learners only) "Happening now" and the page's widgets.
 * The streak stays in the header; collapsed page widgets become icon entries with a popover each.
 */
export function RightRail({ collapsed, onToggle }: RightRailProps) {
  const { t } = useT()
  const { variant } = useDashboard()
  const { pathname } = useLocation()
  const pagePath = pathname.replace(/\/+$/, '')
  const isHomePage = variant === 'customer' && pagePath === '/dashboard'
  const isSchedulePage = pagePath === '/dashboard/schedule'
  // The exam summary and result pages share the Library rail (continue, new tests, activity).
  const isLibraryPage =
    pagePath === '/dashboard/library' || /^\/dashboard\/exams\/[^/]+$/.test(pagePath) || /^\/dashboard\/attempts\/[^/]+\/result$/.test(pagePath)
  const isProgressPage = pagePath === '/dashboard/progress'
  const isHelpPage = pagePath === '/dashboard/help'
  const isLeaderboardPage = variant === 'customer' && pagePath === '/dashboard/leaderboard'
  const isQuestsPage = variant === 'customer' && pagePath === '/dashboard/quests'
  const isSettingsPage = variant === 'customer' && pagePath === '/dashboard/settings'
  const isPracticePage = variant === 'customer' && /^\/dashboard\/practice(\/|$)/.test(pagePath)
  return (
    <aside id="dash-rail" className="dash__rail">
      <div className="dash__rail-top">
        {onToggle && (
          <button
            type="button"
            className="dash__toggle dash__rail-toggle"
            aria-label={t(collapsed ? 'nav.expandRail' : 'nav.collapseRail')}
            title={t(collapsed ? 'nav.expandRail' : 'nav.collapseRail')}
            aria-expanded={!collapsed}
            aria-controls="dash-rail"
            onClick={onToggle}
          >
            <PanelRight size={18} aria-hidden="true" />
          </button>
        )}
        {variant === 'customer' && <StreakHeaderItem collapsed={collapsed} />}
        {variant === 'customer' && <HeartBalance />}
        <NotificationBell />
      </div>
      {collapsed ? (
        <>
          <div className="dash__rail-dock">
            {variant === 'customer' && <OngoingCard collapsed />}
            {isHomePage && <HomeRail collapsed />}
            {isSchedulePage && <ScheduleRail collapsed />}
            {isLibraryPage && <LibraryRail collapsed />}
            {isProgressPage && <ProgressRail collapsed />}
            {isLeaderboardPage && <LeaderboardRail collapsed />}
            {isQuestsPage && <LeaderboardMiniRail collapsed />}
            {isSettingsPage && <SettingsRail collapsed />}
            {isPracticePage && <PracticeRail path={pagePath} collapsed />}
          </div>
          <MiniFooter compact landmark={onToggle !== undefined} />
        </>
      ) : (
        <>
          <div className="dash__rail-body">
            {variant === 'customer' && <OngoingCard />}
            {isHomePage && <HomeRail />}
            {isSchedulePage && <ScheduleRail />}
            {isLibraryPage && <LibraryRail />}
            {isProgressPage && <ProgressRail />}
            {isLeaderboardPage && <LeaderboardRail />}
            {isQuestsPage && <LeaderboardMiniRail />}
            {isHelpPage && <HelpRail />}
            {isSettingsPage && <SettingsRail />}
            {isPracticePage && <PracticeRail path={pagePath} />}
          </div>
          <MiniFooter />
        </>
      )}
    </aside>
  )
}
