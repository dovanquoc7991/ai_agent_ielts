import type { ComponentType } from 'react'
import { createContext, useContext } from 'react'

export type DashboardVariant = 'customer' | 'admin'

export interface DashboardNavItem {
  to: string
  label: string
  icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean | 'true' }>
  /** Match the route exactly (used for the overview item). */
  end?: boolean
}

export interface DashboardContextValue {
  variant: DashboardVariant
  navItems: DashboardNavItem[]
}

export const DashboardContext = createContext<DashboardContextValue | null>(null)

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext)
  if (!ctx) throw new Error('useDashboard must be used inside <DashboardLayout>')
  return ctx
}
