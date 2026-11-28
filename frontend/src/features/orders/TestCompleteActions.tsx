import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { completeTestPayment, queryKeys, type OrderDetail } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { testPaymentsAllowed } from '../commerce/usePaymentMethods'

/**
 * Simulates the test-provider gateway callback. Rendered ONLY when the order payload itself says
 * the payment is a PENDING test payment (`payment.is_test`); never for manual payments, never in
 * a production build (unless VITE_ALLOW_TEST_PAYMENTS is "true"). The server also 404s it outside
 * dev, so this is a UX gate, not the security boundary.
 */
export function TestCompleteActions({ order }: { order: Pick<OrderDetail, 'id' | 'payment'> }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState<'success' | 'failure' | null>(null)
  const [error, setError] = useState('')
  const payment = order.payment
  if (!payment || payment.is_test !== true || payment.status !== 'PENDING' || !testPaymentsAllowed()) return null

  const run = async (outcome: 'success' | 'failure') => {
    if (busy) return
    setBusy(outcome)
    setError('')
    try {
      const res = await completeTestPayment(payment.id, outcome)
      qc.setQueryData(queryKeys.account.order(order.id), res.data)
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'account' && q.queryKey[1] !== 'order' })
    } catch {
      setError("We couldn't complete the test payment. Try again.")
    } finally {
      setBusy(null)
    }
  }

  return (
    <Alert tone="warning" title="Test mode">
      <p>No real payment is taken. Use these actions to simulate the payment result.</p>
      <div className="oactions">
        <Button variant="secondary" loading={busy === 'success'} disabled={busy !== null} onClick={() => void run('success')}>
          Complete test payment
        </Button>
        <Button variant="ghost" loading={busy === 'failure'} disabled={busy !== null} onClick={() => void run('failure')}>
          Simulate failed payment
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
    </Alert>
  )
}
