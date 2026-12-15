import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppNotification, NotificationFeed, NotificationKind, NotificationTrigger } from '../../api'
import { queryKeys } from '../../api'
import { translate } from '../../i18n/translate'
import { makeUser, mockServer, setXsrfCookie, type ServerReply } from '../../test/authHelpers'
import { polyfillDialog, resetViewport, setViewport } from '../../test/helpers'
import { renderApp } from '../../test/renderApp'
import { desktopCandidates, notificationCopy, readNotified, rememberNotified } from './notificationText'

const wait = { timeout: 5000 }
const NOW = Date.now()
const iso = (offsetMin: number) => new Date(NOW + offsetMin * 60_000).toISOString()

function note(over: Partial<AppNotification> = {}): AppNotification {
  return {
    key: 'event:E1:BEFORE_30',
    kind: 'event',
    trigger: 'BEFORE_30',
    item_title: 'Mock Test Day',
    fired_at: iso(-5),
    starts_at: iso(25),
    ends_at: iso(85),
    all_day: false,
    link: null,
    read: false,
    ...over,
  }
}
const feed = (items: AppNotification[], unread = items.filter((n) => !n.read).length): { body: { data: NotificationFeed } } => ({
  body: { data: { unread_count: unread, server_now: iso(0), next_trigger_at: null, items } },
})

class FakeNotification {
  static permission: NotificationPermission = 'default'
  static nextPermission: NotificationPermission = 'granted'
  static requestPermission = vi.fn(async () => {
    FakeNotification.permission = FakeNotification.nextPermission
    return FakeNotification.nextPermission
  })
  static created: { title: string; options?: NotificationOptions }[] = []
  static instances: FakeNotification[] = []
  static throwOnCreate = false
  onclick: (() => void) | null = null
  constructor(title: string, options?: NotificationOptions) {
    if (FakeNotification.throwOnCreate) throw new TypeError('Illegal constructor')
    FakeNotification.created.push({ title, options })
    FakeNotification.instances.push(this)
  }
  close() {}
}

function dashboard(extra: Record<string, ServerReply> = {}) {
  return mockServer({ 'GET /api/v1/me': { body: { data: makeUser() } }, ...extra })
}
const bell = () => screen.findByRole('button', { name: /^Notifications/ }, wait)
async function openPanel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await bell())
  return screen.findByRole('dialog', { name: 'Notifications' })
}

