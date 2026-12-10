import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getAdminOverview, type OverviewRange } from '../../api'
import { ErrorState } from '../../components/ui/ErrorState'
import { Select } from '../../components/ui/fields'
import { Skeleton } from '../../components/ui/Skeleton'
import { adminKeys } from '../../features/admin/keys'
import { AdminPageHeader, AdminSeo } from '../../features/admin/ui'

const RANGES: { value: OverviewRange; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
]

export default function AdminOverviewPage() {
  const [range, setRange] = useState<OverviewRange>('30d')
  const query = useQuery({
    queryKey: adminKeys.overview(range),
    queryFn: ({ signal }) => getAdminOverview(range, signal),
    staleTime: 30_000,
  })

  return (
    <div className="stack">
      <AdminSeo title="Overview" />
      <AdminPageHeader
        title="Overview"
        actions={<Select label="Period" options={RANGES} value={range} onChange={(e) => setRange(e.target.value as OverviewRange)} />}
      />
      {query.isError ? (
        <ErrorState variant="inline" title="We couldn't load the figures" onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : query.data ? (
        <section aria-label="Key figures">
          <ul className="adm-stats">
            <li className="stat" aria-label={`Users: ${query.data.users.total}`}>
              <p className="stat__label">Users</p>
              <p className="stat__value">{query.data.users.total}</p>
              <p className="stat__hint">{query.data.users.new_in_range} new in this period</p>
            </li>
          </ul>
        </section>
      ) : (
        <ul className="adm-stats" aria-busy="true">
          <li><Skeleton variant="stat" /></li>
        </ul>
      )}
    </div>
  )
}
