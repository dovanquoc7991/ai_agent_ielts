export type Placement = 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end'

export interface Box {
  top: number
  left: number
  width: number
  height: number
}

export interface PositionResult {
  top: number
  left: number
  placement: Placement
}

/**
 * Minimal flip + shift positioner (viewport coordinates, for position: fixed).
 * Flips to the opposite vertical side when the preferred side overflows and the
 * other side has more room; then shifts horizontally to stay inside the viewport.
 */
export function computePosition(
  trigger: Box,
  panel: { width: number; height: number },
  placement: Placement,
  viewport: { width: number; height: number },
  offset = 8,
  padding = 8,
): PositionResult {
  const [side, align] = placement.split('-') as ['top' | 'bottom', 'start' | 'end']
  const spaceBelow = viewport.height - (trigger.top + trigger.height) - offset - padding
  const spaceAbove = trigger.top - offset - padding
  let finalSide = side
  if (side === 'bottom' && panel.height > spaceBelow && spaceAbove > spaceBelow) finalSide = 'top'
  else if (side === 'top' && panel.height > spaceAbove && spaceBelow > spaceAbove) finalSide = 'bottom'

  let top =
    finalSide === 'bottom' ? trigger.top + trigger.height + offset : trigger.top - panel.height - offset
  let left = align === 'start' ? trigger.left : trigger.left + trigger.width - panel.width

  const maxLeft = viewport.width - panel.width - padding
  left = Math.max(padding, Math.min(left, Math.max(padding, maxLeft)))
  const maxTop = viewport.height - panel.height - padding
  top = Math.max(padding, Math.min(top, Math.max(padding, maxTop)))

  return { top, left, placement: `${finalSide}-${align}` as Placement }
}

/**
 * Places a panel beside its trigger (viewport coordinates, for position: fixed): to the left, top edges aligned, or to
 * the right when the left has no room; then shifted vertically (and if needed horizontally) to stay inside the viewport.
 */
export function computeSidePosition(
  trigger: Box,
  panel: { width: number; height: number },
  viewport: { width: number; height: number },
  offset = 8,
  padding = 8,
): { top: number; left: number } {
  const leftSide = trigger.left - offset - panel.width
  let left = leftSide >= padding ? leftSide : trigger.left + trigger.width + offset
  left = Math.max(padding, Math.min(left, Math.max(padding, viewport.width - panel.width - padding)))
  const top = Math.max(padding, Math.min(trigger.top, Math.max(padding, viewport.height - panel.height - padding)))
  return { top, left }
}
