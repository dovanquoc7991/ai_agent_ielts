import { useSearchParams } from 'react-router'
import type { Entitlement } from '../../api'
import { StatusChip } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { Meter } from '../../components/ui/Meter'
import { RelativeTime } from '../../components/ui/RelativeTime'
import { Skeleton } from '../../components/ui/Skeleton'
import { TabPanel, Tabs } from '../../components/ui/Tabs'
import { chipStatus } from '../../features/account/entitlement'
import { useAccountPackages } from '../../features/account/hooks'
import { Seo } from '../../seo'
import '../pages.css'
import '../../features/account/account.css'

type Tab = 'active' | 'expired'
const PREFIX = 'pkgs'

function EntitlementCard({ item, tab }: { item: Entitlement; tab: Tab }) {
  const headingId = `ent-${item.id}`
  const queued = item.state === 'SCHEDULED'
  const exhausted = item.state === 'EXHAUSTED'
  return (
    <Card as="article" aria-labelledby={headingId} padding="lg">
      <div className="pkgcard">
        <div className="pkgcard__head">
          <h2 id={headingId}>{item.package_name}</h2>
          <StatusChip kind="entitlement" status={chipStatus(item)} />
        </div>
        <Meter
          remaining={exhausted ? 0 : item.tests_remaining}
          total={item.tests_total}
          unlimited={item.unlimited_tests}
          size="sm"
        />
        <dl className="pkgcard__dl">
          {queued ? (
            <>
              {item.starts_at && (
                <div>
                  <dt>Starts</dt>
                  <dd>
                    <RelativeTime iso={item.starts_at} showRelative />
                  </dd>
                </div>
              )}
              <div>
                <dt>Status</dt>
                <dd>Starts when your current package ends</dd>
              </div>
            </>
          ) : (
            <>
              <div>
                <dt>Activated</dt>
                <dd>{item.starts_at ? <RelativeTime iso={item.starts_at} /> : '--'}</dd>
              </div>
              <div>
                <dt>{item.state === 'ACTIVE' || item.state === 'SUSPENDED' ? 'Expires' : 'Ended'}</dt>
                <dd>
                  {item.expires_at ? (
                    <RelativeTime iso={item.expires_at} showRelative />
                  ) : (
                    'No expiry'
                  )}
                </dd>
              </div>
            </>
          )}
        </dl>
        <div className="pkgcard__actions">
          {tab === 'active' ? (
            <Button variant="ghost" size="sm" to="/packages">
              Buy more
            </Button>
          ) : (
            <Button variant="secondary" size="sm" to="/packages">
              Browse packages
            </Button>
          )}
        </div>
      </div>
    </Card>
  )
}

function List({ tab }: { tab: Tab }) {
  const query = useAccountPackages(tab)
  if (query.isPending) {
    return (
      <div className="pkg-cards" aria-busy="true">
        <Skeleton variant="card" height={200} />
        <Skeleton variant="card" height={200} />
      </div>
    )
  }
  if (query.isError) {
    return <ErrorState variant="inline" retrying={query.isFetching} onRetry={() => void query.refetch()} />
  }
  if (query.data.length === 0) {
    return tab === 'active' ? (
      <EmptyState
        title="You don't have an active package"
        description="Choose a package to start practicing."
        action={<Button to="/packages">Browse packages</Button>}
      />
    ) : (
      <EmptyState title="No expired packages" description="Packages that have ended will appear here." />
    )
  }
  return (
    <ul className="pkg-cards" role="list">
      {query.data.map((item) => (
        <li key={item.id}>
          <EntitlementCard item={item} tab={tab} />
        </li>
      ))}
    </ul>
  )
}

export default function MyPackagesPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'expired' ? 'expired' : 'active'
  // Both lists load so the tab labels can show counts (React Query dedupes with the panel).
  const active = useAccountPackages('active')
  const expired = useAccountPackages('expired')

  const setTab = (id: string) =>
    setParams(id === 'expired' ? { tab: 'expired' } : {}, { replace: true })

  return (
    <div className="stack">
      <Seo title="My packages" noindex canonicalPath={false} />
      <div className="acct-head">
        <h1>My packages</h1>
      </div>
      <Tabs
        ariaLabel="Package status"
        idPrefix={PREFIX}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'active', label: 'Active', count: active.data?.length },
          { id: 'expired', label: 'Expired', count: expired.data?.length },
        ]}
      />
      <TabPanel idPrefix={PREFIX} id={tab}>
        <List tab={tab} />
      </TabPanel>
    </div>
  )
}