beforeEach(() => {
  setXsrfCookie()
  polyfillDialog()
  setViewport(1440)
  FakeNotification.permission = 'default'
  FakeNotification.nextPermission = 'granted'
  FakeNotification.created = []
  FakeNotification.instances = []
  FakeNotification.throwOnCreate = false
  FakeNotification.requestPermission.mockClear()
  vi.stubGlobal('Notification', FakeNotification)
})
afterEach(() => {
  window.localStorage.clear()
  resetViewport()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const KINDS: NotificationKind[] = ['study', 'exam', 'course', 'event']
const TRIGGERS: NotificationTrigger[] = ['BEFORE_30', 'BEFORE_15', 'START', 'END']

describe('notification messages per kind and trigger', () => {
  const expected = {
    vi: {
      study: [
        ['Lịch học sắp bắt đầu', 'Đề A bắt đầu sau 30 phút'],
        ['Lịch học sắp bắt đầu', 'Đề A bắt đầu sau 15 phút'],
        ['Lịch học bắt đầu', 'Đề A đang bắt đầu'],
        ['Lịch học đã kết thúc', 'Đề A đã kết thúc'],
      ],
      exam: [
        ['Đề thi sắp mở', 'Đề A mở sau 30 phút'],
        ['Đề thi sắp mở', 'Đề A mở sau 15 phút'],
        ['Đề thi đã mở', 'Đề A đã mở, bạn có thể làm bài ngay'],
        ['Đề thi đã đóng', 'Đề A đã đóng'],
      ],
      course: [
        ['Buổi học sắp bắt đầu', 'Đề A bắt đầu sau 30 phút'],
        ['Buổi học sắp bắt đầu', 'Đề A bắt đầu sau 15 phút'],
        ['Buổi học bắt đầu', 'Đề A đang bắt đầu'],
        ['Buổi học đã kết thúc', 'Đề A đã kết thúc'],
      ],
      event: [
        ['Sự kiện sắp diễn ra', 'Đề A bắt đầu sau 30 phút'],
        ['Sự kiện sắp diễn ra', 'Đề A bắt đầu sau 15 phút'],
        ['Sự kiện bắt đầu', 'Đề A đang diễn ra'],
        ['Sự kiện đã kết thúc', 'Đề A đã kết thúc'],
      ],
    },
    en: {
      study: [
        ['Study session starting soon', 'Đề A starts in 30 minutes'],
        ['Study session starting soon', 'Đề A starts in 15 minutes'],
        ['Study session starting', 'Đề A is starting'],
        ['Study session ended', 'Đề A has ended'],
      ],
      exam: [
        ['Exam opening soon', 'Đề A opens in 30 minutes'],
        ['Exam opening soon', 'Đề A opens in 15 minutes'],
        ['Exam is open', 'Đề A is open, you can start now'],
        ['Exam closed', 'Đề A has closed'],
      ],
      course: [
        ['Class starting soon', 'Đề A starts in 30 minutes'],
        ['Class starting soon', 'Đề A starts in 15 minutes'],
        ['Class starting', 'Đề A is starting'],
        ['Class ended', 'Đề A has ended'],
      ],
      event: [
        ['Event coming up', 'Đề A starts in 30 minutes'],
        ['Event coming up', 'Đề A starts in 15 minutes'],
        ['Event starting', 'Đề A is happening now'],
        ['Event ended', 'Đề A has ended'],
      ],
    },
  } as const

  for (const locale of ['en', 'vi'] as const) {
    it(`words every kind and trigger in ${locale}`, () => {
      for (const kind of KINDS) {
        TRIGGERS.forEach((trigger, i) => {
          const copy = notificationCopy({ kind, trigger, all_day: false })
          expect([translate(locale, copy.heading), translate(locale, copy.body, { title: 'Đề A' })]).toEqual(expected[locale][kind][i])
        })
      }
    })
  }

  it('says "Bảo trì hệ thống đã kết thúc" at the end of that event, and an all-day item only "is today"', () => {
    const end = notificationCopy({ kind: 'event', trigger: 'END', all_day: false })
    expect(translate('vi', end.body, { title: 'Bảo trì hệ thống' })).toBe('Bảo trì hệ thống đã kết thúc')
    const allDay = notificationCopy({ kind: 'event', trigger: 'START', all_day: true })
    expect(translate('vi', allDay.body, { title: 'Ngày thi thử' })).toBe('Ngày thi thử diễn ra hôm nay')
    expect(translate('en', allDay.body, { title: 'Mock day' })).toBe('Mock day is today')
  })

  it('has no congratulating wording in any message', () => {
    for (const locale of ['en', 'vi'] as const)
      for (const kind of KINDS)
        for (const trigger of TRIGGERS) {
          const copy = notificationCopy({ kind, trigger, all_day: false })
          const text = `${translate(locale, copy.heading)} ${translate(locale, copy.body, { title: 'X' })}`
          expect(text).not.toMatch(/làm rất tốt|chúc|good luck|well done|great job/i)
        }
  })
})

describe('desktop notification store', () => {
  it('takes only unread notifications fired in the last 30 minutes of server time and never raised before', () => {
    const items = [note({ key: 'a' }), note({ key: 'b', read: true }), note({ key: 'c', fired_at: iso(-45) }), note({ key: 'd' })]
    expect(desktopCandidates(items, iso(0), ['d']).map((n) => n.key)).toEqual(['a'])
  })

  it('keeps the raised keys per user, bounded to 200', () => {
    rememberNotified(1, ['a', 'b'])
    rememberNotified(1, ['b', 'c'])
    expect(readNotified(1)).toEqual(['a', 'b', 'c'])
    expect(readNotified(2)).toEqual([])
    rememberNotified(1, Array.from({ length: 250 }, (_, i) => `k${i}`))
    expect(readNotified(1)).toHaveLength(200)
    expect(readNotified(1).at(-1)).toBe('k249')
  })
})

describe('notification bell and panel', () => {
  it('shows a small unread count (9+ above nine) in its name and badge', async () => {
    dashboard({ 'GET /api/v1/me/notifications': feed([note()], 12) })
    renderApp('/dashboard')
    const button = await screen.findByRole('button', { name: 'Notifications, 12 unread' }, wait)
    expect(button.querySelector('img.emoji')).toBeInTheDocument()
    expect(within(button).getByText('9+')).toHaveClass('notif-bell__badge')
  })

  it('renders the panel in a portal, fixed under the bell, so the rail cannot clip it', async () => {
    const user = userEvent.setup()
    dashboard({ 'GET /api/v1/me/notifications': feed([note()]) })
    renderApp('/dashboard')
    const button = await bell()
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this === button) return { top: 10, left: 900, width: 32, height: 32, right: 932, bottom: 42, x: 900, y: 10, toJSON: () => ({}) }
      if (this.classList.contains('notif-panel')) return { top: 0, left: 0, width: 328, height: 200, right: 328, bottom: 200, x: 0, y: 0, toJSON: () => ({}) }
      return { top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) }
    })
    await user.click(button)
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    expect(panel.parentElement).toBe(document.body)
    expect(button.closest('.notif-bell')?.contains(panel)).toBe(false)
    // bottom-end: 8px under the bell, right edges aligned (932 - 328).
    await waitFor(() => expect(panel.style.visibility).toBe('visible'))
    expect(panel.style.top).toBe('50px')
    expect(panel.style.left).toBe('604px')
  })

  it('matches the preview: count chip, message, kind subtitle, relative time, read and unread tiles, no schedule link', async () => {
    const user = userEvent.setup()
    dashboard({
      'GET /api/v1/me/notifications': feed([
        note({ key: 'exam:X1:START', kind: 'exam', trigger: 'START', item_title: 'Listening Test 1', fired_at: iso(-5), starts_at: iso(-5), link: '/dashboard/exams/listening-test-1' }),
        note({ key: 'course:C1:END', kind: 'course', trigger: 'END', item_title: 'Writing class', fired_at: iso(-120), read: true }),
      ]),
    })
    renderApp('/dashboard')
    const panel = await openPanel(user)
    expect(within(panel).getByText('1 new')).toHaveClass('notif-panel__count')
    const unread = within(panel).getByRole('button', { name: /Listening Test 1 is open, you can start now/ })
    expect(unread).toHaveClass('is-unread')
    expect(unread.querySelector('.notif-item__dot')).not.toBeNull()
    expect(unread.querySelector('.notif-item__sub')?.textContent).toMatch(/^Test · .* (today|yesterday)$/)
    expect(within(unread).getByText('5 minutes ago')).toBeInTheDocument()
    const read = within(panel).getByRole('button', { name: /Writing class has ended/ })
    expect(read).not.toHaveClass('is-unread')
    expect(read.querySelector('.notif-item__dot')).toBeNull()
    expect(within(read).getByText('2 hours ago')).toBeInTheDocument()
    expect(within(panel).queryByRole('link')).toBeNull()
    expect(within(panel).queryByText('View my schedule')).toBeNull()
  })

  it('marks an item read and opens its page; Mark all read; Escape closes and refocuses the bell', async () => {
    const user = userEvent.setup()
    const server = dashboard({
      'GET /api/v1/me/notifications': feed([
        note({ key: 'exam:X1:START', kind: 'exam', trigger: 'START', item_title: 'Listening Test 1', link: '/dashboard/exams/listening-test-1' }),
      ]),
      'POST /api/v1/me/notifications/read': { status: 204 },
    })
    const { router } = renderApp('/dashboard')
    let panel = await openPanel(user)
    await user.click(within(panel).getByRole('button', { name: 'Mark all read' }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'POST' && JSON.stringify(c.body) === '{"all":true}')).toBe(true))

    await user.click(within(panel).getByRole('button', { name: /Listening Test 1/ }))
    await waitFor(() => expect(server.calls.some((c) => c.method === 'POST' && JSON.stringify(c.body) === '{"keys":["exam:X1:START"]}')).toBe(true))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/exams/listening-test-1'))
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull()

    panel = await openPanel(user)
    expect(panel).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull())
    expect(await bell()).toHaveFocus()
  })

  it('labels a study session notification and opens the schedule', async () => {
    const user = userEvent.setup()
    dashboard({
      'GET /api/v1/me/notifications': feed([note({ key: 'study:S1:START', kind: 'study', trigger: 'START', item_title: 'Writing practice', read: true })]),
    })
    const { router } = renderApp('/dashboard')
    const panel = await openPanel(user)
    const entry = within(panel).getByRole('button', { name: /Writing practice is starting/ })
    expect(entry.querySelector('.notif-item__sub')?.textContent).toMatch(/^Study · /)
    await user.click(entry)
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/schedule'))
  })

  it('closes on a click outside the panel', async () => {
    const user = userEvent.setup()
    dashboard({ 'GET /api/v1/me/notifications': feed([]) })
    renderApp('/dashboard')
    const panel = await openPanel(user)
    expect(within(panel).getByText('You are all caught up.')).toBeInTheDocument()
    await user.click(document.body)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull())
  })

  it('lists five rows (unread kept first) with "Show N more", which reveals the rest until the panel closes', async () => {
    const user = userEvent.setup()
    // Newest first, as the feed sends them: seven read rows, then one older unread row.
    const items = [
      ...Array.from({ length: 7 }, (_, i) => note({ key: `event:R${i}:START`, trigger: 'START', item_title: `Read ${i}`, fired_at: iso(-i - 1), read: true })),
      note({ key: 'event:U1:START', trigger: 'START', item_title: 'Unread old', fired_at: iso(-60) }),
    ]
    dashboard({ 'GET /api/v1/me/notifications': feed(items) })
    renderApp('/dashboard')
    const rows = (panel: HTMLElement) => within(panel).getAllByRole('listitem').map((li) => li.querySelector('strong')!.textContent)
    let panel = await openPanel(user)
    await waitFor(() => expect(within(panel).getAllByRole('listitem')).toHaveLength(5))
    // The unread row stays among the five, in feed order.
    expect(rows(panel)).toEqual(['Read 0 is happening now', 'Read 1 is happening now', 'Read 2 is happening now', 'Read 3 is happening now', 'Unread old is happening now'])
    await user.click(within(panel).getByRole('button', { name: 'Show 3 more notifications' }))
    expect(within(panel).getAllByRole('listitem')).toHaveLength(8)
    expect(within(panel).queryByRole('button', { name: /^Show \d+ more/ })).toBeNull()
    // Focus goes to the first revealed row.
    expect(within(panel).getByRole('button', { name: /^Read 4 is happening now/ })).toHaveFocus()

    await user.keyboard('{Escape}')
    panel = await openPanel(user)
    expect(within(panel).getAllByRole('listitem')).toHaveLength(5)
    expect(within(panel).getByRole('button', { name: 'Show 3 more notifications' })).toBeInTheDocument()
  })

  it('on a phone opens a sheet with the whole feed and no "Show N more"', async () => {
    setViewport(390, false, 844)
    const user = userEvent.setup()
    const items = Array.from({ length: 8 }, (_, i) => note({ key: `event:S${i}:START`, trigger: 'START', item_title: `Row ${i}`, read: i > 0 }))
    dashboard({ 'GET /api/v1/me/notifications': feed(items) })
    renderApp('/dashboard')
    const panel = await openPanel(user)
    await waitFor(() => expect(within(panel).getAllByRole('listitem')).toHaveLength(8))
    expect(panel.closest('.dash__bar')).not.toBeNull()
    expect(within(panel).queryByRole('button', { name: /^Show \d+ more/ })).toBeNull()
    expect(within(panel).getByRole('button', { name: 'Mark all read' })).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull()
    // Focus starts away from "Mark all read", and Escape returns it to the bell.
    const again = await openPanel(user)
    expect(within(again).getByRole('button', { name: 'Mark all read' })).not.toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull()
    expect(await bell()).toHaveFocus()
  })

  it('keeps the same short list after Mark all read, and words a single hidden row', async () => {
    const user = userEvent.setup()
    let items = [
      ...Array.from({ length: 5 }, (_, i) => note({ key: `event:R${i}:START`, trigger: 'START', item_title: `Read ${i}`, fired_at: iso(-i - 1), read: true })),
      note({ key: 'event:U1:START', trigger: 'START', item_title: 'Unread old', fired_at: iso(-60) }),
    ]
    dashboard({
      'GET /api/v1/me/notifications': () => feed(items),
      'POST /api/v1/me/notifications/read': () => {
        items = items.map((n) => ({ ...n, read: true }))
        return { status: 204 }
      },
    })
    renderApp('/dashboard')
    const panel = await openPanel(user)
    const rows = () => within(panel).getAllByRole('listitem').map((li) => li.querySelector('strong')!.textContent)
    await waitFor(() => expect(rows()).toContain('Unread old is happening now'))
    const before = rows()
    expect(within(panel).getByRole('button', { name: 'Show 1 more notification' })).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: 'Mark all read' }))
    await waitFor(() => expect(within(panel).queryByRole('button', { name: 'Mark all read' })).toBeNull())
    expect(rows()).toEqual(before)
  })

  it('never follows an unsafe link from the bell', async () => {
    const user = userEvent.setup()
    dashboard({
      'GET /api/v1/me/notifications': feed([note({ key: 'event:E9:START', trigger: 'START', item_title: 'Odd event', link: '//evil.example/path', read: true })]),
    })
    const { router } = renderApp('/dashboard')
    const panel = await openPanel(user)
    await user.click(within(panel).getByRole('button', { name: /Odd event is happening now/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/schedule'))
  })
})

describe('desktop notification pill', () => {
  it('permission not decided: "Turn on" asks the browser, then the pill reads "Turn off"', async () => {
    const user = userEvent.setup()
    dashboard({ 'GET /api/v1/me/notifications': feed([]) })
    renderApp('/dashboard')
    const panel = await openPanel(user)
    expect(within(panel).getByText('Turn on desktop notifications')).toBeInTheDocument()
    const pill = within(panel).getByRole('button', { name: 'Turn on' })
    expect(pill).toHaveAttribute('aria-pressed', 'false')
    await user.click(pill)
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1)
    expect(await within(panel).findByRole('button', { name: 'Turn off' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(panel).getByText('Desktop notifications are on')).toBeInTheDocument()
    expect(window.localStorage.getItem('notifications.desktop.v1.1')).toBe('on')
  })

  it('permission refused at the prompt: the pill stays off', async () => {
    FakeNotification.nextPermission = 'default'
    const user = userEvent.setup()
    dashboard({ 'GET /api/v1/me/notifications': feed([]) })
    renderApp('/dashboard')
    const panel = await openPanel(user)
    await user.click(within(panel).getByRole('button', { name: 'Turn on' }))
    await waitFor(() => expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1))
    expect(within(panel).getByRole('button', { name: 'Turn on' })).toBeInTheDocument()
  })

  it('granted: the pill only switches the per-user preference, on by default', async () => {
    FakeNotification.permission = 'granted'
    const user = userEvent.setup()
    dashboard({ 'GET /api/v1/me/notifications': feed([]) })
    renderApp('/dashboard')
    const panel = await openPanel(user)
    await user.click(within(panel).getByRole('button', { name: 'Turn off' }))
    expect(window.localStorage.getItem('notifications.desktop.v1.1')).toBe('off')
    expect(within(panel).getByRole('button', { name: 'Turn on' })).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: 'Turn on' }))
    expect(window.localStorage.getItem('notifications.desktop.v1.1')).toBe('on')
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled()
  })

  it('denied: a disabled "Blocked" pill with the site-settings hint', async () => {
    FakeNotification.permission = 'denied'
    const user = userEvent.setup()
    dashboard({ 'GET /api/v1/me/notifications': feed([]) })
    renderApp('/dashboard')
    const panel = await openPanel(user)
    expect(within(panel).getByRole('button', { name: 'Blocked' })).toBeDisabled()
    expect(within(panel).getByText(/blocking them/)).toBeInTheDocument()
  })

  it('unsupported: no desktop row at all', async () => {
    vi.stubGlobal('Notification', undefined)
    Reflect.deleteProperty(window, 'Notification')
    const user = userEvent.setup()
    dashboard({ 'GET /api/v1/me/notifications': feed([]) })
    renderApp('/dashboard')
    const panel = await openPanel(user)
    expect(within(panel).queryByText('Turn on desktop notifications')).toBeNull()
    expect(panel.querySelector('.notif-panel__pill')).toBeNull()
  })
})

