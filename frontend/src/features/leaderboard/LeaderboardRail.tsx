import { BookA, ChevronRight, FileCheck2, Gamepad2, Headphones } from 'lucide-react'
import { Link } from 'react-router'
import { useT } from '../../i18n/i18nContext'
import { RailDockItem } from '../../layouts/RailDockItem'
import { RailCard } from '../schedule/RailCard'
import { useLeaderboard } from './hooks'
import { RankMedal } from './RankMedal'
import { usePeriod } from './usePeriod'
import './leaderboard.css'

/** Ways to earn XP, each with its page. */
const TIPS = [
  { id: 'review', to: '/dashboard/practice/vocabulary', icon: BookA, tone: 'study' },
  { id: 'games', to: '/dashboard/practice/games', icon: Gamepad2, tone: 'course' },
  { id: 'spelling', to: '/dashboard/practice/spelling', icon: Headphones, tone: 'event' },
  { id: 'exam', to: '/dashboard/library', icon: FileCheck2, tone: 'exam' },
] as const

/** Right rail of the leaderboard: the learner's rank on the board on screen, then practice that earns XP. */
export function LeaderboardRail({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useT()
  const [period] = usePeriod()
  const data = useLeaderboard(period).data
  if (!data || data.entries.length === 0) return null
  const title = t('leaderboard.rail.title')
  const card = (
    <RailCard id="lb-rail-rank" variant="leaderboard" title={title}>
      <RankMedal rank={data.me.rank} />
      <h3 id="lb-rail-tips" className="lb-rail__tips-title">
        {t('leaderboard.rail.tipsTitle')}
      </h3>
      <ul className="schedule-rail-list" aria-labelledby="lb-rail-tips">
        {TIPS.map(({ id, to, icon: Icon, tone }) => (
          <li key={id}>
            <Link to={to} className="schedule-rail-tile lb-tip">
              <span className={`schedule-rail-tile__mark schedule-rail-mark--${tone}`} aria-hidden="true">
                <Icon size={18} />
              </span>
              <span className="schedule-rail-tile__copy">
                <strong>{t(`leaderboard.rail.tips.${id}.title`)}</strong>
                <span>{t(`leaderboard.rail.tips.${id}.note`)}</span>
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </RailCard>
  )
  if (!collapsed) return card
  return (
    <RailDockItem label={title} visual={<RankMedal rank={data.me.rank} mini />}>
      {card}
    </RailDockItem>
  )
}
