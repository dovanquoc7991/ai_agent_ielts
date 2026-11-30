import { useEffect, useRef, useState } from 'react'
import type { Money } from '../../api'
import { formatMoney } from '../../components/ui/money'

/**
 * Visually hidden polite live region: "Order updated. 2 items. Total $118.00." debounced 500ms after
 * a change (never on first load). The visible totals are not live, to avoid double reads.
 */
export function TotalsAnnouncer({ count, total, ready }: { count: number; total: Money | null; ready: boolean }) {
  const [message, setMessage] = useState('')
  const previous = useRef<string | null>(null)
  const signature = ready && total ? `${count}|${total.amount}` : null
  const text = total
    ? `Order updated. ${count} ${count === 1 ? 'item' : 'items'}. Total ${formatMoney(total.amount, total.currency)}.`
    : ''

  useEffect(() => {
    if (signature === null) return
    if (previous.current === null) {
      previous.current = signature
      return
    }
    if (previous.current === signature) return
    previous.current = signature
    const t = window.setTimeout(() => setMessage(text), 500)
    return () => window.clearTimeout(t)
  }, [signature, text])

  return (
    <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true" data-testid="totals-live">
      {message}
    </p>
  )
}
