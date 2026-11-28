import { useCallback } from 'react'
import { useToast } from '../../components/ui/toastContext'
import { useCart } from './cartContext'

/** Removes a line and offers Undo (re-adds the package with its previous quantity). */
export function useRemoveWithUndo() {
  const cart = useCart()
  const toast = useToast()
  return useCallback(
    async (lineId: number, name: string) => {
      try {
        await cart.remove(lineId)
        toast.info(`${name} removed from cart.`, {
          duration: 10_000,
          action: {
            label: 'Undo',
            onClick: () => {
              cart.undoRemove().catch(() => toast.error('Could not add to cart. Try again.'))
            },
          },
        })
        return true
      } catch {
        toast.error('We could not remove this item. Try again.')
        return false
      }
    },
    [cart, toast],
  )
}
