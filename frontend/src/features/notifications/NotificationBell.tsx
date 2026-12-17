import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Monitor } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router'
import type { AppNotification } from '../../api'
import { Button } from '../../components/ui/Button'
import { cx } from '../../components/ui/cx'
import { Modal } from '../../components/ui/Modal'
import { Emoji } from '../../components/ui/Emoji'
import { computePosition } from '../../components/ui/position'
import { relativeText } from '../../components/ui/RelativeTime'
import { useT } from '../../i18n/i18nContext'
import { isReward, notificationCopy, rewardText, targetOf, type ReminderNotification } from './notificationText'
import { useDesktopToggle } from './useDesktopToggle'
import { useMarkNotificationsRead, useNotifications } from './useNotifications'
import './notifications.css'

const DAY_MS = 86_400_000
/** Rows listed before "Show N more"; unread items are kept among them first. */
const VISIBLE_LIMIT = 5
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** "19:30 today", "08:00 tomorrow", or a date: when the item happens (its end for an END notification). */
function useWhen() {
  const { t, formatDate } = useT()
  return (n: ReminderNotification, now: number) => {
    const iso = n.trigger === 'END' ? (n.ends_at ?? n.starts_at) : n.starts_at
    const days = Math.round((dayStart(new Date(iso)) - dayStart(new Date(now))) / DAY_MS)
    const time = formatDate(iso, { hour: 'numeric', minute: '2-digit' })
    if (n.all_day) return days === 0 ? t('notifications.when.allDayToday') : formatDate(iso, { weekday: 'short', month: 'short', day: 'numeric' })
    if (days === 0) return t('notifications.when.today', { time })
    if (days === 1) return t('notifications.when.tomorrow', { time })
    if (days === -1) return t('notifications.when.yesterday', { time })
    return formatDate(iso, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  }
}

/**
 * The desktop row: one outline pill toggles OS notifications. Off before permission (turning on asks the browser),
 * the user's own switch once granted (the page cannot revoke the browser permission), disabled when the browser blocks it.
 */
function DesktopRow({ open }: { open: boolean }) {
  const { t } = useT()
  // Permission is read again when the panel opens and on window focus.
  const { available, on, blocked, toggle } = useDesktopToggle(open)
  const labelId = useId()

  if (!available) return null
  return (
    <div className="notif-panel__desktop">
      <div className="notif-panel__desktop-row">
        <Monitor size={15} aria-hidden="true" />
        <span id={labelId}>{t(on ? 'notifications.desktopOn' : 'notifications.desktopSwitch')}</span>
        <button
          type="button"
          className="notif-panel__pill"
          aria-pressed={on}
          aria-describedby={labelId}
          disabled={blocked}
          onClick={() => void toggle()}
        >
          {t(blocked ? 'notifications.desktopBlockedPill' : on ? 'notifications.desktopTurnOff' : 'notifications.desktopTurnOn')}
        </button>
      </div>
      {blocked && <p className="notif-panel__hint">{t('notifications.desktopBlocked')}</p>}
    </div>
  )
}

/**
 * Bell of the signed-in shell: a small unread count (9+ above nine) and a panel with the feed. The panel is fixed and
 * rendered in a portal, placed under the bell like a menu, so the rail never clips it. Clicking an item marks it read
 * and opens its page (or the schedule). Escape and a click outside close it and focus returns to the bell.
 * `sheet`: for phones, a full-height modal bottom sheet listing the whole feed, scrolled instead of "Show N more".
 */
export function NotificationBell({ sheet = false }: { sheet?: boolean }) {
  const { t, locale } = useT()
  const navigate = useNavigate()
  const feed = useNotifications()
  const markRead = useMarkNotificationsRead()
  const when = useWhen()
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  // The page the sheet was opened on: going elsewhere (Back included) closes it.
  const [openedOn, setOpenedOn] = useState(pathname)
  // Decides whether the sheet has a footer at all.
  const desktop = useDesktopToggle(open)
  const sheetTitleRef = useRef<HTMLHeadingElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const titleId = useId()
  const unread = feed.data?.unread_count ?? 0
  const items = feed.data?.items ?? []
  // The moment the panel opened: "today" and the relative times are measured from it.
  const [now, setNow] = useState(0)
  // The whole list after "Show N more"; back to the short list whenever the panel closes.
  const [showAll, setShowAll] = useState(false)
  // The first row revealed by "Show N more", which takes the focus from the disappearing button.
  const revealKey = useRef<string | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  // The short list is chosen once per opening (as soon as the feed is there), so Mark all read or a refetch does not
  // reshuffle the rows; later arrivals sit behind "Show N more".
  const [kept, setKept] = useState<Set<string> | null>(null)
  if (open && kept === null && items.length > 0) {
    setKept(new Set([...items.filter((n) => !n.read), ...items.filter((n) => n.read)].slice(0, VISIBLE_LIMIT).map((n) => n.key)))
  }
  const visible = sheet || showAll || !kept ? items : items.filter((n) => kept.has(n.key))
  const hiddenCount = items.length - visible.length

  const close = useCallback((refocus = true) => {
    setOpen(false)
    setPos(null)
    setShowAll(false)
    setKept(null)
    if (refocus) buttonRef.current?.focus()
  }, [])

  if (sheet && open && openedOn !== pathname) {
    setOpen(false)
    setKept(null)
  }

  // Place the panel under the bell (flipping and shifting inside the viewport), as the shared Menu does.
  const place = useCallback(() => {
    if (!buttonRef.current || !panelRef.current) return
    const b = buttonRef.current.getBoundingClientRect()
    const r = panelRef.current.getBoundingClientRect()
    const p = computePosition(
      { top: b.top, left: b.left, width: b.width, height: b.height },
      { width: r.width, height: r.height },
      'bottom-end',
      { width: window.innerWidth, height: window.innerHeight },
    )
    setPos({ top: p.top, left: p.left })
  }, [])
  useLayoutEffect(() => {
    if (open) place()
  }, [open, place])

  useEffect(() => {
    if (!open) return
    if (pos) panelRef.current?.focus()
  }, [open, pos])

  useEffect(() => {
    if (!showAll || !revealKey.current) return
    const key = revealKey.current
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-key]') ?? [])
    rows.find((el) => el.dataset.key === key)?.focus()
    revealKey.current = null
  }, [showAll])

  const showMore = () => {
    revealKey.current = items.find((n) => !visible.includes(n))?.key ?? null
    setShowAll(true)
  }

  useEffect(() => {
    // A sheet is a modal dialog: Escape, the backdrop and focus are its own.
    if (!open || sheet) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      close(true)
    }
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return
      close(false)
    }
    const onMove = () => place()
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [open, sheet, close, place])

  const openItem = (n: AppNotification) => {
    if (!n.read) markRead.mutate({ keys: [n.key] })
    close(false)
    navigate(targetOf(n))
  }

  const headActions = (
    <>
      {unread > 0 && <span className="notif-panel__count">{t('notifications.newCount', { count: unread })}</span>}
      {unread > 0 && (
        <Button variant="link" size="sm" className="notif-panel__mark" onClick={() => markRead.mutate({ all: true })}>
          {t('notifications.markAllRead')}
        </Button>
      )}
    </>
  )
  const listing = (
    <>
      {feed.isError ? (
        <p className="notif-panel__empty">{t('notifications.loadFailed')}</p>
      ) : items.length === 0 ? (
        <p className="notif-panel__empty">{feed.isPending ? t('common.loading') : t('notifications.empty')}</p>
      ) : (
        <>
          <ul ref={listRef} className="notif-panel__list">
            {visible.map((n) => {
              // A reward has no time of its own to announce: the relative time beside it says when it was earned.
              const text = isReward(n)
                ? { main: rewardText(n, t), sub: t(`notifications.reward.kind.${n.kind}`) }
                : (() => {
                    const reminder = n as ReminderNotification
                    return {
                      main: t(notificationCopy(reminder).body, { title: n.item_title }),
                      sub: `${t(`schedulePage.eventTypes.${reminder.kind}`)} · ${when(reminder, now)}`,
                    }
                  })()
              return (
                <li key={n.key}>
                  <button type="button" data-key={n.key} className={cx('notif-item', !n.read && 'is-unread')} onClick={() => openItem(n)}>
                    {!n.read && <span className="notif-item__dot" aria-hidden="true" />}
                    <span className="notif-item__copy">
                      <strong>{text.main}</strong>
                      <span className="notif-item__sub">{text.sub}</span>
                    </span>
                    <time className="notif-item__time" dateTime={n.fired_at}>
                      {relativeText(n.fired_at, now, locale)}
                    </time>
                    {!n.read && <span className="visually-hidden">{t('notifications.unread')}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
          {hiddenCount > 0 && (
            <Button variant="link" size="sm" className="notif-panel__more" onClick={showMore}>
              {t(hiddenCount === 1 ? 'notifications.showMoreOne' : 'notifications.showMore', { count: hiddenCount })}
            </Button>
          )}
        </>
      )}
    </>
  )

  const panel = sheet ? (
    <Modal
      open={open}
      onClose={() => close(false)}
      closeOnBackdrop
      title={t('notifications.title')}
      className="dash-sheet dash-sheet--full"
      // The title, not "Mark all read": a repeated Enter must not mark everything read. (A tall target would scroll the sheet.)
      titleRef={sheetTitleRef}
      initialFocusRef={sheetTitleRef}
      footer={desktop.available ? <DesktopRow open={open} /> : undefined}
    >
      {unread > 0 && <div className="notif-panel__head notif-sheet__head">{headActions}</div>}
      <div id={panelId}>{listing}</div>
    </Modal>
  ) : createPortal(
    <div
      id={panelId}
      ref={panelRef}
      className="notif-panel"
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? 'visible' : 'hidden' }}
    >
      <div className="notif-panel__head">
        <h2 id={titleId}>{t('notifications.title')}</h2>
        {headActions}
      </div>
      <div className="notif-panel__scroll">{listing}</div>
      <div className="notif-panel__foot">
        <DesktopRow open={open} />
      </div>
    </div>,
    document.body,
  )

  return (
    <div className="notif-bell">
      <Button
        ref={buttonRef}
        variant="ghost"
        size="sm"
        iconOnly
        className="notif-bell__button"
        aria-label={unread > 0 ? t('notifications.bellUnread', { count: unread }) : t('notifications.bell')}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          if (open) close(false)
          else {
            setNow(Date.now())
            setOpenedOn(pathname)
            setOpen(true)
          }
        }}
      >
        <Emoji name="bell" size={20} />
        {unread > 0 && (
          <span className="notif-bell__badge" aria-hidden="true">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </Button>
      {open && panel}
    </div>
  )
}
