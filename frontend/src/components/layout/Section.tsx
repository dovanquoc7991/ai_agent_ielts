import type { ReactNode } from 'react'
import { cx } from '../ui/cx'
import './section.css'

export interface SectionProps {
  tone?: 'default' | 'subtle' | 'aurora'
  id?: string
  /** Id of the heading that labels the section. */
  labelledBy?: string
  className?: string
  children: ReactNode
}

/** Full-bleed marketing band with an inner page-width container. */
export function Section({ tone = 'default', id, labelledBy, className, children }: SectionProps) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={cx('section', `section--${tone}`, className)}>
      <div className="section__inner">{children}</div>
    </section>
  )
}

/** Overline, h2 and optional intro used at the top of each section. */
export function SectionHeading({
  id,
  overline,
  title,
  intro,
}: {
  id: string
  overline?: string
  title: string
  intro?: string
}) {
  return (
    <>
      {overline && <p className="section__overline">{overline}</p>}
      <h2 id={id} tabIndex={-1} className="section__title">
        {title}
      </h2>
      {intro && <p className="section__intro">{intro}</p>}
    </>
  )
}
