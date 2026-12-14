import { useEffect } from 'react'
import { ArrowDown, ArrowUp, Minus } from 'lucide-react'
import type { LeaderboardEntry } from '../../api'
import { cx } from '../../components/ui/cx'
import { useT } from '../../i18n/i18nContext'
import { AuraAvatar } from '../quests/AuraAvatar'
import { useMinuteNow } from '../schedule/useSchedule'
import { RankMedal } from './RankMedal'
import { toneOf, useEntryName, type Ranked } from './entry'

/** Time left in the period; `onEnd` re-reads the board once it has run out. */
export function Countdown({ endsAt, onEnd }: { endsAt: string; onEnd: () => unknown }) {
  const { t } = useT()
  const now = useMinuteNow()
  const minutes = Math.ceil((Date.parse(endsAt) - now) / 60_000)
  const ended = minutes <= 0

  useEffect(() => {
    if (ended) void onEnd()
  }, [ended, endsAt, onEnd])

  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const time =
    days > 0
      ? t('leaderboard.time.days', { days, hours })
      : hours > 0
        ? t('leaderboard.time.hours', { hours, minutes: minutes % 60 })
        : t('leaderboard.time.minutes', { minutes })
  return <p className="lb-countdown">{ended ? t('leaderboard.ended') : t('leaderboard.endsIn', { time })}</p>
}

/** An arrow and a number, with the meaning spelled out for screen readers. */
export function RankChange({ change }: { change: number | null }) {
  const { t, formatNumber } = useT()
  if (change === null) return <span className="lb-change lb-change--new">{t('leaderboard.change.new')}</span>
  const Icon = change > 0 ? ArrowUp : change < 0 ? ArrowDown : Minus
  const places = formatNumber(Math.abs(change))
  return (
    <span className={cx('lb-change', change > 0 && 'lb-change--up', change < 0 && 'lb-change--down')}>
      <Icon size={12} aria-hidden="true" />
      {change !== 0 && <span aria-hidden="true">{places}</span>}
      <span className="visually-hidden">
        {change === 0 ? t('leaderboard.change.same') : t(change > 0 ? 'leaderboard.change.up' : 'leaderboard.change.down', { count: places })}
      </span>
    </span>
  )
}

function Name({ entry }: { entry: LeaderboardEntry }) {
  const { t, formatNumber } = useT()
  const name = useEntryName()
  return (
    <span className="lb-who">
      <span className="lb-name">
        {name(entry)}
        {entry.is_me && <span className="visually-hidden">({t('leaderboard.you')})</span>}
      </span>
      <span className="lb-level">{t('leaderboard.level', { level: formatNumber(entry.level) })}</span>
    </span>
  )
}

export function EntryAvatar({ entry, size }: { entry: LeaderboardEntry; size: 32 | 40 | 48 | 64 }) {
  return (
    // A fixed slot, so names line up whether or not there is an aura ring around the picture.
    <span className="lb-avatar" style={{ width: size + 14, height: size + 14 }}>
      <AuraAvatar
        tier={entry.aura_tier}
        name={entry.nickname ?? entry.code}
        imageUrl={entry.avatar_url}
        avatarId={entry.avatar_id}
        emoji={entry.avatar_emoji}
        size={size}
      />
    </span>
  )
}

/** The first three, read in rank order and drawn as 2-1-3. */
export function Podium({ entries }: { entries: Ranked[] }) {
  const { t, formatNumber } = useT()
  return (
    <ol className="lb-podium" aria-label={t('leaderboard.topThree')}>
      {entries.map((entry, i) => (
        <li key={entry.key} className={cx('lb-podium__card', `lb-podium__card--${i + 1}`, entry.is_me && 'is-me')} data-tone={toneOf(entry)}>
          <RankMedal rank={entry.rank} mini />
          <EntryAvatar entry={entry} size={i === 0 ? 64 : 48} />
          <Name entry={entry} />
          <span className="lb-xp">{t('leaderboard.xp', { xp: formatNumber(entry.xp) })}</span>
          {entry.rank_change !== undefined && <RankChange change={entry.rank_change} />}
        </li>
      ))}
    </ol>
  )
}

export function EntryList({ entries, label }: { entries: Ranked[]; label: string }) {
  const { t, formatNumber } = useT()
  return (
    <ol className="lb-list" aria-label={label}>
      {entries.map((entry) => {
        return (
          <li key={entry.key} className={cx('lb-row', entry.is_me && 'is-me')} data-tone={toneOf(entry)}>
            <span className="lb-pos">
              {/* Lists that start at the top (a small board, last week) give the first three a medal. */}
              {entry.rank <= 3 ? (
                <RankMedal rank={entry.rank} mini />
              ) : (
                <span>
                  <span className="visually-hidden">{t('leaderboard.rank')} </span>
                  {formatNumber(entry.rank)}
                </span>
              )}
              {entry.rank_change !== undefined && <RankChange change={entry.rank_change} />}
            </span>
            <EntryAvatar entry={entry} size={40} />
            <Name entry={entry} />
            <span className="lb-end">
              <span className="lb-xp">{t('leaderboard.xp', { xp: formatNumber(entry.xp) })}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
