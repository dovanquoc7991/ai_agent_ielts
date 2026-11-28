import { Fragment } from 'react'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import './accordion.css'

export interface BreadcrumbItem {
  label: string
  /** Omit on the current page (last item). */
  to?: string
}

export function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="Breadcrumb" className="crumbs">
      <ol className="crumbs__list">
        {items.map((item, i) => {
          const last = i === items.length - 1
          return (
            <Fragment key={`${item.label}-${i}`}>
              <li className="crumbs__item">
                {last || !item.to ? (
                  <span aria-current={last ? 'page' : undefined} className="crumbs__current" title={item.label}>
                    {item.label}
                  </span>
                ) : (
                  <Link to={item.to}>{item.label}</Link>
                )}
              </li>
              {!last && (
                <li className="crumbs__sep" aria-hidden="true">
                  <ChevronRight size={14} />
                </li>
              )}
            </Fragment>
          )
        })}
      </ol>
    </nav>
  )
}
