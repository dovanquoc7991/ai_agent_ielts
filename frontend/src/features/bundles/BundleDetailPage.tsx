import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { claimBundle, getBundle, isApiError, purchaseBundle, type MyBundle, type StudentBundle } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { newIdempotencyKey } from '../exam-player/clientId'
import { SKILL_KEY } from '../exams/labels'
import { bundleErrorText, countLines, daysLabel, groupLabel, groupsOf, itemKindLabel, pick } from './format'
import { bundleKeys } from './keys'
import './bundles.css'
import '../exam-player/exam-student.css'
import '../../pages/pages.css'

/** Free: claim without payment. Paid: purchase (503 until a payment provider exists). */
function BundleActions({ bundle }: { bundle: StudentBundle }) {
  const { t, formatDate } = useT()
  const queryClient = useQueryClient()
  // One key per page visit, so a double click repeats the same purchase intent.
  const [key] = useState(newIdempotencyKey)
  const [claimed, setClaimed] = useState<MyBundle | null>(null)
  const free = bundle.price_amount === 0
  const done = () => {
    void queryClient.invalidateQueries({ queryKey: bundleKeys.all })
    void queryClient.invalidateQueries({ queryKey: ['student-exams'] })
  }
  const claim = useMutation({ mutationFn: () => claimBundle(bundle.slug), onSuccess: (own) => { setClaimed(own); done() } })
  const buy = useMutation({ mutationFn: () => purchaseBundle(bundle.slug, key), onSuccess: done })
  const mutation = free ? claim : buy
  const error = mutation.error
  const unavailable = isApiError(error) && error.reason === 'payment_provider_unavailable'
  const inFlight = useRef(false)
  const run = () => {
    if (inFlight.current) return
    inFlight.current = true
    mutation.mutate(undefined, { onSettled: () => { inFlight.current = false } })
  }

  if (claimed) {
    return (
      <Alert tone="success" title={t('bundles.cta.claimed')} action={<Button to="/dashboard/exams">{t('bundles.cta.goTests')}</Button>}>
        {t('bundles.cta.claimedText', { date: formatDate(claimed.expires_at) })}
      </Alert>
    )
  }
  if (bundle.owned && bundle.expires_at) {
    return (
      <Alert tone="success" action={<Button to="/dashboard/exams">{t('bundles.detail.openTests')}</Button>}>
        {t('bundles.detail.ownedState', { date: formatDate(bundle.expires_at) })}
      </Alert>
    )
  }
  if (free && !bundle.can_claim_trial) return <Alert tone="info">{t('bundles.detail.trialUsed')}</Alert>
  return (
    <div className="bd-cta">
      {error && (
        unavailable ? (
          <Alert tone="warning" title={t('bundles.cta.paymentUnavailable')}>
            {t('bundles.cta.paymentUnavailableText')}
          </Alert>
        ) : (
          <Alert tone="error">{bundleErrorText(t, error)}</Alert>
        )
      )}
      <Button size="lg" onClick={run} loading={mutation.isPending} disabled={mutation.isPending}>
        {free ? t('bundles.cta.claim') : t('bundles.cta.buy')}
      </Button>
    </div>
  )
}

/** Package detail: the included tests, what the learner gets, duration, price and the claim / buy action. */
export default function BundleDetailPage() {
  const { t, locale, formatMoney } = useT()
  const { slug = '' } = useParams()
  const query = useQuery({ queryKey: bundleKeys.detail(slug), queryFn: ({ signal }) => getBundle(slug, signal), enabled: slug !== '', refetchOnMount: 'always' })
  const bundle = query.data

  if (query.isPending) {
    return (
      <div className="stack" role="status">
        <span className="visually-hidden">{t('common.loading')}</span>
        <Skeleton variant="title" width="50%" />
        <Skeleton variant="card" />
      </div>
    )
  }
  if (query.isError) {
    if (isApiError(query.error) && query.error.status === 404) {
      return <EmptyState title={t('bundles.detail.notFound')} description={t('bundles.detail.notFoundText')} action={<Button to="/dashboard/bundles">{t('bundles.detail.back')}</Button>} />
    }
    return <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
  }
  if (!bundle) return null
  const items = bundle.items ?? []
  const title = pick(locale, bundle.title_en, bundle.title_vi)
  const description = pick(locale, bundle.description_en, bundle.description_vi)
  const lines = items.length > 0 ? groupsOf(items).map((g) => groupLabel(t, g)) : countLines(t, bundle.tests_count, bundle.counts)
  return (
    <div className="stack xs-detail">
      <Seo title={title} noindex canonicalPath={false} />
      <p>
        <Button to="/dashboard/bundles" variant="link">
          {t('bundles.detail.back')}
        </Button>
      </p>
      <h1 className="xs-title">{title}</h1>
      {bundle.is_trial && (
        <div className="xs-card__badges">
          <Badge tone="success">{t('bundles.freeTrial')}</Badge>
        </div>
      )}
      {description && <p>{description}</p>}
      <dl className="xs-facts">
        <div>
          <dt>{t('bundles.detail.duration')}</dt>
          <dd>{daysLabel(t, bundle.validity_days)}</dd>
        </div>
        <div>
          <dt>{t('bundles.detail.price')}</dt>
          <dd>{bundle.price_amount === 0 ? t('bundles.freeTrial') : formatMoney(bundle.price_amount, bundle.currency)}</dd>
        </div>
      </dl>
      <BundleActions bundle={bundle} />
      <div className="bd-sections">
        <section aria-labelledby="bd-get">
          <h2 id="bd-get">{t('bundles.detail.whatYouGet')}</h2>
          <ul>
            <li>{t('bundles.detail.get1')}</li>
            <li>{t('bundles.detail.get2')}</li>
            <li>{t('bundles.detail.get3')}</li>
          </ul>
        </section>
        <section aria-labelledby="bd-items">
          <h2 id="bd-items">{t('bundles.detail.includedTests')}</h2>
          <ul className="bd-groups">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {items.length === 0 ? (
            <p>{t('bundles.detail.noItems')}</p>
          ) : (
            <ul className="bd-list">
              {items.map((i) => (
                <li key={i.exam_set_id} className="bd-list__row">
                  <span className="bd-list__title">{i.title}</span>
                  <span className="xs-card__badges">
                    {i.skill && <Badge variant="outline">{t(SKILL_KEY[i.skill])}</Badge>}
                    <Badge tone="accent">{itemKindLabel(t, i)}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
