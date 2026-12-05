/** Split pane of the Reading workspace: pure ratio maths (percent of the workspace width taken by the passage). DOM-free. */

/** Each pane keeps at least this many pixels; below the width where both fit the workspace uses tabs instead. */
export const MIN_PANE_PX = 360
export const DIVIDER_PX = 12
export const SPLIT_MIN_WIDTH = MIN_PANE_PX * 2 + DIVIDER_PX
export const KEY_STEP = 5

/** Default passage share: half on a desktop, a little less on a tablet. */
export const defaultRatio = (desktop: boolean) => (desktop ? 50 : 45)

/** Smallest and largest passage share (whole percent) that leave both panes at least MIN_PANE_PX wide. */
export function ratioBounds(width: number): { min: number; max: number } {
  if (width <= SPLIT_MIN_WIDTH) return { min: 50, max: 50 }
  const min = Math.ceil((MIN_PANE_PX / width) * 100)
  return { min, max: 100 - min }
}

export const clampRatio = (ratio: number, width: number): number => {
  const { min, max } = ratioBounds(width)
  return Math.min(max, Math.max(min, Math.round(ratio)))
}

/** The passage share after a key on the divider, or null when the key does nothing. */
export function ratioAfterKey(key: string, ratio: number, width: number): number | null {
  const { min, max } = ratioBounds(width)
  switch (key) {
    case 'ArrowLeft':
      return clampRatio(ratio - KEY_STEP, width)
    case 'ArrowRight':
      return clampRatio(ratio + KEY_STEP, width)
    case 'Home':
      return min
    case 'End':
      return max
    default:
      return null
  }
}
