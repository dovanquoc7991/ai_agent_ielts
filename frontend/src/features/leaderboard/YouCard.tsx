import type { Leaderboard } from '../../api'
import { useT } from '../../i18n/i18nContext'
import { useAuth } from '../auth/authContext'
import { UserAvatar } from '../quests/UserAvatar'
import { RankChange } from './parts'
import './leaderboard.css'

/** The learner's own standing on the board on screen. */
export function YouCard({ me }: { me: Leaderboard['me'] }) {
  const { t, formatNumber } = useT()
  const { user } = useAuth()
  return (
    <section className="lb-you" aria-label={t('leaderboard.me.title')}>
      <span className="lb-pos">
        <span>
          <span className="visually-hidden">{t('leaderboard.rank')} </span>
          {me.rank === null ? '-' : formatNumber(me.rank)}
        </span>
        {me.rank !== null && <RankChange change={me.rank_change} />}
      </span>
      <UserAvatar name={user?.nickname ?? undefined} size={40} />
      <span className="lb-name">{user?.nickname || t('leaderboard.anonymous')}</span>
      <span className="lb-xp">{t('leaderboard.xp', { xp: formatNumber(me.xp) })}</span>
    </section>
  )
}
