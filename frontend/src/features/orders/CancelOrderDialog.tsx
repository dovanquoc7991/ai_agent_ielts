import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { cancelOrder, isApiError, queryKeys, type OrderDetail } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { ConfirmDialog } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/toastContext'

export interface CancelOrderDialogProps {
  order: Pick<OrderDetail, 'id'>
  open: boolean
  onClose: () => void
  /** 409: the payment was confirmed in the meantime. */
  onConflict: () => void
  /** 404: not the caller's order. */
  onGone?: () => void
  onCancelled?: (order: OrderDetail) => void
}

/** Cancel own PENDING order (decision #12). The dialog stays open on network/5xx errors. */
export function CancelOrderDialog({ order, open, onClose, onConflict, onGone, onCancelled }: CancelOrderDialogProps) {
  const qc = useQueryClient()
  const toast = useToast()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const confirm = async () => {
    if (loading) return
    setLoading(true)
    setError('')
    try {
      const res = await cancelOrder(order.id)
      qc.setQueryData(queryKeys.account.order(order.id), res.data)
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'account' && q.queryKey[1] !== 'order' })
      toast.success('Order cancelled.')
      onCancelled?.(res.data)
      onClose()
    } catch (err) {
      if (isApiError(err) && err.status === 409) {
        onClose()
        onConflict()
      } else if (isApiError(err) && (err.status === 404 || err.status === 403)) {
        onClose()
        onGone?.()
      } else {
        setError("We couldn't cancel this order. Try again.")
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <ConfirmDialog
      open={open}
      destructive
      loading={loading}
      title="Cancel this order?"
      description="This order will be cancelled and no access will be activated. If you already sent a bank transfer, contact us before cancelling so we can match your payment."
      confirmLabel="Cancel order"
      cancelLabel="Keep order"
      onConfirm={() => void confirm()}
      onCancel={() => {
        if (!loading) {
          setError('')
          onClose()
        }
      }}
    >
      {error && <Alert tone="error">{error}</Alert>}
    </ConfirmDialog>
  )
}
