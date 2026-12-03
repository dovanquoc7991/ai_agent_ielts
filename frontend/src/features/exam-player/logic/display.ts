/**
 * Per-viewer display options of the exam player (contrast and text size). Kept on this device only, never sent to
 * the server. DOM-free: the storage is passed in, so a mobile client can supply its own.
 */
export const CONTRASTS = ['default', 'whiteOnBlack', 'yellowOnBlack'] as const
export const TEXT_SIZES = ['regular', 'large', 'xlarge'] as const

export type Contrast = (typeof CONTRASTS)[number]
export type TextSize = (typeof TEXT_SIZES)[number]

export interface DisplaySettings {
  contrast: Contrast
  textSize: TextSize
}

export const DEFAULT_DISPLAY: DisplaySettings = { contrast: 'default', textSize: 'regular' }
export const DISPLAY_KEY = 'ielts.exam.display'

export type DisplayStore = Pick<Storage, 'getItem' | 'setItem'>

/** The browser's localStorage, or null where it is missing or blocked (reading the property can throw). */
export function browserStore(): DisplayStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

const oneOf = <T extends string>(allowed: readonly T[], value: unknown, fallback: T): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback

/** The stored choice; anything missing, unreadable or not an allowed value falls back to the default for that field. */
export function readDisplay(store: DisplayStore | null = browserStore()): DisplaySettings {
  try {
    const raw = store?.getItem(DISPLAY_KEY)
    if (!raw) return DEFAULT_DISPLAY
    const parsed: unknown = JSON.parse(raw)
    const o = typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {}
    return { contrast: oneOf(CONTRASTS, o.contrast, DEFAULT_DISPLAY.contrast), textSize: oneOf(TEXT_SIZES, o.textSize, DEFAULT_DISPLAY.textSize) }
  } catch {
    return DEFAULT_DISPLAY
  }
}

/** Saves the choice; returns false (and keeps working) when storage is unavailable or full. */
export function writeDisplay(settings: DisplaySettings, store: DisplayStore | null = browserStore()): boolean {
  try {
    if (!store) return false
    store.setItem(DISPLAY_KEY, JSON.stringify(settings))
    return true
  } catch {
    return false
  }
}
