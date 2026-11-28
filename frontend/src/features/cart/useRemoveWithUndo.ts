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
        const removed = await cart.remove(lineId)
        toast.info(`${name} removed from cart.`, {
          duration: 10_000,
          // Each toast restores its own snapshot, so Undo on an older toast never restores a newer removal.
          action: removed
            ? {
                label: 'Undo',
                onClick: () => {
                  cart.undoRemove(removed).catch(() => toast.error('Could not add to cart. Try again.'))
                },
              }
            : undefined,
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
