import { useState } from 'react'
import { cx } from '../../components/ui/cx'
import { SiteLogo } from '../../components/ui/SiteLogo'
import './library.css'

interface Props {
  imageUrl: string | null | undefined
  className?: string
  /** The bundled square mark suits small thumbnails; wide covers use the full logo. */
  logo?: 'mark' | 'full'
  /** Shown as a tooltip; the thumbnail itself is decorative (the title is always printed next to it). */
  title: string
}

/** Small cover of a test: its thumbnail, or the site logo on a plain surface when there is none or it fails to load. */
export function ResourceThumbnail({ imageUrl, className, title, logo = 'mark' }: Props) {
  const [failed, setFailed] = useState(false)
  const showImage = Boolean(imageUrl) && !failed
  return (
    <span className={cx('lib-resource-thumb', className)} title={title} aria-hidden="true">
      {showImage ? (
        <img className="lib-resource-thumb__image" src={imageUrl ?? undefined} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <SiteLogo variant={logo} className="lib-resource-thumb__logo" />
      )}
    </span>
  )
}
