import type { ReactNode } from 'react'
import {
  Archive,
  Ban,
  Check,
  Clock,
  Hourglass,
  Infinity as InfinityIcon,
  MinusCircle,
  Pause,
  Pencil,
  Undo2,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import { cx } from './cx'
import './badge.css'

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'error' | 'info'

export interface BadgeProps {
  tone?: Tone
  size?: 'sm' | 'md'
  variant?: 'soft' | 'outline'
  icon?: ReactNode
  uppercase?: boolean
  className?: string
  children: ReactNode
}

export function Badge({
  tone = 'neutral',
  size = 'sm',
  variant = 'soft',
  icon,
  uppercase,
  className,
  children,
}: BadgeProps) {
  return (
    <span className={cx('badge', `badge--${tone}`, `badge--${size}`, `badge--${variant}`, uppercase && 'badge--upper', className)}>
      {icon && (
        <span className="badge__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </span>
  )
}

export type StatusKind = 'payment' | 'order' | 'entitlement' | 'package'

interface StatusDef {
  tone: Tone
  icon: LucideIcon
  label: string
}

const STATUS_MAP: Record<StatusKind, Record<string, StatusDef>> = {
  payment: {
    pending: { tone: 'warning', icon: Clock, label: 'Pending' },
    paid: { tone: 'success', icon: Check, label: 'Paid' },
    failed: { tone: 'error', icon: XCircle, label: 'Failed' },
    cancelled: { tone: 'neutral', icon: Ban, label: 'Cancelled' },
    refunded: { tone: 'info', icon: Undo2, label: 'Refunded' },
  },
  order: {
    pending: { tone: 'warning', icon: Clock, label: 'Pending' },
    processing: { tone: 'warning', icon: Clock, label: 'Processing' },
    completed: { tone: 'success', icon: Check, label: 'Completed' },
    cancelled: { tone: 'neutral', icon: Ban, label: 'Cancelled' },
    refunded: { tone: 'info', icon: Undo2, label: 'Refunded' },
  },
  entitlement: {
    active: { tone: 'success', icon: Check, label: 'Active' },
    expiring: { tone: 'warning', icon: Hourglass, label: 'Expiring soon' },
    expired: { tone: 'neutral', icon: Clock, label: 'Expired' },
    exhausted: { tone: 'neutral', icon: MinusCircle, label: 'No tests left' },
  },
  package: {
    draft: { tone: 'neutral', icon: Pencil, label: 'Draft' },
    active: { tone: 'success', icon: Check, label: 'Active' },
    inactive: { tone: 'warning', icon: Pause, label: 'Inactive' },
    archived: { tone: 'neutral', icon: Archive, label: 'Archived' },
  },
}

const titleCase = (s: string) =>
  s
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase())

export function StatusChip({ kind, status, className }: { kind: StatusKind; status: string; className?: string }) {
  const def = STATUS_MAP[kind][status]
  const Icon = def?.icon ?? Clock
  return (
    <Badge
      tone={def?.tone ?? 'neutral'}
      size="md"
      icon={def ? <Icon size={14} /> : undefined}
      className={cx('status-chip', className)}
    >
      {def?.label ?? titleCase(status)}
    </Badge>
  )
}

export function ScoreChip({ value, label }: { value: number | 'unlimited'; label?: string }) {
  if (value === 'unlimited') {
    return (
      <span className="score-chip" aria-label="Unlimited tests">
        <InfinityIcon size={16} aria-hidden="true" />
        <span aria-hidden="true">Unlimited</span>
      </span>
    )
  }
  return (
    <span className="score-chip">
      <span className="score-chip__num">{value}</span> {label ?? (value === 1 ? 'test' : 'tests')}
    </span>
  )
}
