import { createContext, useContext } from 'react'
import { isApiError, type MediaGrant } from '../../api'

/** 403 entitlement_required: the package no longer covers the exam (it can lapse mid-attempt for gate-only Practice). */
export const isEntitlementRequired = (err: unknown): boolean =>
  isApiError(err) && err.status === 403 && err.reason === 'entitlement_required'

/** 429: the media throttle (30 per minute per user) is used up; the same request works a moment later. */
export const isRateLimited = (err: unknown): boolean => isApiError(err) && err.status === 429

/** Asks the server for a time-limited URL of an attempt's media (audio or image). Provided by the player shell. */
export type GrantMedia = (mediaId: string) => Promise<MediaGrant>

/**
 * Grants for the player. `audio` asks the server every time (one grant per play). `image` remembers the grant of a
 * picture for as long as the player stays mounted, so moving between parts does not spend the 30 per minute budget;
 * `fresh` skips the remembered one (a retry after the URL stopped working).
 */
export interface MediaGrants {
  audio: GrantMedia
  image: (mediaId: string, fresh?: boolean) => Promise<MediaGrant>
}

export const MediaGrantContext = createContext<MediaGrants | null>(null)

function useGrants(): MediaGrants {
  const grants = useContext(MediaGrantContext)
  if (!grants) throw new Error('media grants must be used inside the exam player')
  return grants
}

export const useGrantMedia = (): GrantMedia => useGrants().audio
export const useGrantImage = (): MediaGrants['image'] => useGrants().image
