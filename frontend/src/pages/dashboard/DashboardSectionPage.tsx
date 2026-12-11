import { useLocation } from 'react-router'
import { Alert } from '../../components/ui/Alert'
import { EmptyState } from '../../components/ui/EmptyState'
import { useDashboard } from '../../layouts/dashboardContext'
import { Seo } from '../../seo'
import '../pages.css'

/** Stub for every dashboard section; the title comes from the matching nav item. */
export default function DashboardSectionPage() {
  const { pathname } = useLocation()
  const { navItems } = useDashboard()
  const current = navItems.find((i) => i.to === pathname.replace(/\/+$/, ''))
  const title = current?.label ?? 'Dashboard'
  return (
    <div className="stack">
      <Seo title={title} noindex canonicalPath={false} />
      <h1>{title}</h1>
      <Alert tone="info">Sign-in is not available yet. This area is a preview of the dashboard layout.</Alert>
      <EmptyState art="soon" title="Nothing here yet" description="This section is coming soon." headingLevel={2} />
    </div>
  )
}
