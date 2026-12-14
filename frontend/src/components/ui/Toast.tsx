import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { Button } from './Button'
import './toast.css'

import { ToastContext, type ToastApi, type ToastOptions, type ToastTone } from './toastContext'

interface ToastItem extends ToastOptions {
  id: string
  tone: ToastTone
  message: string
}

const MAX_VISIBLE = 3
const ICONS = { success: CheckCircle2, error: AlertCircle, info: Info, warning: AlertTriangle }

function defaultDuration(tone: ToastTone, hasAction: boolean): number {
  if (hasAction) return 10000
  return tone === 'error' ? 8000 : tone === 'warning' ? 6000 : 5000
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const counter = useRef(0)

  const dismiss = useCallback((id: string) => {
    setToasts((list) => list.filter((t) => t.id !== id))
  }, [])

  const api = useMemo<ToastApi>(() => {
    const push = (tone: ToastTone) => (message: string, opts: ToastOptions = {}) => {
      const id = opts.id ?? `toast-${++counter.current}`
      setToasts((list) => [...list.filter((t) => t.id !== id), { ...opts, id, tone, message }])
      return id
    }
    return {
      success: push('success'),
      error: push('error'),
      info: push('info'),
      warning: push('warning'),
      dismiss,
    }
  }, [dismiss])

  const visible = toasts.slice(0, MAX_VISIBLE)
  const polite = visible.filter((t) => t.tone !== 'error')
  const assertive = visible.filter((t) => t.tone === 'error')

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts">
        <div role="status" aria-live="polite" className="toasts__region">
          {polite.map((t) => (
            <ToastCard key={t.id} toast={t} onDismiss={dismiss} />
          ))}
        </div>
        <div role="alert" className="toasts__region">
          {assertive.map((t) => (
            <ToastCard key={t.id} toast={t} onDismiss={dismiss} />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  )
}

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: string) => void }) {
  const [hover, setHover] = useState(false)
  const [focused, setFocused] = useState(false)
  const [hidden, setHidden] = useState(() => document.hidden)
  const paused = hover || focused || hidden
  const remaining = useRef(toast.duration ?? defaultDuration(toast.tone, !!toast.action))
  const startedAt = useRef(0)
  const Icon = ICONS[toast.tone]

  useEffect(() => {
    const onVis = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  useEffect(() => {
    if (paused) return
    startedAt.current = Date.now()
    const t = window.setTimeout(() => onDismiss(toast.id), remaining.current)
    return () => {
      window.clearTimeout(t)
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current))
    }
  }, [paused, onDismiss, toast.id])

  return (
    <div
      className={`toast toast--${toast.tone}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onDismiss(toast.id)
      }}
    >
      {toast.icon ?? <Icon className="toast__icon" size={20} aria-hidden="true" />}
      <div className="toast__body">
        {toast.title && <p className="toast__title">{toast.title}</p>}
        <p className="toast__msg">{toast.message}</p>
      </div>
      {toast.action && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            toast.action?.onClick()
            onDismiss(toast.id)
          }}
        >
          {toast.action.label}
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        iconOnly
        aria-label="Dismiss notification"
        onClick={() => onDismiss(toast.id)}
      >
        <X size={18} aria-hidden="true" />
      </Button>
    </div>
  )
}
