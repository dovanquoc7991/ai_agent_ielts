/**
 * Runtime recording-format detection (docs/architecture/SPEAKING_RECORDING_ARCHITECTURE.md section 2). Never a user-agent
 * guess: the first type the browser says it can record wins. Pure: the check function is passed in.
 */

/** Preference order. Chromium and current Firefox record WebM/Opus, Safari and iOS record MP4 (AAC), older Firefox records Ogg/Opus. */
export const MIME_PREFERENCE = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'] as const

const ALLOWED = /^audio\/(webm|ogg|mp4)\s*(;|$)/i

/** The server only accepts webm, ogg and mp4 containers (the type may carry `;codecs=...`). */
export const isAllowedMime = (type: string): boolean => ALLOWED.test(type.trim())

/** The first preferred type `isTypeSupported` accepts, or null (the caller then reads the browser default and checks it with `isAllowedMime`). */
export function pickMimeType(isTypeSupported: ((type: string) => boolean) | undefined): string | null {
  if (!isTypeSupported) return null
  for (const type of MIME_PREFERENCE) {
    try {
      if (isTypeSupported(type)) return type
    } catch {
      // A browser that throws for a type does not support it.
    }
  }
  return null
}

/** Base type without parameters, for comparing a segment's type with the take's. */
export const baseMime = (type: string): string => type.split(';')[0].trim().toLowerCase()