describe('desktop notifications', () => {
  it('raises one OS notification per new notification while the tab is visible, once per key', async () => {
    FakeNotification.permission = 'granted'
    dashboard({
      'GET /api/v1/me/notifications': feed([note({ key: 'event:E2:BEFORE_15', trigger: 'BEFORE_15' }), note({ key: 'old', item_title: 'Old', fired_at: iso(-120) })]),
    })
    const { queryClient } = renderApp('/dashboard')
    await waitFor(() => expect(FakeNotification.created).toHaveLength(1), wait)
    expect(FakeNotification.created[0]).toEqual({
      title: 'Event coming up',
      options: { body: 'Mock Test Day starts in 15 minutes', tag: 'event:E2:BEFORE_15', icon: '/brand/ttr-favicon-512.png' },
    })
    // The 2-hour-old notification is outside the 30-minute window: no flood on first load.
    expect(readNotified(1)).toEqual(['event:E2:BEFORE_15'])
    await act(() => queryClient.invalidateQueries({ queryKey: queryKeys.notifications }))
    await new Promise((r) => setTimeout(r, 50))
    expect(FakeNotification.created).toHaveLength(1)
  })

  it('raises nothing when the user turned the switch off', async () => {
    FakeNotification.permission = 'granted'
    window.localStorage.setItem('notifications.desktop.v1.1', 'off')
    dashboard({ 'GET /api/v1/me/notifications': feed([note()]) })
    renderApp('/dashboard')
    await bell()
    await new Promise((r) => setTimeout(r, 50))
    expect(FakeNotification.created).toEqual([])
  })

  it('raises nothing before permission is granted', async () => {
    dashboard({ 'GET /api/v1/me/notifications': feed([note()]) })
    renderApp('/dashboard')
    await bell()
    await new Promise((r) => setTimeout(r, 50))
    expect(FakeNotification.created).toEqual([])
  })

  it('keeps working when the Notification constructor throws', async () => {
    FakeNotification.permission = 'granted'
    FakeNotification.throwOnCreate = true
    const user = userEvent.setup()
    dashboard({ 'GET /api/v1/me/notifications': feed([note()]) })
    renderApp('/dashboard')
    await waitFor(() => expect(readNotified(1)).toEqual(['event:E1:BEFORE_30']), wait)
    const panel = await openPanel(user)
    expect(within(panel).getByRole('button', { name: /Mock Test Day starts in 30 minutes/ })).toBeInTheDocument()
  })

  it('a click focuses the window and opens the notification page', async () => {
    FakeNotification.permission = 'granted'
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    dashboard({
      'GET /api/v1/me/notifications': feed([note({ key: 'exam:X1:START', kind: 'exam', trigger: 'START', item_title: 'Listening Test 1', link: '/dashboard/exams/listening-test-1' })]),
    })
    const { router } = renderApp('/dashboard')
    await waitFor(() => expect(FakeNotification.instances).toHaveLength(1), wait)
    act(() => FakeNotification.instances[0].onclick?.())
    expect(focus).toHaveBeenCalled()
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/exams/listening-test-1'))
  })
})

