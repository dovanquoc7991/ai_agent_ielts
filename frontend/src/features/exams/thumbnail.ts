import type { MessageKey } from '../../i18n/types'

export const THUMBNAIL_TYPES = ['image/png', 'image/jpeg']
/** Matches the server limit (2 MB); the server stays authoritative and re-encodes the image. */
export const THUMBNAIL_MAX_BYTES = 2048 * 1024

/** Client-side pre-check (type and size). Returns the message key of the problem, or null. */
export function thumbnailProblem(file: { type: string; size: number }): MessageKey | null {
  if (!THUMBNAIL_TYPES.includes(file.type)) return 'exams.set.thumbnailType'
  if (file.size > THUMBNAIL_MAX_BYTES) return 'exams.set.thumbnailSize'
  return null
}
