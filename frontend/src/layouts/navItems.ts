import {
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ClipboardList,
  HelpCircle,
  House,
  Inbox,
  LibraryBig,
  LayoutDashboard,
  Library,
  ScrollText,
  Settings,
  Users,
  BookA,
  Dumbbell,
  Trophy,
  Award,
  PenLine,
  Mic,
  Sparkles,
  SpellCheck,
  Package,
} from 'lucide-react'
import type { User as ApiUser } from '../api'
import { defaultLanding } from '../features/auth/redirect'
import { HOME_SECTIONS } from '../features/home/sections'
import type { MessageKey } from '../i18n/types'
import type { DashboardNavItem } from './dashboardContext'

/** Labels are dictionary keys; layouts translate them at render (the key also becomes the item id). */
export type NavItemDef = Omit<DashboardNavItem, 'id' | 'label' | 'children'> & {
  labelKey: MessageKey
  children?: NavItemDef[]
}

export interface NavGroupDef {
  labelKey: MessageKey
  items: NavItemDef[]
}

/**
 * A public header tab, or an entry of a tab's drop-down.
 * - A page that exists has `to`.
 * - A page that does not exist yet has `comingSoon: true` and no `to`: it is shown as a focusable,
 *   non-navigating control with a "Coming soon" hint. When the page ships, add `to` and drop the flag.
 * - A tab with `items` opens a drop-down menu instead of navigating.
 */
export interface MainNavItem {
  labelKey: MessageKey
  to?: string
  end?: boolean
  comingSoon?: true
  items?: MainNavItem[]
  /** A panel of the guest home page (HOME_SECTIONS): the link scrolls to it. */
  section?: string
  /** The signed-in landing link: the mobile menu already lists it in the account block. */
  landing?: true
}

/**
 * Public header nav. Guests get one item per home page panel, then Pricing. "/" sends signed-in visitors to their
 * landing, so for them the first item is a direct link to it (Dashboard or Admin), followed by Pricing and Contact.
 */
export function mainNav(user: Pick<ApiUser, 'role'> | null | undefined): MainNavItem[] {
  const pricing: MainNavItem = { to: '/packages', labelKey: 'nav.pricing', end: false }
  if (!user) {
    return [...HOME_SECTIONS.map(({ id, labelKey }) => ({ to: `/#${id}`, section: id, labelKey })), pricing]
  }
  const landing = defaultLanding(user)
  return [
    { to: landing, labelKey: landing === '/admin' ? 'nav.admin' : 'nav.dashboard', end: false, landing: true },
    pricing,
    { to: '/contact', labelKey: 'nav.contact', end: false },
  ]
}

/**
 * Signed-in customer sidebar. Schedule, Library, Vocabulary, Practice, Quests, Leaderboard, Progress, Help and Settings are live. Tests are
 * opened from the Library: the exam catalog and summary routes (/dashboard/exams, /dashboard/exams/:slug) remain without
 * a tab. Profile stays in the user panel menu; plan details are available from the pricing page.
 */
export function customerNav(base = '/dashboard'): NavGroupDef[] {
  return [
    {
      labelKey: 'nav.groups.myDesk',
      items: [
        { to: base, labelKey: 'nav.app.home', icon: House, end: true },
        { to: `${base}/schedule`, labelKey: 'nav.app.schedule', icon: CalendarDays },
        { to: `${base}/library`, labelKey: 'nav.library', icon: Library },
        { to: `${base}/practice`, labelKey: 'nav.app.practice', icon: Dumbbell },
        { to: `${base}/bundles`, labelKey: 'nav.app.bundles', icon: Package },
        { to: `${base}/quests`, labelKey: 'nav.app.quests', icon: Trophy },
        { to: `${base}/leaderboard`, labelKey: 'nav.app.leaderboard', icon: Award },
        { to: `${base}/progress`, labelKey: 'nav.app.progress', icon: ChartNoAxesColumnIncreasing },
        { to: `${base}/help`, labelKey: 'nav.app.help', icon: HelpCircle },
        { to: `${base}/settings`, labelKey: 'nav.app.settings', icon: Settings },
      ],
    },
  ]
}

export function adminNav(base = '/admin'): NavGroupDef[] {
  return [
    {
      labelKey: 'nav.groups.myDesk',
      items: [
        { to: base, labelKey: 'nav.adminArea.overview', icon: LayoutDashboard, end: true },
        { to: `${base}/users`, labelKey: 'nav.adminArea.users', icon: Users },
      ],
    },
    {
      labelKey: 'nav.groups.menu',
      items: [
        { to: `${base}/question-bank`, labelKey: 'nav.adminArea.questionBank', icon: LibraryBig },
        { to: `${base}/vocabulary`, labelKey: 'nav.adminArea.vocabulary', icon: BookA },
        { to: `${base}/spelling-practice`, labelKey: 'nav.adminArea.spellingPool', icon: SpellCheck },
        { to: `${base}/exam-sets`, labelKey: 'nav.adminArea.examSets', icon: ClipboardList },
        { to: `${base}/bundles`, labelKey: 'nav.adminArea.bundles', icon: Package },
        { to: `${base}/writing`, labelKey: 'nav.adminArea.writing', icon: PenLine },
        { to: `${base}/speaking`, labelKey: 'nav.adminArea.speaking', icon: Mic },
        { to: `${base}/ai-settings`, labelKey: 'nav.adminArea.aiSettings', icon: Sparkles },
        { to: `${base}/schedule`, labelKey: 'nav.adminArea.schedule', icon: CalendarDays },
        { to: `${base}/messages`, labelKey: 'nav.adminArea.messages', icon: Inbox },
        { to: `${base}/faq`, labelKey: 'nav.adminArea.faq', icon: HelpCircle },
        { to: `${base}/settings`, labelKey: 'nav.adminArea.settings', icon: Settings },
        { to: `${base}/audit`, labelKey: 'nav.adminArea.audit', icon: ScrollText },
      ],
    },
  ]
}
