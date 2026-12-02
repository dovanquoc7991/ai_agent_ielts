import { Bell } from 'lucide-react'
import { useLocation } from 'react-router'
import { Button } from '../components/ui/Button'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'
import { useT } from '../i18n/i18nContext'
import { ThemeToggle } from '../theme'
import { ScheduleRail } from '../features/schedule/ScheduleRail'
import { createSampleSchedule } from '../features/schedule/scheduleData'
import { LibraryRail } from '../features/library/LibraryRail'
import { ProgressRail } from '../features/progress/ProgressRail'
import { HelpRail } from '../features/help/HelpRail'
import { MiniFooter } from './MiniFooter'

/** Right column of the signed-in shell; page-specific widgets stay exclusive to their own pages. */
export function RightRail() {
  const { t } = useT()
  const { pathname } = useLocation()
  const pagePath = pathname.replace(/\/+$/, '')
  const isSchedulePage = pagePath === '/dashboard/schedule'
  const isLibraryPage = pagePath === '/dashboard/library'
  const isProgressPage = pagePath === '/dashboard/progress'
  const isHelpPage = pagePath === '/dashboard/help'
  const scheduleEvents = isSchedulePage ? createSampleSchedule().fixedEvents : []
  return (
    <aside className="dash__rail">
      <div className="dash__rail-top">
        <LanguageSwitcher />
        <ThemeToggle />
        {isSchedulePage && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            iconOnly
            className="schedule-notifications-button"
            aria-label={t('schedulePage.notifications.jump')}
            onClick={() => document.getElementById('schedule-notifications')?.scrollIntoView({ behavior: 'smooth' })}
          >
            <Bell size={18} aria-hidden="true" />
          </Button>
        )}
      </div>
      <div className="dash__rail-body">
        {isSchedulePage && <ScheduleRail events={scheduleEvents} />}
        {isLibraryPage && <LibraryRail />}
        {isProgressPage && <ProgressRail />}
        {isHelpPage && <HelpRail />}
      </div>
      <MiniFooter />
    </aside>
  )
}