describe('reading the feed on time', () => {
  const FEED = '/api/v1/me/notifications'
  /** A server clock far from the browser clock: the delay must come from the two server instants. */
  const SERVER_NOW = '2030-01-01T10:00:00Z'
  const ahead = (ms: number) => new Date(Date.parse(SERVER_NOW) + ms).toISOString()
  const reply = (next: string | null) => ({ body: { data: { unread_count: 0, server_now: SERVER_NOW, next_trigger_at: next, items: [] } } })
  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

  /** The dashboard has several users of the hook (the desktop alerts and the bell). */
  async function start(first: string | null) {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    let next = first
    const server = dashboard({ [`GET ${FEED}`]: () => reply(next) })
    const utils = renderApp('/dashboard')
    for (let i = 0; i < 50 && !utils.queryClient.getQueryData(queryKeys.notifications); i++) await advance(10)
    expect(utils.queryClient.getQueryData(queryKeys.notifications)).toBeDefined()
    return { ...utils, reads: () => server.count('GET', FEED), setNext: (value: string | null) => (next = value) }
  }
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reads once, one second after next_trigger_at, then waits for the new instant', async () => {
    const feedRead = await start(ahead(20_000))
    const before = feedRead.reads()
    await advance(20_000)
    expect(feedRead.reads()).toBe(before)
    feedRead.setNext(null)
    await advance(1_500)
    expect(feedRead.reads()).toBe(before + 1)
    await advance(20_000)
    expect(feedRead.reads()).toBe(before + 1)
  })

  it.each([
    ['null', null],
    ['already past', ahead(-5_000)],
    ['equal to server_now', SERVER_NOW],
  ])('only polls when next_trigger_at is %s', async (_name, next) => {
    const feedRead = await start(next)
    const before = feedRead.reads()
    await advance(55_000)
    expect(feedRead.reads()).toBe(before)
    await advance(10_000)
    expect(feedRead.reads()).toBe(before + 1)
  })

  it('drops the timer on unmount', async () => {
    const feedRead = await start(ahead(20_000))
    const before = feedRead.reads()
    feedRead.unmount()
    await advance(30_000)
    expect(feedRead.reads()).toBe(before)
  })

  it('reads again as soon as the tab becomes visible', async () => {
    const feedRead = await start(null)
    const before = feedRead.reads()
    act(() => {
      window.dispatchEvent(new Event('visibilitychange'))
    })
    await advance(10)
    expect(feedRead.reads()).toBe(before + 1)
  })
})

