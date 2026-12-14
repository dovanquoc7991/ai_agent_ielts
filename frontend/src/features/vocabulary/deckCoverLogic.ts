export const COVER_TYPES = ['image/png', 'image/jpeg']
/** Matches the server limit (2 MB); the server stays authoritative and also checks the dimensions. */
export const COVER_MAX_BYTES = 2 * 1024 * 1024

/** Client-side pre-check (type and size). Returns the problem or null. */
export function validateCoverFile(file: { type: string; size: number }): 'type' | 'size' | null {
  if (!COVER_TYPES.includes(file.type)) return 'type'
  if (file.size > COVER_MAX_BYTES) return 'size'
  return null
}

/** What the form sends: a new file, or the request to clear the current cover. */
export interface CoverChoice {
  file: File | null
  remove: boolean
}
export const NO_COVER_CHANGE: CoverChoice = { file: null, remove: false }

/** The `cover` / `remove_cover` part of a deck request body. */
export const coverBody = (c: CoverChoice) => (c.file ? { cover: c.file } : c.remove ? { remove_cover: true } : {})
