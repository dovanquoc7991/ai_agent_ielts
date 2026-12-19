import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { isApiError } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useMediaQuery } from '../../../components/ui/useMediaQuery'
import { useT } from '../../../i18n/i18nContext'
import { QueryError } from '../../../pages/QueryError'
import { Seo } from '../../../seo'
import { useReducedMotion } from '../../../theme'
import { useVocabJourney } from '../../vocabulary/hooks'
import { localName, stageName, stagePath } from './levels'
import { LevelTrack } from './LevelTrack'
import { LevelTravelButton } from './LevelTravelButton'
import { RoadmapDefs } from './RoadmapDefs'
import { RoadmapMap } from './RoadmapMap'
import '../practice.css'
import '../vocabReview.css'
import './roadmap.css'

/** How long the map fades before the next pack shows: by train, and by plane. */
const TRAIN_MS = 500
const PLANE_MS = 1100
/** Most packs the strip can show in a row: each stop needs about 90px for its label. */
const INLINE_WIDE = 4
const INLINE_NARROW = 3

const HUB = '/dashboard/practice/vocabulary'

/** `/dashboard/practice/vocabulary/:type/:pack`: the stations of one pack as a railway journey. */
export default function RoadmapPage() {
  const { t, locale } = useT()
  const { type = '', pack: slug = '' } = useParams()
  const navigate = useNavigate()
  const still = useReducedMotion()
  const wide = useMediaQuery('(min-width: 600px)')
  const journey = useVocabJourney(type, slug)
  const [trip, setTrip] = useState<{ to: string; plane: boolean } | null>(null)
  const mapRef = useRef<HTMLDivElement>(null)
  /** Set when a flight lands, so the page goes back up to where the learner continues. */
  const landed = useRef(false)

  const data = journey.data
  const siblings = useMemo(() => data?.packs ?? [], [data])
  const index = siblings.findIndex((p) => p.slug === slug)
  const strip = useMemo(() => siblings.map((p) => ({ slug: p.slug, name: localName(p.name, p.name_vi, locale), range: p.range_label })), [siblings, locale])

  const travel = (to: string, plane: boolean) => {
    // A train on its way can be sent elsewhere; a flight is finished first.
    if (trip?.plane || to === (trip?.to ?? slug)) return
    setTrip(to === slug ? null : { to, plane })
  }
  // The trip ends when the new pack is on screen, so the old one never comes back in between.
  if (trip && trip.to === slug) setTrip(null)
  useEffect(() => {
    if (!trip) return
    const arrive = () => {
      landed.current = trip.plane
      void navigate(`${HUB}/${encodeURIComponent(type)}/${encodeURIComponent(trip.to)}`, { replace: true, preventScrollReset: true })
    }
    const timer = window.setTimeout(arrive, still ? 0 : trip.plane ? PLANE_MS : TRAIN_MS)
    return () => window.clearTimeout(timer)
  }, [trip, still, navigate, type])
  const shownSlug = data?.pack.slug
  useEffect(() => {
    if (!landed.current || !shownSlug) return
    landed.current = false
    const map = mapRef.current
    // On a finished pack the train waits after the last station that can be opened.
    const target = map?.querySelector<SVGAElement>('a[data-next]') ?? [...(map?.querySelectorAll<SVGAElement>('a.rm-station') ?? [])].at(-1)
    target?.focus({ preventScroll: true })
    ;(target ?? map)?.scrollIntoView?.({ block: 'center', behavior: still ? 'auto' : 'smooth' })
  }, [shownSlug, still])

  const back = (
    <Link to={`${HUB}/${encodeURIComponent(type)}`} className="vr-back">
      <ChevronLeft size={18} aria-hidden="true" />
      {t('vocabRoadmap.back')}
    </Link>
  )
  if (journey.isError && isApiError(journey.error) && journey.error.isNotFound) {
    return (
      <div className="vr-page practice-page">
        <Seo title={t('vocabRoadmap.title')} noindex canonicalPath={false} />
        {back}
        <ErrorState variant="404" title={t('vocabRoadmap.packNotFound')} message="" actions={<Button to={`${HUB}/${encodeURIComponent(type)}`} variant="secondary">{t('vocabRoadmap.back')}</Button>} />
      </div>
    )
  }

  const stages = data?.stations ?? []
  const next = stages.find((s) => s.percent < 100)
  const packName = data ? localName(data.pack.name, data.pack.name_vi, locale) : ''
  const typeName = data ? localName(data.group.name, data.group.name_vi, locale) : ''
  const onward = index >= 0 ? (index + 1) % siblings.length : 0
  const onwardPack = strip[onward]
  const inline = siblings.length >= 2 && siblings.length <= (wide ? INLINE_WIDE : INLINE_NARROW)
  const prev = strip[index - 1]
  const after = strip[index + 1]
  const packPath = (to: string) => `${HUB}/${encodeURIComponent(type)}/${encodeURIComponent(to)}`
  return (
    <div className="vr-page practice-page">
      <Seo title={packName || t('vocabRoadmap.title')} noindex canonicalPath={false} />
      {back}

      <Card as="section" className="vr-card rm-card" data-hue="teal" aria-labelledby="rm-title">
        <header className="rm-head">
          <div>
            {data && <p className="rm-head__eyebrow">{typeName}</p>}
            <h1 id="rm-title" className="rm-head__title">{packName || t('vocabRoadmap.title')}</h1>
            {data && stages.length > 0 && (
              <p className="rm-head__summary" aria-live="polite">
                {t('vocabRoadmap.summary', { percent: data.pack.progress.percent, done: stages.filter((s) => s.status === 'COMPLETED').length, total: stages.length })}
              </p>
            )}
            {data && (
              <p className="rm-head__summary">
                {data.pack.range_label ? t('vocabRoadmap.packMeta', { range: data.pack.range_label, words: data.pack.words_count }) : t('vocabRoadmap.stationWords', { count: data.pack.words_count })}
              </p>
            )}
          </div>
          {next && (
            <Button to={stagePath(next.id)} size="sm">
              {t(next.status === 'NOT_STARTED' ? 'vocabRoadmap.start' : 'vocabRoadmap.continue', { name: stageName(next, locale) })}
            </Button>
          )}
        </header>
        {journey.isPending ? (
          <Skeleton height={420} />
        ) : !data ? (
          <QueryError error={journey.error} onRetry={() => void journey.refetch()} retrying={journey.isFetching} />
        ) : (
          <>
            <RoadmapDefs />
            {inline && index >= 0 && <LevelTrack packs={strip} value={strip.findIndex((p) => p.slug === (trip?.to ?? slug))} onChange={(i) => travel(strip[i].slug, false)} />}
            {siblings.length > (wide ? INLINE_WIDE : INLINE_NARROW) && (
              <nav className="rm-packnav" aria-label={t('vocabRoadmap.packs')}>
                {prev ? <Link to={packPath(prev.slug)} replace>{t('vocabRoadmap.prevPack', { name: prev.name })}</Link> : <span aria-disabled="true">{t('vocabRoadmap.prevNone')}</span>}
                <Link to={`${HUB}/${encodeURIComponent(type)}`}>{t('vocabRoadmap.allPacks')}</Link>
                {after ? <Link to={packPath(after.slug)} replace>{t('vocabRoadmap.nextPack', { name: after.name })}</Link> : <span aria-disabled="true">{t('vocabRoadmap.nextNone')}</span>}
              </nav>
            )}
            <div ref={mapRef} className={trip ? 'rm-stage is-leaving' : 'rm-stage'}>
              {stages.length > 0 ? (
                <RoadmapMap stages={stages} packName={packName} packIndex={Math.max(0, index)} waiting={type === 'ielts'} />
              ) : (
                <EmptyState className="vr-empty" hideIcon title={t('vocabRoadmap.empty.title')} description={t('vocabRoadmap.empty.text')} />
              )}
            </div>
            {inline && onwardPack && (
              <LevelTravelButton name={onwardPack.name} range={onwardPack.range} back={onward === 0} flying={trip?.plane ?? false} onClick={() => travel(onwardPack.slug, true)} />
            )}
          </>
        )}
      </Card>
    </div>
  )
}
