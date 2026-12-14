import { ChevronRight, Library } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { Quest } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { AllTimeIcon } from '../leaderboard/TabIcons'
import { GameArt } from '../practice/PracticeArt'
import { useGamificationOverview } from '../quests/hooks'
import { QuestArt } from '../quests/QuestArt'
import { ACTIVITY_HUE, ACTIVITY_PATH, asQuestKey, questActivity } from '../quests/questKeys'
import { AllDoneArt } from './AllDoneArt'
import { ShuffleIcon } from './ShuffleIcon'
import './dashboard-home.css'

/** How many unfinished quests the card shows at once. */
const SHOWN = 3

/** Today's daily quests: the next unfinished ones; once all are done, a cheer and other things to try. */
export function TodayPlanCard() {
  const { t, formatNumber } = useT()
  const overview = useGamificationOverview()
  const quests = overview.data?.quests.daily
  const titleId = 'dh-today-title'
  const done = quests?.filter((quest) => quest.completed).length ?? 0
  const pending = quests?.filter((quest) => !quest.completed) ?? []
  // Where the shown window starts; "other quests" moves it on and it wraps around.
  const [offset, setOffset] = useState(0)
  const start = offset < pending.length ? offset : 0
  const shown = [...pending.slice(start), ...pending.slice(0, start)].slice(0, SHOWN)

  let content: ReactNode
  if (!quests) {
    content = overview.isError ? (
      <ErrorState
        variant="inline"
        title={t('dashboardHome.plan.loadError')}
        message={t('dashboardHome.plan.loadErrorText')}
        retryLabel={t('common.tryAgain')}
        onRetry={() => void overview.refetch()}
      />
    ) : (
      <div aria-busy="true">
        <Skeleton variant="text" lines={3} />
      </div>
    )
  } else if (quests.length > 0 && done === quests.length) {
    content = <AllDone />
  } else {
    content = (
      <ul className="dh-today__list">
        {shown.map((quest) => (
          <QuestTask key={quest.key} quest={quest} />
        ))}
      </ul>
    )
  }

  return (
    <Card as="section" padding="lg" className="dh-card dh-today" aria-labelledby={titleId}>
      <div className="dh-today__header">
        <h2 id={titleId} className="dh-today__title">{t('dashboardHome.plan.title')}</h2>
        <Link to="/dashboard/quests" className="dh-card__action-link">
          {t('dashboardHome.plan.allQuests')}
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
      {content}
      {quests && (
        <div className="dh-today__footer">
          {pending.length > SHOWN && (
            <button type="button" className="dh-today__shuffle" onClick={() => setOffset((start + SHOWN) % pending.length)}>
              <ShuffleIcon />
              {t('dashboardHome.plan.shuffle')}
            </button>
          )}
          <p className="dh-today__summary" aria-live="polite">
            {t('dashboardHome.plan.summary', { done: formatNumber(done), total: formatNumber(quests.length) })}
          </p>
        </div>
      )}
    </Card>
  )
}

/** One quest; the whole row leads to where its activity happens. */
function QuestTask({ quest }: { quest: Quest }) {
  const { t, formatNumber } = useT()
  const key = asQuestKey(quest.key)
  const title = key ? t(`quests.quest.${key}`) : t('quests.otherQuest')
  const activity = questActivity(quest.event)
  // Study time counts anywhere, so it starts at the practice hub; anything unknown goes to the quests page.
  const path = ACTIVITY_PATH[activity] ?? (activity === 'study' ? '/dashboard/practice' : '/dashboard/quests')

  return (
    <li data-hue={ACTIVITY_HUE[activity]}>
      <Link to={path} className="dh-today__task">
        <span className="dh-today__icon">
          <QuestArt activity={activity} />
        </span>
        <span className="dh-today__body">
          <span className="dh-today__label">{title}</span>
          <progress className="dh-today__bar" value={Math.min(quest.progress, quest.target)} max={Math.max(1, quest.target)} aria-label={title} />
        </span>
        <span className="dh-today__trailing">
          <span className="dh-today__value">
            {t('dashboardHome.plan.progress', { progress: formatNumber(quest.progress), target: formatNumber(quest.target), xp: formatNumber(quest.xp) })}
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </span>
      </Link>
    </li>
  )
}

/** Where to go when nothing is left for today; each tile wears its page's own picture. */
function AllDone() {
  const { t } = useT()
  const next = [
    { id: 'games', path: '/dashboard/practice/games', art: <GameArt /> },
    { id: 'library', path: '/dashboard/library', art: <Library aria-hidden="true" /> },
    { id: 'leaderboard', path: '/dashboard/leaderboard', art: <AllTimeIcon /> },
  ] as const

  return (
    <div className="dh-today__done">
      <AllDoneArt className="dh-today__party" />
      <p className="dh-today__cheer">{t('dashboardHome.plan.allDone')}</p>
      <ul className="dh-today__next">
        {next.map((item) => (
          <li key={item.id}>
            <span className="dh-today__next-art" aria-hidden="true">{item.art}</span>
            <span>{t(`dashboardHome.plan.next.${item.id}.title`)}</span>
            <Button size="sm" variant="secondary" to={item.path}>
              {t(`dashboardHome.plan.next.${item.id}.action`)}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
