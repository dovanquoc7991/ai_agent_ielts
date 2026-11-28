import type { ReactNode } from 'react'
import { Ruler } from 'lucide-react'
import { StatusChip } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { DataTable } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { Meter } from '../../components/ui/Meter'
import { RelativeTime, relativeText } from '../../components/ui/RelativeTime'
import { Skeleton } from '../../components/ui/Skeleton'
import { paymentColumns } from '../../features/account/columns'
import { chipStatus, isExpiringSoon, isRunningLow } from '../../features/account/entitlement'
import { useOverview } from '../../features/account/hooks'
import { useAuth } from '../../features/auth/authContext'
import { firstName } from '../../layouts/UserMenu'
import { Seo } from '../../seo'
import '../pages.css'
import '../../features/account/account.css'

function Stat({
  label,
  value,
  hint,
  valueLabel,
}: {
  label: string
  value: ReactNode
  hint?: string
  valueLabel?: string
}) {
  return (
    <div className="stat">
      <p className="stat__label">{label}</p>
      <p className="stat__value" aria-label={valueLabel}>
        {value}
      </p>
      {hint && <p className="stat__hint">{hint}</p>}
    </div>
  )
}

export default function OverviewPage() {
  const { user } = useAuth()
  const query = useOverview()
  const overview = query.data
  const name = user ? firstName(user.name) : ''
  const heading = name ? `Welcome back, ${name}` : 'Welcome back'
  const active = overview?.active_package ?? null

  return (
    <div className="stack">
      <Seo title="Overview" noindex canonicalPath={false} />
      <div className="acct-head">
        <h1>{heading}</h1>
      </div>

      {query.isError ? (
        <ErrorState
          variant="inline"
          title="We couldn't load your overview"
          retrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      ) : query.isPending || !overview ? (
        <div className="ov-grid" aria-busy="true">
          <div className="ov-grid__main">
            <Skeleton variant="card" height={180} />
          </div>
          <div className="ov-grid__side">
            <div className="ov-stats">
              <Skeleton variant="stat" />
              <Skeleton variant="stat" />
              <Skeleton variant="stat" />
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="ov-grid">
            <div className="ov-grid__main">
              <Card variant={active?.state === 'ACTIVE' ? 'featured' : 'default'} padding="lg">
                <div className="pkgcard">
                  <p className="pkgcard__eyebrow">Active package</p>
                  {active ? (
                    <>
                      <div className="pkgcard__head">
                        <h2>{active.package_name}</h2>
                        <StatusChip kind="entitlement" status={chipStatus(active)} />
                      </div>
                      <Meter
                        remaining={active.tests_remaining}
                        total={active.tests_total}
                        unlimited={active.unlimited_tests}
                      />
                      <p>
                        {active.expires_at ? (
                          <>
                            Expires <RelativeTime iso={active.expires_at} showRelative />
                          </>
                        ) : (
                          'No expiry'
                        )}
                      </p>
                      {overview.active_packages_count > 1 && (
                        <p>
                          <Button variant="link" to="/dashboard/packages">
                            +{overview.active_packages_count - 1} more active packages
                          </Button>
                        </p>
                      )}
                      <div className="pkgcard__actions">
                        <Button variant="secondary" to="/dashboard/packages">
                          View my packages
                        </Button>
                        {(isRunningLow(active) || isExpiringSoon(active)) && <Button to="/packages">Buy more</Button>}
                      </div>
                    </>
                  ) : (
                    <EmptyState
                      size="sm"
                      align="start"
                      icon={<Ruler size={28} />}
                      title="You don't have an active package"
                      description="Choose a package to start practicing."
                      headingLevel={3}
                      action={<Button to="/packages">Browse packages</Button>}
                    />
                  )}
                </div>
              </Card>
            </div>
            <div className="ov-grid__side">
              <div className="ov-stats">
                <Stat
                  label="Remaining tests"
                  value={overview.tests_remaining.has_unlimited ? 'Unlimited' : String(overview.tests_remaining.limited)}
                  hint={overview.active_packages_count === 0 ? 'No active package' : undefined}
                />
                {overview.nearest_expiry ? (
                  <Stat
                    label="Next expiry"
                    value={<RelativeTime iso={overview.nearest_expiry} />}
                    hint={relativeText(overview.nearest_expiry)}
                  />
                ) : (
                  <Stat label="Next expiry" value="--" valueLabel="No data" hint="No active package" />
                )}
                <Stat label="Total orders" value={String(overview.total_orders)} />
              </div>
            </div>
          </div>

          <section aria-labelledby="recent-heading" className="stack">
            <div className="acct-section-head">
              <h2 id="recent-heading">Recent transactions</h2>
              {overview.recent_transactions.length > 0 && (
                <Button variant="link" to="/dashboard/payments">
                  View all
                </Button>
              )}
            </div>
            {overview.recent_transactions.some((t) => t.status.toUpperCase() === 'PENDING' && t.provider === 'manual') && (
              <p className="muted">Bank transfer payments stay pending until we confirm them.</p>
            )}
            <DataTable
              caption="Recent transactions"
              columns={paymentColumns()}
              rows={overview.recent_transactions}
              rowKey={(p) => p.id}
              emptyState={
                <EmptyState
                  size="sm"
                  title="No payments yet"
                  description="Payments for your orders will appear here."
                  headingLevel={3}
                />
              }
            />
          </section>
        </>
      )}
    </div>
  )
}
