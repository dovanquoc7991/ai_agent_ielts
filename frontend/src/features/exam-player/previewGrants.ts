import { useEffect, useMemo, useRef } from 'react'
import { getAdminMediaFile, type MediaGrant } from '../../api'
import type { MediaGrants } from './mediaContext'

/**
 * Media of the admin preview. The player asks for a "grant" per picture or recording; here the answer is a blob URL
 * made from the admin-only file endpoint (session cookie), so no attempt, grant or entitlement is involved. The URLs
 * are kept for the life of the preview (replays and part switches cost nothing) and revoked when it closes.
 */
export function usePreviewGrants(): MediaGrants {
  const known = useRef(new Map<string, Promise<MediaGrant>>())

  useEffect(() => {
    const cache = known.current
    return () => {
      for (const asked of cache.values()) asked.then((g) => URL.revokeObjectURL(g.url), () => undefined)
      cache.clear()
    }
  }, [])

  return useMemo<MediaGrants>(() => {
    const get = (id: string, fresh = false) => {
      const cached = known.current.get(id)
      if (cached && !fresh) return cached
      const asked = getAdminMediaFile(id).then((blob) => ({ url: URL.createObjectURL(blob), expires_at: '', replay_allowed: true, pausable: true }))
      known.current.set(id, asked)
      asked.catch(() => {
        if (known.current.get(id) === asked) known.current.delete(id)
      })
      return asked
    }
    return { audio: (id) => get(id), image: get }
  }, [])
}
