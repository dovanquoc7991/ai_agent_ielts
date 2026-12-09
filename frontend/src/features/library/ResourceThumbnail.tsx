import { useState } from 'react'
import type { ExamMode, ExamSkill } from '../../api'
import { cx } from '../../components/ui/cx'
import { coverOf } from './libraryUtils'
import './library.css'

interface Props {
  imageUrl: string | null | undefined
  skill: ExamSkill | null
  kind: ExamMode
  className?: string
  /** Shown as a tooltip; the thumbnail itself is decorative (the title is always printed next to it). */
  title: string
}

/** Small cover of a test: its thumbnail, or a tone and icon by skill/kind when there is none or it fails to load. */
export function ResourceThumbnail({ imageUrl, skill, kind, className, title }: Props) {
  const [failed, setFailed] = useState(false)
  const { tone, icon: Icon } = coverOf(skill, kind)
  const showImage = Boolean(imageUrl) && !failed
  return (
    <span className={cx('lib-resource-thumb', `lib-card__cover--${tone}`, className)} title={title} aria-hidden="true">
      {showImage ? (
        <img className="lib-resource-thumb__image" src={imageUrl ?? undefined} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span className="lib-resource-thumb__art">
          <Icon size={28} strokeWidth={1.6} />
        </span>
      )}
    </span>
  )
}
