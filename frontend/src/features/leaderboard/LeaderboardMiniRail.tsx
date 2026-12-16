import { useState } from 'react'
import { Trophy } from 'lucide-react'
import { Link } from 'react-router'
import type { Leaderboard, LeaderboardEntry } from '../../api'
import { cx } from '../../components/ui/cx'
import { TabPanel, Tabs } from '../../components/ui/Tabs'
import { useT } from '../../i18n/i18nContext'
import { RailDockItem } from '../../layouts/RailDockItem'
import { useAuth } from '../auth/authContext'
import { UserAvatar } from '../quests/UserAvatar'
import { RailCard } from '../schedule/RailCard'
import { useLeaderboard } from './hooks'
import { toneOf, useEntryName } from './entry'
import { EntryAvatar, RankChange } from './parts'
import { RankMedal } from './RankMedal'
import { DayIcon, WeekIcon } from './TabIcons'
import './leaderboard.css'

const TOP = 5

function Place({ rank, change }: { rank: number | null; change?: number | null }) {
  const { t, formatNumber } = useT()
  return (
    <span className="lb-pos">
      {rank !== null && rank <= 3 ? (
        <RankMedal rank={rank} mini />
      ) : (
        <span>
          <span className="visually-hidden">{t('leaderboard.rank')} </span>
          {rank === null ? '-' : formatNumber(rank)}
        </span>
      )}
      {rank !== null && change !== undefined && <RankChange change={change} />}
    </span>
  )
}

/** The caller's row when they are below the places shown, or not ranked yet. */
function OwnRow({ me, entry }: { me: Leaderboard['me']; entry?: LeaderboardEntry }) {
  const { t, formatNumber } = useT()
  const { user } = useAuth()
  const name = useEntryName()
  return (
    <li className="lb-mini__row lb-mini__row--apart is-me" data-tone="me">
      <Place rank={me.rank} change={me.rank_change} />
      {entry ? <EntryAvatar entry={entry} size={32} /> : <span className="lb-avatar"><UserAvatar name={user?.nickname ?? undefined} size={32} /></span>}
      <span className="lb-name">{entry ? name(entry) : user?.nickname || t('leaderboard.anonymous')}</span>
      <span className="lb-xp">{t('leaderboard.xp', { xp: formatNumber(me.xp) })}</span>
    </li>
  )
}

/** Today's and this week's boards in small, for the right rail of other pages. */
export function LeaderboardMiniRail({ collapsed = false }: { collapsed?: boolean }) {
  const { t, formatNumber } = useT()
  const name = useEntryName()
  const [period, setPeriod] = useState<'day' | 'week'>('week')
  const day = useLeaderboard('day').data
  const week = useLeaderboard('week').data
  // Nobody today means an empty tab; nobody all week means no card.
  if (!week || week.entries.length === 0) return null
  const title = t('leaderboard.mini.title')
  const data = period === 'day' ? day : week
  const top = data?.entries.slice(0, TOP) ?? []
  const card = (
    <RailCard id="lb-mini-h" variant="leaderboard" title={title}>
      <div className="lb-mini-tabs">
        <Tabs
          idPrefix="lb-mini"
          ariaLabel={title}
          value={period}
          onChange={(id) => setPeriod(id === 'day' ? 'day' : 'week')}
          tabs={[
            { id: 'day', label: t('leaderboard.tabs.day'), icon: <DayIcon /> },
            { id: 'week', label: t('leaderboard.tabs.week'), icon: <WeekIcon /> },
          ]}
        />
      </div>
      <TabPanel idPrefix="lb-mini" id={period}>
        {data && top.length > 0 ? (
          <ol className="lb-mini" aria-labelledby="lb-mini-h">
            {top.map((entry) => (
              <li key={entry.key} className={cx('lb-mini__row', entry.is_me && 'is-me')} data-tone={toneOf(entry)}>
                <Place rank={entry.rank} change={entry.rank_change} />
                <EntryAvatar entry={entry} size={32} />
                <span className="lb-name">
                  {name(entry)}
                  {entry.is_me && <span className="visually-hidden">({t('leaderboard.you')})</span>}
                </span>
                <span className="lb-xp">{t('leaderboard.xp', { xp: formatNumber(entry.xp) })}</span>
              </li>
            ))}
            {!top.some((entry) => entry.is_me) && <OwnRow me={data.me} entry={data.entries.find((entry) => entry.is_me)} />}
          </ol>
        ) : (
          <p className="lb-muted">{data ? t('leaderboard.mini.empty') : '…'}</p>
        )}
      </TabPanel>
      <Link className="lb-mini__more" to="/dashboard/leaderboard">
        {t('leaderboard.mini.more')}
      </Link>
    </RailCard>
  )
  if (!collapsed) return card
  return (
    <RailDockItem label={title} icon={<Trophy size={20} />}>
      {card}
    </RailDockItem>
  )
}
