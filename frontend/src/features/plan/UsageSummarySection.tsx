import { ChevronRight } from 'lucide-react'
import { QUOTA_KINDS } from '../../api'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QuotaDonut } from './QuotaDonut'
import { useMyPlan } from './usePlan'

export function UsageSummarySection({ headingLevel, onShowDetails }: {
  headingLevel: 2 | 3
  onShowDetails: () => void
}) {
  const { t } = useT()
  const query = useMyPlan()
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const plan = query.data

  return (
    <section className="profile-block profile-usage" aria-labelledby="profile-usage-title">
      <div className="profile-block__head">
        <Heading id="profile-usage-title">{t('planUsage.title')}</Heading>
        <button type="button" className="profile-link" onClick={onShowDetails}>
          {t('planUsage.details')}
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      {query.isPending ? (
        <div className="profile-usage__loading" aria-busy="true" aria-label={t('planUsage.loading')}>
          {[0, 1, 2].map((item) => <Skeleton key={item} variant="rect" height={104} />)}
        </div>
      ) : query.isError || !plan ? (
        <ErrorState variant="inline" retrying={query.isFetching} onRetry={() => void query.refetch()} />
      ) : (
        <div className="profile-usage__content">
          <div className="profile-usage__charts">
            {QUOTA_KINDS.map((kind) => <QuotaDonut key={kind} plan={plan} kind={kind} size={72} />)}
          </div>
        </div>
      )}
    </section>
  )
}
