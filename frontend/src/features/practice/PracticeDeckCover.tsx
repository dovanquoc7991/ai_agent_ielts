import { useState } from 'react'
import { SiteLogo } from '../../components/ui/SiteLogo'
import './practiceDeckCover.css'

/**
 * Deck image: the cover when there is one, otherwise the site logo on a plain surface.
 * Decorative (the deck title always sits next to it). Covers come from authenticated routes.
 */
export function PracticeDeckCover({ url, className }: { url: string | null; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  const showImage = url !== null && failed !== url
  return (
    <span className={className ? `pdc ${className}` : 'pdc'} aria-hidden="true">
      {showImage ? (
        <img src={url} alt="" loading="lazy" crossOrigin="use-credentials" onError={() => setFailed(url)} />
      ) : (
        <SiteLogo className="pdc__art" />
      )}
    </span>
  )
}
