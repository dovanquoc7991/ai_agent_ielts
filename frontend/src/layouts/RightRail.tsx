import { useId, useState } from 'react'
import { Flame, Heart, PanelRight } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import heartIcon from '../assets/dashboard/heart.svg'
import heartInfinityIcon from '../assets/dashboard/heart-infinity.svg'
import { useT } from '../i18n/i18nContext'
import { PRICING_PATH } from '../features/pricing/plans'
import { StreakCard } from '../features/progress/ProgressRail'
import { useProgressSummary } from '../features/progress/useProgressSummary'
import { ScheduleRail } from '../features/schedule/ScheduleRail'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { LibraryRail } from '../features/library/LibraryRail'
import { ProgressRail } from '../features/progress/ProgressRail'
import { HelpRail } from '../features/help/HelpRail'
import { LeaderboardMiniRail } from '../features/leaderboard/LeaderboardMiniRail'
import { LeaderboardRail } from '../features/leaderboard/LeaderboardRail'
import { SettingsRail } from '../features/settings/SettingsRail'
import { OngoingCard } from '../features/schedule/OngoingCard'
import { HomeRail } from '../features/dashboard/HomeRail'
import { PracticeRail } from '../features/practice/PracticeRail'
import { useMyPlan } from '../features/plan/usePlan'
import { useDashboard } from './dashboardContext'
import { MiniFooter } from './MiniFooter'
import { RailDockItem } from './RailDockItem'
import './rail-cards.css'

interface RightRailProps {
  /** Slim bar: header controls, one dock entry per page widget, and a compact footer. */
  collapsed: boolean
  onToggle: () => void
}

