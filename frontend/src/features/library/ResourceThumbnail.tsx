import { cx } from '../../components/ui/cx'
import { SAMPLE_LIBRARY_RESOURCES } from './libraryData'
import './library.css'

export function ResourceThumbnail({ resourceId }: { resourceId: string }) {
  const resource = SAMPLE_LIBRARY_RESOURCES.find((item) => item.id === resourceId)
  if (!resource) throw new Error(`Unknown sample library resource: ${resourceId}`)

  const Icon = resource.icon
  return (
    <span className={cx('lib-resource-thumb', `lib-card__cover--${resource.coverTone}`)} aria-hidden="true">
      {resource.imageUrl ? (
        <img className="lib-resource-thumb__image" src={resource.imageUrl} alt="" loading="lazy" />
      ) : (
        <span className="lib-resource-thumb__art">
          <Icon size={28} strokeWidth={1.6} />
        </span>
      )}
    </span>
  )
}
