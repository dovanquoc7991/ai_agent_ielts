import type { ReactNode } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { useCart } from './cartContext'

/** Shown on /cart and /checkout after the guest-cart merge failed: retry it, or give up on those items. */
export function MergeFailedAlert({ children }: { children: ReactNode }) {
  const cart = useCart()
  return (
    <Alert
      tone="error"
      title="We couldn't add the items from before you logged in"
      action={
        <div className="merge-alert__actions">
          <Button variant="secondary" size="sm" onClick={cart.retryMerge}>
            Try again
          </Button>
          <Button variant="link" size="sm" onClick={cart.discardGuestCart}>
            Discard these items
          </Button>
        </div>
      }
    >
      {children}
    </Alert>
  )
}