function HeartBalance() {
  const { t, formatNumber } = useT()
  const [open, setOpen] = useState(false)
  const tooltipId = useId()
  const plan = useMyPlan()
  const balance = plan.data?.hearts
  const validUnlimited =
    balance?.daily_limit === null &&
    balance.remaining === null &&
    balance.resets_at === null
  const validLimited =
    typeof balance?.daily_limit === 'number' &&
    balance.daily_limit >= 0 &&
    Number.isInteger(balance.daily_limit) &&
    typeof balance.remaining === 'number' &&
    Number.isInteger(balance.remaining) &&
    balance.remaining >= 0 &&
    balance.remaining <= balance.daily_limit &&
    typeof balance.resets_at === 'string' &&
    !Number.isNaN(Date.parse(balance.resets_at))
  const loading = plan.isPending
  const error = !loading && (!balance || (!validLimited && !validUnlimited))
  const remaining = validLimited ? balance.remaining : null
  const limit = validLimited ? balance.daily_limit : null
  const unlimited = validUnlimited
  const triggerValue = loading ? '…' : error ? '—' : unlimited ? null : formatNumber(remaining!)
  const accessibleBalance = loading
    ? t('nav.heartsLoading')
    : error
      ? t('nav.heartsUnavailable')
      : unlimited
        ? t('nav.heartsUnlimited')
        : t('nav.heartsRemaining', { remaining: formatNumber(remaining!), limit: formatNumber(limit!) })

  return (
    <div
      className={`dash__hearts${open ? ' is-open' : ''}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        const next = event.relatedTarget
        if (!(next instanceof Node) || !event.currentTarget.contains(next)) setOpen(false)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false)
      }}
    >
      <div
        className="dash__hearts-trigger"
        role="group"
        tabIndex={0}
        aria-label={accessibleBalance}
        aria-describedby={tooltipId}
        aria-controls={tooltipId}
        aria-expanded={open}
      >
        <span className="dash__hearts-icon" aria-hidden="true">
          <img src={unlimited ? heartInfinityIcon : heartIcon} alt="" draggable={false} />
        </span>
        {triggerValue !== null && <span className="dash__hearts-value" aria-hidden="true">{triggerValue}</span>}
      </div>
      <div className="dash__hearts-popover">
        <div id={tooltipId} className="dash__hearts-content" role="region" aria-labelledby={`${tooltipId}-title`}>
          <strong id={`${tooltipId}-title`} className="dash__hearts-title">{t('nav.heartBalance')}</strong>
          {loading ? (
            <p className="dash__hearts-status" role="status">{t('nav.heartsLoading')}</p>
          ) : error ? (
            <>
              <p className="dash__hearts-status" role="alert">{t('nav.heartsUnavailable')}</p>
              <button type="button" className="dash__hearts-retry" onClick={() => void plan.refetch()}>
                {t('nav.heartsRetry')}
              </button>
            </>
          ) : unlimited ? (
            <>
              <div className="dash__hearts-lives" aria-hidden="true">
                <img className="dash__hearts-infinity" src={heartInfinityIcon} alt="" draggable={false} />
              </div>
              <strong className="dash__hearts-status">{t('nav.heartsUnlimited')}</strong>
            </>
          ) : (
            <>
              <div className="dash__hearts-lives" aria-hidden="true">
                {Array.from({ length: limit! }, (_, index) => (
                  <img
                    key={index}
                    className={index >= remaining! ? 'dash__hearts-life--empty' : undefined}
                    src={heartIcon}
                    alt=""
                    draggable={false}
                  />
                ))}
              </div>
              <strong className="dash__hearts-status">
                {remaining === 0
                  ? t('nav.heartsZero')
                  : t(remaining === limit ? 'nav.heartsFullCount' : 'nav.heartsRemaining', {
                      remaining: formatNumber(remaining!),
                      limit: formatNumber(limit!),
                    })}
              </strong>
              {remaining! > 0 && <p className="dash__hearts-continue">{t('nav.heartsContinue')}</p>}
            </>
          )}
        </div>
        {validLimited && remaining! < limit! && (
          <div className="dash__hearts-practice">
            <Heart size={20} fill="currentColor" aria-hidden="true" />
            <span>{t('nav.heartsPractice')}</span>
          </div>
        )}
        {!unlimited && (
          <Link className="dash__hearts-unlimited" to={PRICING_PATH}>
            <img className="dash__hearts-unlimited-icon" src={heartInfinityIcon} alt="" draggable={false} />
            <span>{t('nav.heartsUnlimited')}</span>
          </Link>
        )}
      </div>
    </div>
  )
}

function StreakHeaderItem({ collapsed }: { collapsed: boolean }) {
  const { t } = useT()
  const summary = useProgressSummary('week')
  const streak = summary.data?.study.streak
  if (!streak) return null

  return (
    <RailDockItem
      label={t('progressPage.rail.streakTitle')}
      icon={<Flame size={20} fill="currentColor" className="pr-dock-flame" />}
      count={streak.current}
      countVariant="inline"
      placement={collapsed ? 'side' : 'bottom-end'}
    >
      <StreakCard streak={streak} />
    </RailDockItem>
  )
}

/**
 * Right column of the signed-in shell: header controls, then (learners only) "Happening now" and the page's widgets.
 * The streak stays in the header; collapsed page widgets become icon entries with a popover each.
 */
export function RightRail({ collapsed, onToggle }: RightRailProps) {
  const { t } = useT()
  const { variant } = useDashboard()
  const { pathname } = useLocation()
  const pagePath = pathname.replace(/\/+$/, '')
  const isHomePage = variant === 'customer' && pagePath === '/dashboard'
  const isSchedulePage = pagePath === '/dashboard/schedule'
  // The exam summary and result pages share the Library rail (continue, new tests, activity).
  const isLibraryPage =
    pagePath === '/dashboard/library' || /^\/dashboard\/exams\/[^/]+$/.test(pagePath) || /^\/dashboard\/attempts\/[^/]+\/result$/.test(pagePath)
  const isProgressPage = pagePath === '/dashboard/progress'
  const isHelpPage = pagePath === '/dashboard/help'
  const isLeaderboardPage = variant === 'customer' && pagePath === '/dashboard/leaderboard'
  const isQuestsPage = variant === 'customer' && pagePath === '/dashboard/quests'
  const isSettingsPage = variant === 'customer' && pagePath === '/dashboard/settings'
  const isPracticePage = variant === 'customer' && /^\/dashboard\/practice(\/|$)/.test(pagePath)
  return (
    <aside id="dash-rail" className="dash__rail">
      <div className="dash__rail-top">
        <button
          type="button"
          className="dash__toggle dash__rail-toggle"
          aria-label={t(collapsed ? 'nav.expandRail' : 'nav.collapseRail')}
          title={t(collapsed ? 'nav.expandRail' : 'nav.collapseRail')}
          aria-expanded={!collapsed}
          aria-controls="dash-rail"
          onClick={onToggle}
        >
          <PanelRight size={18} aria-hidden="true" />
        </button>
        {variant === 'customer' && <StreakHeaderItem collapsed={collapsed} />}
        {variant === 'customer' && <HeartBalance />}
        <NotificationBell />
      </div>
      {collapsed ? (
        <>
          <div className="dash__rail-dock">
            {variant === 'customer' && <OngoingCard collapsed />}
            {isHomePage && <HomeRail collapsed />}
            {isSchedulePage && <ScheduleRail collapsed />}
            {isLibraryPage && <LibraryRail collapsed />}
            {isProgressPage && <ProgressRail collapsed />}
            {isLeaderboardPage && <LeaderboardRail collapsed />}
            {isQuestsPage && <LeaderboardMiniRail collapsed />}
            {isSettingsPage && <SettingsRail collapsed />}
            {isPracticePage && <PracticeRail path={pagePath} collapsed />}
          </div>
          <MiniFooter compact />
        </>
      ) : (
        <>
          <div className="dash__rail-body">
            {variant === 'customer' && <OngoingCard />}
            {isHomePage && <HomeRail />}
            {isSchedulePage && <ScheduleRail />}
            {isLibraryPage && <LibraryRail />}
            {isProgressPage && <ProgressRail />}
            {isLeaderboardPage && <LeaderboardRail />}
            {isQuestsPage && <LeaderboardMiniRail />}
            {isHelpPage && <HelpRail />}
            {isSettingsPage && <SettingsRail />}
            {isPracticePage && <PracticeRail path={pagePath} />}
          </div>
          <MiniFooter />
        </>
      )}
    </aside>
  )
}
