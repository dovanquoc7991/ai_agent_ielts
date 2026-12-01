import type { ComponentType } from 'react'
import { createContext, useContext } from 'react'

export type DashboardVariant = 'customer' | 'admin'

/**
 * A sidebar tab of the signed-in shell.
 * - A page that exists has `to`.
 * - A page that does not exist yet has `comingSoon: true` and no `to`: it is shown as a focusable,
 *   non-navigating item with a "Coming soon" hint (same convention as the public header).
 * - A tab with `children` is a disclosure that shows its sub-tabs.
 */
export interface DashboardNavItem {
  /** Stable identity (the dictionary key), unaffected by the UI language. */
  id: string
  to?: string
  label: string
  /** Decorative line icon shown before the label (sub-tabs have none). */
  icon?: ComponentType<{ size?: number; 'aria-hidden'?: boolean | 'true' }>
  /** Match the route exactly (used for the overview item). */
  end?: boolean
  comingSoon?: true
  children?: DashboardNavItem[]
}

export interface DashboardNavGroup {
  id: string
  label: string
  items: DashboardNavItem[]
}

export interface DashboardContextValue {
  variant: DashboardVariant
  navGroups: DashboardNavGroup[]
  /** Every tab (sub-tabs included) that links to a page, in display order. */
  navItems: DashboardNavItem[]
}

export const DashboardContext = createContext<DashboardContextValue | null>(null)

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext)
  if (!ctx) throw new Error('useDashboard must be used inside <DashboardLayout>')
  return ctx
}
