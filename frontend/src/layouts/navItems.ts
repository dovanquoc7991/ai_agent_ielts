import {
  CreditCard,
  HelpCircle,
  Inbox,
  ScrollText,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  Ticket,
  User,
  Users,
} from 'lucide-react'
import type { DashboardNavItem } from './dashboardContext'

export const MAIN_NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/packages', label: 'IELTS Packages', end: false },
  { to: '/about', label: 'About', end: false },
  { to: '/contact', label: 'Contact', end: false },
] as const

export function customerNav(base = '/dashboard'): DashboardNavItem[] {
  return [
    { to: base, label: 'Overview', icon: LayoutDashboard, end: true },
    { to: `${base}/packages`, label: 'My packages', icon: Package },
    { to: `${base}/orders`, label: 'Orders', icon: Receipt },
    { to: `${base}/payments`, label: 'Payments', icon: CreditCard },
    { to: `${base}/profile`, label: 'Profile', icon: User },
  ]
}

export function adminNav(base = '/admin'): DashboardNavItem[] {
  return [
    { to: base, label: 'Overview', icon: LayoutDashboard, end: true },
    { to: `${base}/packages`, label: 'Packages', icon: Package },
    { to: `${base}/users`, label: 'Users', icon: Users },
    { to: `${base}/orders`, label: 'Orders', icon: Receipt },
    { to: `${base}/payments`, label: 'Payments', icon: CreditCard },
    { to: `${base}/coupons`, label: 'Coupons', icon: Ticket },
    { to: `${base}/messages`, label: 'Messages', icon: Inbox },
    { to: `${base}/faq`, label: 'FAQ', icon: HelpCircle },
    { to: `${base}/settings`, label: 'Website settings', icon: Settings },
    { to: `${base}/audit`, label: 'Audit log', icon: ScrollText },
  ]
}
