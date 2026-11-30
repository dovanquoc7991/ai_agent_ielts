import { LanguageSwitcher } from '../i18n/LanguageSwitcher'
import { ThemeToggle } from '../theme'
import { MiniFooter } from './MiniFooter'

/** Right column of the signed-in shell (>= 1280px): language and theme, a content slot, the mini footer. */
export function RightRail() {
  return (
    <aside className="dash__rail">
      <div className="dash__rail-top">
        <LanguageSwitcher />
        <ThemeToggle />
      </div>
      <div className="dash__rail-body">
        {/* Per-tab rail content (widgets for the current page) will be added here later. */}
      </div>
      <MiniFooter />
    </aside>
  )
}
