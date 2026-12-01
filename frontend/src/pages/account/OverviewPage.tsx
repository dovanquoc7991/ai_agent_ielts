import { GreetingHero } from '../../features/dashboard/GreetingHero'
import { useT } from '../../i18n/i18nContext'
import { Seo } from '../../seo'
import '../../features/dashboard/dashboard-home.css'

/** Customer dashboard home. The greeting banner is the only content currently shown here. */
export default function OverviewPage() {
  const { t } = useT()
  return (
    <div className="dh">
      <Seo title={t('dashboardHome.seoTitle')} noindex canonicalPath={false} />
      <div className="dh__stack">
        <GreetingHero />
      </div>
    </div>
  )
}
