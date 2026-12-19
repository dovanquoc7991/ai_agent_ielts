import { useEffect, useId, useRef } from 'react'
import { ArrowRight, Check, ChevronLeft } from 'lucide-react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import type { VocabPack } from '../../api'
import { isApiError } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { useVocabPacks } from '../vocabulary/hooks'
import { localName } from './roadmap/levels'
import { GroupArt } from './VocabGroupArt'
import './practice.css'
import './vocabReview.css'

const HUB = '/dashboard/practice/vocabulary'
const DIFFICULTIES = ['1', '2', '3', '4', '5'] as const

/** Progress as an arc and a number, so it is not colour alone. Decorative: the tile's name already says the percent. */
function ProgressRing({ id, percent }: { id: string; percent: number }) {
  const r = 18
  const round = 2 * Math.PI * r
  return (
    <svg className="vp-ring" viewBox="0 0 44 44" aria-hidden="true" focusable="false">
      <circle className="vp-ring__track" cx="22" cy="22" r={r} fill="none" strokeWidth="4" />
      {percent > 0 && (
        <circle className="vp-ring__arc" cx="22" cy="22" r={r} fill="none" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(round * percent) / 100} ${round}`} transform="rotate(-90 22 22)" />
      )}
      <text id={id} x="22" y="26" textAnchor="middle">{`${percent}%`}</text>
    </svg>
  )
}

function PackTile({ type, pack, typeArt, current }: { type: string; pack: VocabPack; typeArt: string | null; current: boolean }) {
  const { t, locale } = useT()
  const uid = useId()
  const name = localName(pack.name, pack.name_vi, locale)
  const { percent, steps_done } = pack.progress
  const status = percent >= 100 ? 'COMPLETED' : steps_done > 0 ? 'IN_PROGRESS' : 'NOT_STARTED'
  const showContinue = current && status !== 'COMPLETED'
  const statusLabel = t(`vocabPacks.status.${status}`)
  return (
    <Link
      to={`${HUB}/${encodeURIComponent(type)}/${encodeURIComponent(pack.slug)}`}
      className={`vr-group vp-pack${current ? ' is-current' : ''}`}
      aria-labelledby={`${uid}-name ${uid}-range ${uid}-status ${uid}-pct`}
      aria-describedby={`${uid}-counts`}
    >
      <GroupArt art={pack.art} fallback={typeArt} />
      <span className="vp-pack__text">
        <span className="vp-pack__top">
          <span id={`${uid}-name`} className="vp-pack__name" title={name}>{name}</span>
          <ProgressRing id={`${uid}-pct`} percent={percent} />
        </span>
        {pack.range_label && <span id={`${uid}-range`} className="vp-pack__range">{pack.range_label}</span>}
        <span className="vp-pack__level">
          <span className="vp-dots" aria-hidden="true">
            {DIFFICULTIES.map((d) => <i key={d} className={Number(d) <= pack.difficulty ? 'is-on' : undefined} />)}
          </span>
          {t(`vocabPacks.difficulty.${DIFFICULTIES[Math.min(5, Math.max(1, pack.difficulty)) - 1]}`)}
        </span>
        <span id={`${uid}-counts`} className="vp-pack__counts">{t('vocabPacks.counts', { words: pack.words_count, stations: pack.stations_count })}</span>
        <span className="vp-pack__chips">
          <span id={`${uid}-status`}>
            {showContinue ? (
              <Badge tone="accent" icon={<ArrowRight size={12} />}>{t('vocabPacks.chip.continue')}</Badge>
            ) : (
              <Badge tone={status === 'COMPLETED' ? 'success' : status === 'IN_PROGRESS' ? 'accent' : 'neutral'} icon={status === 'COMPLETED' ? <Check size={12} /> : undefined}>{statusLabel}</Badge>
            )}
          </span>
          {pack.is_new && <Badge tone="info">{t('vocabPacks.chip.new')}</Badge>}
        </span>
      </span>
    </Link>
  )
}

/** `/dashboard/practice/vocabulary/:type`: the packs of one type. Always shown, even with a single pack. */
export default function PackPickerPage() {
  const { t, locale } = useT()
  const { type = '' } = useParams()
  const [params] = useSearchParams()
  const packs = useVocabPacks(type)
  const heading = useRef<HTMLHeadingElement>(null)
  const loaded = !!packs.data
  useEffect(() => {
    if (loaded) heading.current?.focus()
  }, [loaded])

  const list = packs.data?.packs ?? []
  // Old link `/ielts?level=basic`: the pack slugs are the old level names; anything else goes to the pack practised last.
  const legacy = params.get('level')?.toLowerCase()
  if (packs.data && legacy !== undefined && list.length > 0) {
    const target = list.find((p) => p.slug === legacy)?.slug ?? packs.data.current_pack ?? list[0].slug
    return <Navigate to={`${HUB}/${encodeURIComponent(type)}/${encodeURIComponent(target)}`} replace />
  }

  const back = (
    <Link to={HUB} className="vr-back">
      <ChevronLeft size={18} aria-hidden="true" />
      {t('vocabPacks.back')}
    </Link>
  )
  if (packs.isError && isApiError(packs.error) && packs.error.isNotFound) {
    return (
      <div className="vr-page practice-page">
        <Seo title={t('vocabReview.seoTitle')} noindex canonicalPath={false} />
        {back}
        <ErrorState variant="404" title={t('vocabPacks.notFound')} message="" actions={<Button to={HUB} variant="secondary">{t('vocabPacks.back')}</Button>} />
      </div>
    )
  }

  const group = packs.data?.group
  const typeName = group ? localName(group.name, group.name_vi, locale) : ''
  const current = list.find((p) => p.slug === packs.data?.current_pack)
  return (
    <div className="vr-page practice-page">
      <Seo title={typeName || t('vocabReview.seoTitle')} noindex canonicalPath={false} />
      {back}
      <Card as="section" className="vr-card" data-hue="teal" aria-labelledby="vp-title">
        {packs.isPending ? (
          <>
            <h1 id="vp-title" className="visually-hidden">{t('vocabReview.title')}</h1>
            <Skeleton variant="title" />
            <div className="vp-grid" aria-hidden="true">
              {[0, 1, 2].map((i) => <Skeleton key={i} variant="card" />)}
            </div>
          </>
        ) : packs.isError ? (
          <>
            <h1 id="vp-title" className="visually-hidden">{t('vocabReview.title')}</h1>
            <QueryError error={packs.error} onRetry={() => void packs.refetch()} retrying={packs.isFetching} />
          </>
        ) : (
          <>
            <header className="vp-head">
              <h1 id="vp-title" ref={heading} tabIndex={-1} className="vp-head__title">{typeName}</h1>
              {current && (
                <Button to={`${HUB}/${encodeURIComponent(type)}/${encodeURIComponent(current.slug)}`} size="sm">
                  {t('vocabPacks.continue', { name: localName(current.name, current.name_vi, locale) })}
                </Button>
              )}
            </header>
            {list.length === 0 ? (
              <EmptyState className="vr-empty" hideIcon title={t('vocabPacks.empty.title')} description={t('vocabPacks.empty.text')} action={<Button to={HUB} variant="secondary">{t('vocabPacks.back')}</Button>} />
            ) : (
              <ul className={`vp-grid${list.length === 1 ? ' is-single' : ''}`} aria-label={typeName}>
                {list.map((p) => (
                  <li key={p.slug}>
                    <PackTile type={type} pack={p} typeArt={type} current={p.slug === packs.data.current_pack} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Card>
    </div>
  )
}
