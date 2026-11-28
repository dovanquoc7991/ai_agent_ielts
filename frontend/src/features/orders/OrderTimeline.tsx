import { Ban, Check, Circle, Clock, XCircle } from 'lucide-react'
import type { OrderDetail } from '../../api'
import { isPendingPair } from './statusModel'

export type StepState = 'done' | 'current' | 'upcoming' | 'failed' | 'cancelled'
export interface TimelineStep {
  id: string
  label: string
  at?: string
  note?: string
  state: StepState
}

const LABELS: Record<string, { label: string; state: StepState }> = {
  'order.created': { label: 'Order placed', state: 'done' },
  'payment.paid': { label: 'Payment confirmed', state: 'done' },
  'payment.failed': { label: 'Payment failed', state: 'failed' },
  'payment.refunded': { label: 'Payment refunded', state: 'done' },
  'order.fulfilled': { label: 'Access activated', state: 'done' },
  'order.cancelled': { label: 'Order cancelled', state: 'cancelled' },
  'order.refunded': { label: 'Order refunded', state: 'done' },
}

/** Steps come from the API `timeline` (stored timestamps); nothing is invented. */
export function timelineSteps(order: Pick<OrderDetail, 'timeline' | 'status' | 'payment_status'>): TimelineStep[] {
  const steps: TimelineStep[] = []
  for (const [i, ev] of (order.timeline ?? []).entries()) {
    const def = LABELS[ev.event]
    if (!def) continue // payment.created and unknown events are internal detail
    steps.push({ id: `${ev.event}-${i}`, label: def.label, at: ev.at, state: def.state })
  }
  if (isPendingPair(order)) {
    steps.push({ id: 'awaiting', label: 'Awaiting payment confirmation', state: 'current' })
    steps.push({ id: 'activate', label: 'Access activated', note: 'Activates after payment is confirmed', state: 'upcoming' })
  }
  return steps
}

const SUFFIX: Record<StepState, string> = {
  done: ', completed',
  current: ', current step',
  upcoming: ', not yet reached',
  failed: ', failed',
  cancelled: ', cancelled',
}

const ICON = { done: Check, current: Clock, upcoming: Circle, failed: XCircle, cancelled: Ban }

export function OrderTimeline({ steps }: { steps: TimelineStep[] }) {
  if (steps.length === 0) return null
  return (
    <ol className="otl">
      {steps.map((s) => {
        const Icon = ICON[s.state]
        return (
          <li key={s.id} className={`is-${s.state}`} aria-current={s.state === 'current' ? 'step' : undefined}>
            <span className="otl__dot" aria-hidden="true">
              <Icon size={14} />
            </span>
            <span className="otl__label">
              {s.label}
              <span className="visually-hidden">{SUFFIX[s.state]}</span>
            </span>
            {s.at && (
              <time className="otl__time" dateTime={s.at}>
                {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(s.at))}
              </time>
            )}
            {s.note && <span className="otl__time">{s.note}</span>}
          </li>
        )
      })}
    </ol>
  )
}
