import { Link } from 'react-router'
import { isApiError, type BundleRef } from '../../api'
import { useT } from '../../i18n/i18nContext'
import { pick } from '../bundles/format'

/** The bundles named by a refused start (403 `bundle_required`, top-level `bundles`). */
export function bundlesOfRefusal(err: unknown): BundleRef[] {
  const data = isApiError(err) ? (err.data as { bundles?: unknown } | undefined) : undefined
  return Array.isArray(data?.bundles) ? (data.bundles as BundleRef[]) : []
}

/** Links from a locked (sale-only) test to the package(s) that contain it, or to the shop when none are named. */
export function BundleLinks({ bundles }: { bundles: BundleRef[] | null | undefined }) {
  const { t, locale } = useT()
  if (!bundles || bundles.length === 0) return <Link to="/dashboard/bundles">{t('bundles.exam.browse')}</Link>
  return (
    <>
      {bundles.map((b) => (
        <Link key={b.id} to={`/dashboard/bundles/${encodeURIComponent(b.slug)}`}>
          {t('bundles.exam.getIn', { title: pick(locale, b.title_en, b.title_vi) })}
        </Link>
      ))}
    </>
  )
}
