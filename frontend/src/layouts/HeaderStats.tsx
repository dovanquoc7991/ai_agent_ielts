import { useId, useState } from 'react'
import { Flame, Heart } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import heartIcon from '../assets/dashboard/heart.svg'
import heartInfinityIcon from '../assets/dashboard/heart-infinity.svg'
import { Modal } from '../components/ui/Modal'
import { useT } from '../i18n/i18nContext'
import { PRICING_PATH } from '../features/pricing/plans'
import { StreakCard } from '../features/progress/ProgressRail'
import { useProgressSummary } from '../features/progress/useProgressSummary'
import { useMyPlan } from '../features/plan/usePlan'
import { RailDockItem } from './RailDockItem'
import './rail-cards.css'

/* The learner's header counters, shown in the right rail, or in the compact bar on phones. */

/** `sheet`: on phones the panel is a modal bottom sheet opened by activating the heart. */
export function HeartBalance({ sheet = false }: { sheet?: boolean }) {
  const { t, formatNumber } = useT()
  const [open, setOpen] = useState(false)
  const tooltipId = useId()
  const { pathname } = useLocation()
  // The page the sheet was opened on: navigating closes it.
  const [sheetOn, setSheetOn] = useState<string | null>(null)
  const sheetOpen = sheetOn === pathname
  // Forgotten once the page changes, so going back does not reopen it.
  if (sheetOn !== null && !sheetOpen) setSheetOn(null)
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
  // Without a usable balance the counter reads 0; the label and the panel still say it could not be loaded.
  const triggerValue = loading ? '…' : error ? formatNumber(0) : unlimited ? null : formatNumber(remaining!)
  const accessibleBalance = loading
    ? t('nav.heartsLoading')
    : error
      ? t('nav.heartsUnavailable')
      : unlimited
        ? t('nav.heartsUnlimited')
        : t('nav.heartsRemaining', { remaining: formatNumber(remaining!), limit: formatNumber(limit!) })

  const heart = (
    <>
      <span className="dash__hearts-icon" aria-hidden="true">
        <img src={unlimited ? heartInfinityIcon : heartIcon} alt="" draggable={false} />
      </span>
      {triggerValue !== null && <span className="dash__hearts-value" aria-hidden="true">{triggerValue}</span>}
    </>
  )
  const status = (
    <>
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
    </>
  )
  const extras = (
    <>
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
    </>
  )

  if (sheet) {
    return (
      <div className="dash__hearts">
        <button
          type="button"
          className="dash__hearts-trigger"
          aria-label={accessibleBalance}
          aria-haspopup="dialog"
          aria-expanded={sheetOpen}
          onClick={() => setSheetOn(pathname)}
        >
          {heart}
        </button>
        <Modal open={sheetOpen} onClose={() => setSheetOn(null)} title={t('nav.heartBalance')} className="dash-sheet">
          <div
            className="dash__hearts-sheet"
            onClick={(e) => {
              if (e.target instanceof Element && e.target.closest('a[href]')) setSheetOn(null)
            }}
          >
            <div className="dash__hearts-content">{status}</div>
            {extras}
          </div>
        </Modal>
      </div>
    )
  }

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
        {heart}
      </div>
      <div className="dash__hearts-popover">
        <div id={tooltipId} className="dash__hearts-content" role="region" aria-labelledby={`${tooltipId}-title`}>
          <strong id={`${tooltipId}-title`} className="dash__hearts-title">{t('nav.heartBalance')}</strong>
          {status}
        </div>
        {extras}
      </div>
    </div>
  )
}

export function StreakHeaderItem({ collapsed, sheet = false }: { collapsed: boolean; sheet?: boolean }) {
  const { t } = useT()
  const summary = useProgressSummary('week')
  const streak = summary.data?.study.streak

  return (
    <RailDockItem
      label={t('progressPage.rail.streakTitle')}
      icon={<Flame size={20} fill="currentColor" className="pr-dock-flame" />}
      // Shown beside the hearts in every state: no number while loading, 0 without data.
      count={streak?.current ?? (summary.isPending ? undefined : 0)}
      countVariant="inline"
      placement={sheet ? 'sheet' : collapsed ? 'side' : 'bottom-end'}
    >
      {streak ? (
        <StreakCard streak={streak} />
      ) : summary.isPending ? (
        <p className="dash__hearts-status" role="status">{t('nav.streakLoading')}</p>
      ) : (
        <>
          <p className="dash__hearts-status" role="alert">{t('nav.streakUnavailable')}</p>
          <button type="button" className="dash__hearts-retry" onClick={() => void summary.refetch()}>
            {t('nav.heartsRetry')}
          </button>
        </>
      )}
    </RailDockItem>
  )
}
