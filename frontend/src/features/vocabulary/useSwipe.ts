import { useRef, type PointerEvent } from 'react'
import type { ReviewRating } from '../../api'
import { swipeRating } from './effectsLogic'

/**
 * Optional horizontal swipe on the flashcard (touch and pen only): right = Good, left = Again.
 * It is a shortcut on top of the visible rating buttons, which stay the accessible path. The card follows the finger
 * with a transform (no layout), and `data-swipe` tells the CSS which rating the release would give.
 */
export function useSwipe(onRate: (rating: ReviewRating) => void, enabled: boolean) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null)

  const reset = (el: HTMLElement) => {
    el.style.transform = ''
    delete el.dataset.swipe
  }

  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (!enabled || e.pointerType === 'mouse' || !e.isPrimary) return
      if (e.target instanceof Element && e.target.closest('button, a, input, summary')) return
      start.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const s = start.current
      if (!s || s.id !== e.pointerId) return
      const dx = e.clientX - s.x
      const dy = e.clientY - s.y
      const el = e.currentTarget
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy)) {
        reset(el)
        return
      }
      el.style.transform = `translateX(${Math.round(dx)}px) rotate(${(dx / 28).toFixed(1)}deg)`
      const rating = swipeRating(dx, dy)
      if (rating) el.dataset.swipe = rating === 'GOOD' ? 'good' : 'again'
      else delete el.dataset.swipe
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const s = start.current
      start.current = null
      reset(e.currentTarget)
      if (!s || s.id !== e.pointerId) return
      const rating = swipeRating(e.clientX - s.x, e.clientY - s.y)
      if (rating) onRate(rating)
    },
    onPointerCancel(e: PointerEvent<HTMLElement>) {
      start.current = null
      reset(e.currentTarget)
    },
  }
}
