import { useRef, useState } from 'react'
import { confirmAdminPayment, isApiError, type Money } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Checkbox, TextField } from '../../components/ui/fields'
import { useToast } from '../../components/ui'
import { formatMoney } from '../../components/ui/money'
import { fromMinor, toMinor } from './money'
import { reasonText } from './reasons'
import { fieldErrors, useAdminMutation } from './useAdminMutation'

export interface VerifyTarget {
  id: string
  orderNumber: string
  customer?: string | null
  amount: Money
  method: string
}

/**
 * Manual payment verification. The order is only marked paid for the full amount, so the confirm
 * button stays disabled until the amount received equals the amount due, a bank reference is
 * entered and the "money received" box is ticked. A ref guards against double submits.
 */
export function VerifyPaymentDialog({ target, onClose }: { target: VerifyTarget; onClose: () => void }) {
  const toast = useToast()
  const currency = target.amount.currency
  const [received, setReceived] = useState(fromMinor(target.amount.amount, currency))
  const [reference, setReference] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [refError, setRefError] = useState<string | undefined>()
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)

  const receivedMinor = toMinor(received, currency)
  const amountDiffers = receivedMinor !== target.amount.amount
  const refOk = reference.trim().length >= 4
  const ready = !amountDiffers && refOk && confirmed

  const mutation = useAdminMutation(
    () => confirmAdminPayment(target.id, { provider_reference: reference.trim() }),
    {
      success: (res) => (res.meta.already_confirmed ? '' : 'Payment verified. Access has been activated.'),
      onSuccess: (res) => {
        if (res.meta.already_confirmed) toast.info('This payment was already verified.')
        onClose()
      },
      onError: (err) => {
        inFlight.current = false
        const fields = fieldErrors(err)
        if (fields.provider_reference) setRefError(fields.provider_reference)
        else if (isApiError(err) && err.reason === 'reference_in_use') setRefError(reasonText(err))
        else if (isApiError(err) && (err.status === 409 || err.status === 422)) setError(reasonText(err) ?? err.message)
      },
    },
  )

  const submit = () => {
    if (!ready || inFlight.current) return
    inFlight.current = true
    setError(null)
    setRefError(undefined)
    mutation.mutate()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Verify payment"
      size="md"
      dismissible={!mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button onClick={submit} loading={mutation.isPending} disabled={!ready || mutation.throttle.locked}>
            Mark as paid
          </Button>
        </>
      }
    >
      {error && (
        <Alert tone="error" role="alert">
          {error}
        </Alert>
      )}
      <dl className="adm-dl">
        <dt>Order</dt>
        <dd>{target.orderNumber}</dd>
        {target.customer && (
          <>
            <dt>Customer</dt>
            <dd>{target.customer}</dd>
          </>
        )}
        <dt>Amount due</dt>
        <dd>{formatMoney(target.amount.amount, currency)}</dd>
        <dt>Method</dt>
        <dd>{target.method}</dd>
      </dl>
      <TextField
        label="Amount received"
        required
        inputMode="decimal"
        value={received}
        rightSlot={<span>{currency}</span>}
        onChange={(e) => setReceived(e.target.value)}
      />
      {amountDiffers && (
        <Alert tone="warning">Amount differs from the order total. The order is only marked paid for the full amount.</Alert>
      )}
      <TextField
        label="Bank reference"
        required
        hint="Copy it from your bank statement."
        value={reference}
        error={refError}
        onChange={(e) => {
          setReference(e.target.value)
          setRefError(undefined)
        }}
      />
      <Checkbox
        label="I have confirmed the money was received."
        checked={confirmed}
        onChange={(e) => setConfirmed(e.target.checked)}
      />
      {mutation.throttle.locked && <p className="adm-note">Too many requests. Try again in {mutation.throttle.secondsLeft}s.</p>}
    </Modal>
  )
}
