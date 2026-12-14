import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { GameBadge, GamificationOverview, Quest } from '../../api'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import '../practice/practice.css'
import { useGamificationOverview } from './hooks'
import { LevelBar } from './LevelBar'
import { Medal } from './Medal'
import { familyProgress, medalValue, TIER_NAMES, type Family, type FamilyProgress, type Tier } from './medals'
import { QuestArt, TrophyArt } from './QuestArt'
import { ACTIVITY_HUE, ACTIVITY_PATH, asMilestoneKey, asQuestKey, milestoneEmblem, milestoneTier, questActivity, type Activity } from './questKeys'
import './quests.css'

interface CardProps {
  activity: Activity
  title: string
  progress: number
  target: number
  done: boolean
  status: string
  reward: string
  to?: string
}

/** One quest as a row: picture, name with its progress line, and the XP it pays. */
function QuestRow({ activity, title, progress, target, done, status, reward, to }: CardProps) {
  return (
    <article className="quest-row" data-hue={ACTIVITY_HUE[activity]} data-done={done || undefined}>
      <span className="quest-row__icon">
        <QuestArt activity={activity} />
      </span>
      <div className="quest-row__body">
        <h3 className="quest-row__title">
          {to ? (
            <Link to={to} className="quest-row__link">
              {title}
            </Link>
          ) : (
            title
          )}
        </h3>
        <div className="quest-row__progress">
          <progress className="quest-bar" value={Math.min(progress, target)} max={Math.max(1, target)} aria-label={title} />
          <span>{status}</span>
        </div>
      </div>
      <span className="quest-row__reward">{reward}</span>
    </article>
  )
}

interface BadgeCardProps {
  hue: (typeof ACTIVITY_HUE)[Activity]
  art: ReactNode
  /** Greys the art until something is won. */
  locked: boolean
  title: string
  text?: string
  progress: number
  target: number
  done: boolean
  status: string
}

/** One achievement: what it takes next, a progress line and its medal. */
function BadgeCard({ hue, art, locked, title, text, progress, target, done, status }: BadgeCardProps) {
  return (
    <article className="badge-card" data-hue={hue} data-done={done || undefined}>
      <div className="badge-card__body">
        <h3 className="badge-card__title">{title}</h3>
        {text && <p className="badge-card__text">{text}</p>}
        <div className="quest-row__progress">
          <progress className="quest-bar" value={Math.min(progress, target)} max={Math.max(1, target)} aria-label={title} />
          <span>{status}</span>
        </div>
      </div>
      <span className="badge-card__art" data-locked={locked || undefined}>
        {art}
      </span>
    </article>
  )
}

const FAMILY_ACTIVITY: Record<Family, Activity> = {
  vocabulary: 'word', review: 'review', streak: 'streak', spelling: 'spelling', game: 'game', exam: 'exam', listening: 'spelling', reading: 'review', level: 'level',
}

/** A labelled group that starts with `limit` rows and opens on request. */
function Group<T>({ id, label, hint, items, limit, render }: { id: string; label: string; hint?: string; items: T[]; limit: number; render: (item: T) => ReactNode }) {
  const { t, formatNumber } = useT()
  const [open, setOpen] = useState(false)
  const shown = open ? items : items.slice(0, limit)
  return (
    <section className="practice-group" aria-labelledby={`quests-${id}-h`}>
      <div className="quest-group__head">
        <h2 id={`quests-${id}-h`} className="practice-group__label">
          {label}
        </h2>
        {hint && <p className="quest-group__hint">{hint}</p>}
      </div>
      <div className={`quest-list quest-list--${id}`}>{shown.map(render)}</div>
      {items.length > limit && (
        <Button variant="secondary" size="sm" className="quest-group__more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t('quests.showLess') : t('quests.showMore', { count: formatNumber(items.length - limit) })}
        </Button>
      )}
    </section>
  )
}

/** Unfinished first; the server's order otherwise. */
const unfinishedFirst = (quests: Quest[]) => [...quests].sort((a, b) => Number(a.completed) - Number(b.completed))

type Achievement = { family: FamilyProgress; milestone?: never } | { family?: never; milestone: GameBadge }

const ratio = (b: GameBadge) => (b.earned ? 1 : b.progress / Math.max(1, b.target))

/** One entry per medal family and per milestone: those with a medal first, then the closest to the next one. */
function achievementList(badges: GameBadge[]): Achievement[] {
  const entries = [
    ...familyProgress(badges).map((family) => ({ entry: { family } as Achievement, won: family.top !== null, near: ratio(family.next ?? family.tiers[0]) })),
    ...badges.filter((b) => b.family === null).map((milestone) => ({ entry: { milestone } as Achievement, won: milestone.earned, near: ratio(milestone) })),
  ]
  return entries.sort((a, b) => Number(b.won) - Number(a.won) || b.near - a.near).map((e) => e.entry)
}

