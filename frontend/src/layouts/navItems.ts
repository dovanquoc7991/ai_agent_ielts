import {
  CalendarDays,
  CreditCard,
  Gamepad2,
  GraduationCap,
  HelpCircle,
  Inbox,
  Layers,
  Library,
  ScrollText,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  Sparkles,
  Ticket,
  Users,
} from 'lucide-react'
import type { User as ApiUser } from '../api'
import { defaultLanding } from '../features/auth/redirect'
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
  /** The signed-in landing link: the mobile menu already lists it in the account block. */
  landing?: true
}

const LIBRARY_ITEMS: MainNavItem[] = [
  { labelKey: 'nav.libraryItems.listening', comingSoon: true },
  { labelKey: 'nav.libraryItems.reading', comingSoon: true },
  { labelKey: 'nav.libraryItems.writing', comingSoon: true },
  { labelKey: 'nav.libraryItems.speaking', comingSoon: true },
  { labelKey: 'nav.libraryItems.fullTest', comingSoon: true },
]

/**
 * Public header nav. "/" sends signed-in visitors to their landing, so for them the Home item is
 * replaced by a direct link to it (Dashboard or Admin).
 */
export function mainNav(user: Pick<ApiUser, 'role'> | null | undefined): MainNavItem[] {
  const landing = defaultLanding(user)
  const first: MainNavItem = !user
    ? { to: '/', labelKey: 'nav.home', end: true }
    : { to: landing, labelKey: landing === '/admin' ? 'nav.admin' : 'nav.dashboard', end: false, landing: true }
  return [
    first,
    { labelKey: 'nav.library', items: LIBRARY_ITEMS },
    { labelKey: 'nav.courses', comingSoon: true },
    { to: '/packages', labelKey: 'nav.pricing', end: false },
    { to: '/contact', labelKey: 'nav.contact', end: false },
  ]
}

/**
 * Signed-in customer sidebar. Most tabs have no page yet ("Coming soon"). My packages, Orders,
 * Payments and Profile are no longer tabs; their routes remain. Profile is in the user panel menu;
 * the overview links to My packages and Payments. Orders has no in-shell entry point yet.
 */
export function customerNav(base = '/dashboard'): NavGroupDef[] {
  return [
    {
      labelKey: 'nav.groups.myDesk',
      items: [
        { to: base, labelKey: 'nav.app.dashboard', icon: LayoutDashboard, end: true },
        { labelKey: 'nav.app.schedule', icon: CalendarDays, comingSoon: true },
        {
          labelKey: 'nav.library',
          icon: Library,
          children: LIBRARY_ITEMS,
        },
      ],
    },
    {
      labelKey: 'nav.groups.menu',
      items: [
        { labelKey: 'nav.courses', icon: GraduationCap, comingSoon: true },
        { labelKey: 'nav.app.games', icon: Gamepad2, comingSoon: true },
        { labelKey: 'nav.app.flashcards', icon: Layers, comingSoon: true },
        { labelKey: 'nav.app.aiLearning', icon: Sparkles, comingSoon: true },
        { labelKey: 'nav.app.help', icon: HelpCircle, comingSoon: true },
        { labelKey: 'nav.app.settings', icon: Settings, comingSoon: true },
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
        { to: `${base}/orders`, labelKey: 'nav.adminArea.orders', icon: Receipt },
        { to: `${base}/payments`, labelKey: 'nav.adminArea.payments', icon: CreditCard },
      ],
    },
    {
      labelKey: 'nav.groups.menu',
      items: [
        { to: `${base}/packages`, labelKey: 'nav.adminArea.packages', icon: Package },
        { to: `${base}/coupons`, labelKey: 'nav.adminArea.coupons', icon: Ticket },
        { to: `${base}/messages`, labelKey: 'nav.adminArea.messages', icon: Inbox },
        { to: `${base}/faq`, labelKey: 'nav.adminArea.faq', icon: HelpCircle },
        { to: `${base}/settings`, labelKey: 'nav.adminArea.settings', icon: Settings },
        { to: `${base}/audit`, labelKey: 'nav.adminArea.audit', icon: ScrollText },
      ],
    },
  ]
}
