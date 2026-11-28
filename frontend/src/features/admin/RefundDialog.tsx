import { useState } from 'react'
import { isApiError, refundAdminOrder, type AdminOrderDetail } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Checkbox, Textarea } from '../../components/ui/fields'
import { formatMoney } from '../../components/ui/money'
import { reasonText } from './reasons'
import { useAdminMutation } from './useAdminMutation'
import { FormAlert } from './ui'

/**
 * Refund flow against the real Phase 1 contract: only FULL refunds exist. If tests were used the
 * admin must tick an explicit decision (allow_consumed). No money moves automatically.
 */
export function RefundDialog({ order, onClose }: { order: AdminOrderDetail; onClose: () => void }) {
  const paid = order.refund.amount ?? order.total
  const amountText = formatMoney(paid.amount, paid.currency)
  const [reason, setReason] = useState('')
  const [decision, setDecision] = useState(false)
  // Set by a 409 refund_requires_decision when the order payload did not already say so.
  const [serverConsumed, setServerConsumed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const consumed = order.refund.tests_consumed || serverConsumed

  const mutation = useAdminMutation(
    () => refundAdminOrder(order.id, { reason: reason.trim() || undefined, allow_consumed: consumed && decision ? true : undefined }),
    {
      success: (res) => (res.meta.outcome === 'ignored' ? 'This order was already refunded.' : 'Order refunded.'),
      onSuccess: onClose,
      onError: (err) => {
        if (!isApiError(err) || err.status === 0 || err.status >= 500 || err.status === 403 || err.status === 429) return
        if (err.reason === 'refund_requires_decision') {
          setServerConsumed(true)
          setError(null)
          return
        }
        if (err.reason === 'partial_refund_unsupported') {
          const data = err.data as { paid_amount?: number } | undefined
          const extra = typeof data?.paid_amount === 'number' ? ` The paid amount is ${formatMoney(data.paid_amount, paid.currency)}.` : ''
          setError(`${reasonText(err)}${extra}`)
          return
        }
        setError(reasonText(err) ?? err.message)
      },
    },
  )

  const blocked = consumed && !decision
  return (
    <Modal
      open
      onClose={onClose}
      title={`Refund order ${order.number}`}
      size="md"
      dismissible={!mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={mutation.isPending}
            disabled={blocked || mutation.throttle.locked}
            onClick={() => {
              setError(null)
              mutation.mutate()
            }}
          >
            Refund {amountText} and revoke access
          </Button>
        </>
      }
    >
      <FormAlert message={error} />
      <p>
        Full refund of <strong>{amountText}</strong>. Partial refunds are not supported.
      </p>
      {consumed ? (
        <Alert tone="warning" title="Admin decision needed">
          Some of the tests from this order were already used. Refunding revokes the customer&apos;s remaining access from this order.
          <Checkbox
            label="Refund anyway, even though tests were used"
            checked={decision}
            onChange={(e) => setDecision(e.target.checked)}
          />
        </Alert>
      ) : (
        <Alert tone="info" role="none">
          The customer&apos;s access from this order will be revoked.
        </Alert>
      )}
      <Textarea label="Reason (optional)" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      <Alert tone="warning" role="none">
        No money is sent automatically. Refund the customer through your bank or payment account, then confirm here.
      </Alert>
      {mutation.throttle.locked && <p className="adm-note">Too many requests. Try again in {mutation.throttle.secondsLeft}s.</p>}
    </Modal>
  )
}
