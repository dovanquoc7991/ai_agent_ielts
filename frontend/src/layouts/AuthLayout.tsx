import { Link, Outlet } from 'react-router'
import { useMediaQuery } from '../components/ui/useMediaQuery'
import { BandScaleArt } from '../features/home/BandScaleArt'
import { ThemeToggle } from '../theme'
import { Brand } from './Brand'
import { useSiteInfo } from './siteInfo'
import './auth.css'

/**
 * Minimal chrome for auth screens: brand and theme toggle, the form, and legal links. On wide
 * screens a decorative panel sits on the left; it is removed (not hidden) below 1024px.
 */
export function AuthLayout() {
  const wide = useMediaQuery('(min-width: 1024px)')
  const { tagline } = useSiteInfo()
  return (
    <div className="authl">
      {wide && (
        <aside className="authl__panel">
          <Brand />
          <div className="authl__art" aria-hidden="true">
            <BandScaleArt />
          </div>
          {tagline && <p className="authl__tagline">{tagline}</p>}
        </aside>
      )}
      <div className="authl__col">
        <header className="authl__bar">
          {!wide && <Brand />}
          <div className="authl__bar-right">
            <ThemeToggle variant="cycle" />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="authl__main">
          <Outlet />
          <p className="authl__legal">
            <Link to="/terms">Terms</Link>
            <Link to="/privacy">Privacy</Link>
          </p>
        </main>
      </div>
    </div>
  )
}
