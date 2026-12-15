import type { LeaderboardPeriod } from '../../api'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useMediaQuery } from '../../components/ui/useMediaQuery'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { useLastWeek, useLeaderboard } from './hooks'
import { Countdown, EntryList, Podium } from './parts'
import { YouCard } from './YouCard'

/** The top three of the last closed week. A nicety under the board: nothing shows until it has entries. */
function LastWeekWinners() {
  const { t, formatDate } = useT()
  const data = useLastWeek().data
  if (!data || data.entries.length === 0) return null
  // Noon keeps a YYYY-MM-DD date on the same calendar day in every browser time zone.
  const day = (date: string) => formatDate(`${date}T12:00:00`, { day: 'numeric', month: 'short' })
  return (
    <section className="lb-card" aria-labelledby="lb-last-week-h">
      <h2 id="lb-last-week-h" className="lb-heading">
        {t('leaderboard.lastWeek')}
      </h2>
      {data.week_start && data.week_end && (
        <p className="lb-muted">
          {day(data.week_start)} – {day(data.week_end)}
        </p>
      )}
      <EntryList entries={data.entries} label={t('leaderboard.lastWeek')} />
    </section>
  )
}

export function Board({ period }: { period: LeaderboardPeriod }) {
  const { t } = useT()
  // From this width the right rail can be expanded and shows the learner's own standing.
  const hasRail = useMediaQuery('(min-width: 1280px)')
  const query = useLeaderboard(period)

  if (query.isPending) return <Skeleton variant="card" height={320} />
  if (query.isError) return <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />

  const data = query.data
  // A podium only makes sense with someone below it: up to three learners read as a plain list.
  const podium = data.entries.length > 3
  const rest = podium ? data.entries.slice(3) : data.entries
  return (
    <div className="lb-stack">
      {data.ends_at && <Countdown endsAt={data.ends_at} onEnd={query.refetch} />}
      {data.entries.length === 0 ? (
        <EmptyState art="podium" title={t('leaderboard.empty.title')} description={t('leaderboard.empty.description')} />
      ) : (
        <>
          {podium && <Podium entries={data.entries.slice(0, 3)} />}
          <EntryList entries={rest} label={t(podium ? 'leaderboard.others' : 'leaderboard.ranking')} />
        </>
      )}
      {!hasRail && data.entries.length > 0 && <YouCard me={data.me} />}
      {period === 'week' && <LastWeekWinners />}
    </div>
  )
}
