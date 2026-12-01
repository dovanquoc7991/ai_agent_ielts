import { useLocation } from 'react-router'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'
import { ThemeToggle } from '../theme'
import { LibraryRail } from '../features/library/LibraryRail'
import { MiniFooter } from './MiniFooter'

/** Right column of the signed-in shell; the library widgets are exclusive to the Library page. */
export function RightRail() {
  const { pathname } = useLocation()
  const isLibraryPage = pathname.replace(/\/+$/, '') === '/dashboard/library'
  return (
    <aside className="dash__rail">
      <div className="dash__rail-top">
        <LanguageSwitcher />
        <ThemeToggle />
      </div>
      <div className="dash__rail-body">
        {isLibraryPage && <LibraryRail />}
      </div>
      <MiniFooter />
    </aside>
  )
}
