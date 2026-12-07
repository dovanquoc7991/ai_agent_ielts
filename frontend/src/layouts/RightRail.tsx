import { useLocation } from 'react-router'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'
import { ThemeToggle } from '../theme'
import { ScheduleRail } from '../features/schedule/ScheduleRail'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { LibraryRail } from '../features/library/LibraryRail'
import { ProgressRail } from '../features/progress/ProgressRail'
import { HelpRail } from '../features/help/HelpRail'
import { MiniFooter } from './MiniFooter'

/** Right column of the signed-in shell: language, theme and the notification bell, then the page's own widgets. */
export function RightRail() {
  const { pathname } = useLocation()
  const pagePath = pathname.replace(/\/+$/, '')
  const isSchedulePage = pagePath === '/dashboard/schedule'
  // The exam summary and result pages share the Library rail (continue, new tests, activity).
  const isLibraryPage =
    pagePath === '/dashboard/library' || /^\/dashboard\/exams\/[^/]+$/.test(pagePath) || /^\/dashboard\/attempts\/[^/]+\/result$/.test(pagePath)
  const isProgressPage = pagePath === '/dashboard/progress'
  const isHelpPage = pagePath === '/dashboard/help'
  return (
    <aside className="dash__rail">
      <div className="dash__rail-top">
        <LanguageSwitcher />
        <ThemeToggle />
        <NotificationBell />
      </div>
      <div className="dash__rail-body">
        {isSchedulePage && <ScheduleRail />}
        {isLibraryPage && <LibraryRail />}
        {isProgressPage && <ProgressRail />}
        {isHelpPage && <HelpRail />}
      </div>
      <MiniFooter />
    </aside>
  )
}