describe('rewards in the bell', () => {
  const reward = (kind: 'badge' | 'quest' | 'level', title: string) =>
    note({ key: `${kind}:${title}`, kind, trigger: 'EARNED', item_title: title, starts_at: iso(-5), ends_at: null, link: '/dashboard/quests' })

  it('names medals, quests and levels, and raises no desktop notification for them', async () => {
    FakeNotification.permission = 'granted'
    const user = userEvent.setup()
    dashboard({ 'GET /api/v1/me/notifications': feed([reward('badge', 'streak_30'), reward('badge', 'first_game'), reward('quest', 'review_10'), reward('level', '4')]) })
    renderApp('/dashboard')
    const panel = await openPanel(user)
    const rows = within(panel).getAllByRole('listitem')
    expect(rows.map((r) => r.querySelector('strong')?.textContent)).toEqual([
      expect.stringMatching(/^Medal earned: /),
      expect.stringMatching(/^Medal earned: /),
      expect.stringMatching(/^Quest done: /),
      expect.stringContaining('4'),
    ])
    expect(rows.map((r) => r.querySelector('.notif-item__sub')?.textContent)).toEqual(['Medal', 'Medal', 'Quest', 'Level'])
    expect(panel).not.toHaveTextContent(/streak_30|review_10|first_game/)
    expect(FakeNotification.created).toEqual([])
  })
})
