import { PanelRight } from 'lucide-react'
import { useLocation } from 'react-router'
import { useT } from '../i18n/i18nContext'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'
import { ThemeToggle } from '../theme'
import { ScheduleRail } from '../features/schedule/ScheduleRail'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { LibraryRail } from '../features/library/LibraryRail'
import { ProgressRail } from '../features/progress/ProgressRail'
import { HelpRail } from '../features/help/HelpRail'
import { SettingsRail } from '../features/settings/SettingsRail'
import { OngoingCard } from '../features/schedule/OngoingCard'
import { HomeRail } from '../features/dashboard/HomeRail'
import { useDashboard } from './dashboardContext'
import { MiniFooter } from './MiniFooter'
import './rail-cards.css'

interface RightRailProps {
  /** Slim bar: the toggle and the icon controls (stacked), then one dock entry per widget card; no mini footer. */
  collapsed: boolean
  onToggle: () => void
}

/**
 * Right column of the signed-in shell: the collapse toggle, language, theme and the notification bell, then (learners
 * only) "Happening now" and the page's own widgets. Collapsed, the widgets become icon entries with a popover each.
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
  const isSettingsPage = variant === 'customer' && pagePath === '/dashboard/settings'
  return (
    <aside id="dash-rail" className="dash__rail">
      <div className="dash__rail-top">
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
        <LanguageSwitcher />
        <ThemeToggle />
        <NotificationBell />
      </div>
      {collapsed ? (
        <div className="dash__rail-dock">
          {variant === 'customer' && <OngoingCard collapsed />}
          {isHomePage && <HomeRail collapsed />}
          {isSchedulePage && <ScheduleRail collapsed />}
          {isLibraryPage && <LibraryRail collapsed />}
          {isProgressPage && <ProgressRail collapsed />}
          {isSettingsPage && <SettingsRail collapsed />}
        </div>
      ) : (
        <>
          <div className="dash__rail-body">
            {variant === 'customer' && <OngoingCard />}
            {isHomePage && <HomeRail />}
            {isSchedulePage && <ScheduleRail />}
            {isLibraryPage && <LibraryRail />}
            {isProgressPage && <ProgressRail />}
            {isHelpPage && <HelpRail />}
            {isSettingsPage && <SettingsRail />}
          </div>
          <MiniFooter />
        </>
      )}
    </aside>
  )
}