function Content({ data }: { data: GamificationOverview }) {
  const { t, formatNumber, formatDate } = useT()
  const n = (value: number) => formatNumber(value)
  const earned = data.badges.filter((b) => b.earned).length
  const achievements = achievementList(data.badges)

  const questCard = (quest: Quest) => {
    const key = asQuestKey(quest.key)
    const activity = questActivity(quest.event)
    return (
      <QuestRow
        key={quest.key}
        activity={activity}
        title={key ? t(`quests.quest.${key}`) : t('quests.otherQuest')}
        progress={quest.progress}
        target={quest.target}
        done={quest.completed}
        status={quest.completed ? t('quests.done') : t('quests.progress', { progress: n(quest.progress), target: n(quest.target) })}
        reward={t('quests.reward', { xp: n(quest.xp) })}
        to={quest.completed ? undefined : ACTIVITY_PATH[activity]}
      />
    )
  }
  const earnedOn = (badge: GameBadge) =>
    badge.awarded_at ? t('quests.earnedOn', { date: formatDate(badge.awarded_at, { day: 'numeric', month: 'short', year: 'numeric' }) }) : t('quests.earned')

  /** The card holds the highest medal won and works toward the next; it upgrades when that one is earned. */
  const familyCard = ({ family, top, next, tiers }: FamilyProgress) => {
    const tier = (top?.tier ?? 1) as Tier
    const goal = next ?? tiers[tiers.length - 1]
    const value = (amount: number) => medalValue(family, amount, formatNumber)
    const name = t(`quests.family.${family}`)
    return (
      <BadgeCard
        key={family}
        hue={ACTIVITY_HUE[FAMILY_ACTIVITY[family]]}
        art={<Medal family={family} tier={tier} />}
        locked={!top}
        title={top ? t('quests.medalName', { family: name, tier: t(`quests.medalTier.${TIER_NAMES[tier - 1]}`) }) : name}
        text={t(`quests.goal.${family}`, { target: value(goal.target) })}
        progress={next ? next.progress : goal.target}
        target={goal.target}
        done={!next}
        status={next ? t('quests.progress', { progress: value(next.progress), target: value(next.target) }) : earnedOn(goal)}
      />
    )
  }
  const milestoneCard = (badge: GameBadge) => {
    const key = asMilestoneKey(badge.key)
    const emblem = milestoneEmblem(badge.key)
    return (
      <BadgeCard
        key={badge.key}
        hue={ACTIVITY_HUE[FAMILY_ACTIVITY[emblem]]}
        art={<Medal family={emblem} tier={milestoneTier(badge.key)} milestone />}
        locked={!badge.earned}
        title={key ? t(`quests.badge.${key}`) : t('quests.otherBadge')}
        text={key ? t(`quests.badgeText.${key}`) : undefined}
        progress={badge.earned ? badge.target : badge.progress}
        target={badge.target}
        done={badge.earned}
        status={badge.earned ? earnedOn(badge) : t('quests.progress', { progress: n(badge.progress), target: n(badge.target) })}
      />
    )
  }

  return (
    <>
      <header className="practice-banner">
        <TrophyArt className="practice-banner__art" />
        <h1 className="practice-banner__title">{t('quests.title')}</h1>
        <LevelBar info={data} className="quest-banner__level" />
        <ul className="quest-banner__stats">
          <li>{t('quests.activityToday', { xp: n(data.today.activity_xp) })}</li>
          <li>{t('quests.questToday', { xp: n(data.today.quest_xp) })}</li>
          <li>{t('quests.streak', { days: n(data.streak.current) })}</li>
        </ul>
      </header>
      <Group id="today" label={t('quests.today')} hint={t('quests.todayHint')} items={unfinishedFirst(data.quests.daily)} limit={4} render={questCard} />
      <Group id="week" label={t('quests.week')} hint={t('quests.weekHint')} items={unfinishedFirst(data.quests.weekly)} limit={3} render={questCard} />
      <Group
        id="badges"
        label={t('quests.badges')}
        hint={t('quests.badgeCount', { earned: n(earned), total: n(data.badges.length) })}
        items={achievements}
        limit={4}
        render={(item) => (item.family ? familyCard(item.family) : milestoneCard(item.milestone))}
      />
    </>
  )
}

/** `/dashboard/quests`: level, daily and weekly quests and achievements. */
export default function QuestsPage() {
  const { t } = useT()
  const query = useGamificationOverview()
  return (
    <div className="practice-page quests-page">
      <Seo title={t('quests.title')} noindex canonicalPath={false} />
      {query.isPending ? (
        <Skeleton variant="card" height={190} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : (
        <Content data={query.data} />
      )}
    </div>
  )
}
