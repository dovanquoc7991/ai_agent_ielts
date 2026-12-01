import { useState } from 'react'
import type { AccountOverview, Entitlement } from '../../api'
import { StatusChip } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Emoji } from '../../components/ui/Emoji'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { relativeText } from '../../components/ui/RelativeTime'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { chipStatus, isExpiringSoon, isRunningLow } from '../account/entitlement'
import { useOverview } from '../account/hooks'
import { DonutChart } from './charts/DonutChart'
import { DashboardCard } from './DashboardCard'

/** Chip label per chipStatus() value. */
const STATUS_LABEL: Record<string, MessageKey> = {
  active: 'dashboardHome.package.status.active',
  expiring: 'dashboardHome.package.status.expiring',
  expired: 'dashboardHome.package.status.expired',
  exhausted: 'dashboardHome.package.status.exhausted',
  revoked: 'dashboardHome.package.status.revoked',
  suspended: 'dashboardHome.package.status.suspended',
  scheduled: 'dashboardHome.package.status.scheduled',
}

function TestsDonut({ active }: { active: Entitlement }) {
  const { t, formatNumber } = useT()
  if (active.unlimited_tests) {
    return (
      <DonutChart
        segments={[{ key: 'unlimited', value: 1, token: 'primary' }]}
        center={<span className="dh-donut__value dh-donut__value--word">{t('dashboardHome.package.unlimited')}</span>}
        summary={t('dashboardHome.package.summaryUnlimited')}
      />
    )
  }
  if (active.tests_remaining === null) return null
  const remaining = Math.max(0, active.tests_remaining)
  const total = active.tests_total
  const used = total !== null ? Math.max(0, total - remaining) : 0
  return (
    <DonutChart
      segments={[
        { key: 'remaining', value: remaining, token: 'primary' },
        { key: 'used', value: used, token: 'neutral-soft' },
      ]}
      center={
        <>
          <span className="dh-donut__value">
            {formatNumber(remaining)}
            {total !== null && <span className="dh-donut__of">/{formatNumber(total)}</span>}
          </span>
          <span className="dh-donut__label">{t('dashboardHome.package.testsLeft')}</span>
        </>
      }
      summary={
        total !== null
          ? t('dashboardHome.package.summary', { remaining: formatNumber(remaining), total: formatNumber(total) })
          : t('dashboardHome.package.summaryCount', { remaining: formatNumber(remaining) })
      }
    />
  )
}

function ActivePackage({ overview, active }: { overview: AccountOverview; active: Entitlement }) {
  const { t, formatDate, locale } = useT()
  const [now] = useState(() => Date.now())
  const more = overview.active_packages_count - 1
  const status = chipStatus(active, now)
  const statusKey: MessageKey | undefined = STATUS_LABEL[status.toLowerCase()]
  return (
    <div className="dh-pkg">
      <TestsDonut active={active} />
      <div className="dh-pkg__info">
        <div className="dh-pkg__head">
          <h3 className="dh-pkg__name">{active.package_name}</h3>
          <StatusChip kind="entitlement" status={status} label={statusKey ? t(statusKey) : undefined} />
        </div>
        <p className="dh-muted">
          {active.expires_at
            ? t('dashboardHome.package.expires', {
                date: formatDate(active.expires_at),
                relative: relativeText(active.expires_at, now, locale),
              })
            : t('dashboardHome.package.noExpiry')}
        </p>
        {more > 0 && (
          <p>
            <Button variant="link" to="/dashboard/packages">
              {more === 1
                ? t('dashboardHome.package.moreActiveOne')
                : t('dashboardHome.package.moreActive', { count: more })}
            </Button>
          </p>
        )}
        <div className="dh-actions">
          <Button variant="secondary" size="sm" to="/dashboard/packages">
            {t('dashboardHome.package.view')}
          </Button>
          {(isRunningLow(active) || isExpiringSoon(active)) && (
            <Button size="sm" to="/packages">
              {t('dashboardHome.package.renew')}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

/** The only block on real data: the active package from GET /account/overview. */
export function PackageBlock() {
  const { t } = useT()
  const query = useOverview()
  const overview = query.data
  const active = overview?.active_package ?? null

  let body
  if (query.isError) {
    body = (
      <ErrorState
        variant="inline"
        title={t('dashboardHome.package.loadError')}
        message={t('dashboardHome.package.loadErrorText')}
        retryLabel={t('common.tryAgain')}
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    )
  } else if (query.isPending || !overview) {
    body = (
      <div className="dh-pkg" aria-busy="true">
        <Skeleton variant="avatar" width={148} height={148} />
        <Skeleton variant="text" lines={3} className="dh-pkg__info" />
      </div>
    )
  } else if (!active) {
    body = (
      <EmptyState
        size="sm"
        align="start"
        icon={<Emoji name="package" size={28} />}
        title={t('dashboardHome.package.emptyTitle')}
        description={t('dashboardHome.package.emptyText')}
        headingLevel={3}
        action={<Button to="/packages">{t('dashboardHome.package.browse')}</Button>}
      />
    )
  } else {
    body = <ActivePackage overview={overview} active={active} />
  }

  return (
    <DashboardCard id="package" emoji="gem-stone" title={t('dashboardHome.package.title')}>
      {body}
    </DashboardCard>
  )
}
