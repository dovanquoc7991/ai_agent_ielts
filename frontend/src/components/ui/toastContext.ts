import { createContext, useContext } from 'react'

import type { ReactNode } from 'react'

export type ToastTone = 'success' | 'error' | 'info' | 'warning'

export interface ToastOptions {
  id?: string
  title?: string
  /** Replaces the tone's icon. */
  icon?: ReactNode
  action?: { label: string; onClick: () => void }
  /** Milliseconds. Defaults: success/info 5s, warning 6s, error 8s, with action 10s. */
  duration?: number
}

export interface ToastApi {
  success: (message: string, opts?: ToastOptions) => string
  error: (message: string, opts?: ToastOptions) => string
  info: (message: string, opts?: ToastOptions) => string
  warning: (message: string, opts?: ToastOptions) => string
  dismiss: (id: string) => void
}

export const ToastContext = createContext<ToastApi | null>(null)

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>')
  return ctx
}

const NOOP_TOAST: ToastApi = {
  success: () => '',
  error: () => '',
  info: () => '',
  warning: () => '',
  dismiss: () => {},
}

/** For app-level providers that may render without a ToastProvider (tests): toasts become no-ops. */
export function useToastOptional(): ToastApi {
  return useContext(ToastContext) ?? NOOP_TOAST
}
