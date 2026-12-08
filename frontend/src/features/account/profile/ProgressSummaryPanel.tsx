import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Award, ChevronRight, Clock, Flame, NotebookPen } from 'lucide-react'
import { ErrorState } from '../../../components/ui/ErrorState'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import { useAuth } from '../../auth/authContext'
import { bandText } from '../../dashboard/format'
import { formatDuration } from '../../library/libraryUtils'
import { useProgressSummary } from '../../progress/useProgressSummary'

type Tone = 'info' | 'success' | 'warning' | 'coral'

/** "Your progress" in the profile: four all-time numbers and a link to the Progress page (admins too). */
export function ProgressSummaryPanel({ headingLevel }: { headingLevel: 2 | 3 }) {
  const { user } = useAuth()
  if (!user) return null
  return <ProgressTiles headingLevel={headingLevel} />
}

function ProgressTiles({ headingLevel }: { headingLevel: 2 | 3 }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const { t } = useT()
  const query = useProgressSummary('all')
  const data = query.data
  const empty = data && data.tests_taken.count === 0 && data.study.total_seconds === 0 && !data.latest_band

  let body: ReactNode
  if (query.isPending) {
    body = (
      <div className="profile-tiles" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} variant="rect" height={88} />
        ))}
      </div>
    )
  } else if (query.isError || !data) {
    body = <ErrorState variant="inline" retrying={query.isFetching} onRetry={() => void query.refetch()} />
  } else if (empty) {
    body = <p className="profile-progress__empty">{t('profile.progress.empty')}</p>
  } else {
    const tiles: { key: string; tone: Tone; icon: ReactNode; value: string; label: string }[] = [
      { key: 'tests', tone: 'info', icon: <NotebookPen size={18} />, value: String(data.tests_taken.count), label: t('profile.progress.tests') },
      {
        key: 'band',
        tone: 'success',
        icon: <Award size={18} />,
        value: data.latest_band ? bandText(data.latest_band.band) : t('profile.progress.noBand'),
        label: t('profile.progress.band'),
      },
      {
        key: 'streak',
        tone: 'warning',
        icon: <Flame size={18} fill="currentColor" />,
        value: String(data.study.streak.current),
        label: t('profile.progress.streak'),
      },
      {
        key: 'time',
        tone: 'coral',
        icon: <Clock size={18} />,
        value: formatDuration(Math.round(data.study.total_seconds / 60), t),
        label: t('profile.progress.time'),
      },
    ]
    body = (
      <ul className="profile-tiles" role="list">
        {tiles.map((tile) => (
          <li key={tile.key} className={`profile-tile profile-tile--${tile.tone}`}>
            <span className="profile-tile__icon" aria-hidden="true">
              {tile.icon}
            </span>
            {/* Label first in reading order ("Tests taken 12"), value shown large. */}
            <span className="profile-tile__label">{tile.label}</span>
            <strong className="profile-tile__value">{tile.value}</strong>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <section className="profile-block" aria-labelledby="profile-progress-title">
      <div className="profile-block__head">
        <Heading id="profile-progress-title">{t('profile.progress.title')}</Heading>
        <Link to="/dashboard/progress" className="profile-link">
          {t('profile.progress.details')}
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
      {body}
    </section>
  )
}
