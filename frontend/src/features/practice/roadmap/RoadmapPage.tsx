import { useEffect, useRef, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { IELTS_LEVELS, type IeltsLevel } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import { QueryError } from '../../../pages/QueryError'
import { Seo } from '../../../seo'
import { useReducedMotion } from '../../../theme'
import { useVocabRoadmap } from '../../vocabulary/hooks'
import { stageName, stagePath } from './levels'
import { LevelTrack } from './LevelTrack'
import { LevelTravelButton } from './LevelTravelButton'
import { RoadmapDefs } from './RoadmapDefs'
import { RoadmapMap } from './RoadmapMap'
import '../practice.css'
import '../vocabReview.css'
import './roadmap.css'

/** How long the map fades before the next level shows: by train, and by plane. */
const TRAIN_MS = 500
const PLANE_MS = 1100

/** `/dashboard/practice/vocabulary/ielts`: the IELTS vocabulary as a railway journey, one map per level. */
export default function RoadmapPage() {
  const { t, locale } = useT()
  const [params, setParams] = useSearchParams()
  const still = useReducedMotion()
  const roadmap = useVocabRoadmap()
  const [trip, setTrip] = useState<{ to: IeltsLevel; plane: boolean } | null>(null)
  const mapRef = useRef<HTMLDivElement>(null)
  /** Set when a flight lands, so the page goes back up to where the learner continues. */
  const landed = useRef(false)

  const asked = params.get('level')?.toUpperCase()
  const level = IELTS_LEVELS.find((l) => l === asked) ?? roadmap.data?.current_level ?? 'BASIC'
  const shown = roadmap.data?.levels.find((l) => l.level === level)

  const travel = (to: IeltsLevel, plane: boolean) => {
    // A train on its way can be sent elsewhere; a flight is finished first.
    if (trip?.plane || to === (trip?.to ?? level)) return
    setTrip(to === level ? null : { to, plane })
  }
  // The trip ends when the new level is on screen, so the old one never comes back in between.
  if (trip && trip.to === level) setTrip(null)
  useEffect(() => {
    if (!trip) return
    const arrive = () => {
      landed.current = trip.plane
      setParams({ level: trip.to.toLowerCase() }, { replace: true, preventScrollReset: true })
    }
    const timer = window.setTimeout(arrive, still ? 0 : trip.plane ? PLANE_MS : TRAIN_MS)
    return () => window.clearTimeout(timer)
  }, [trip, still, setParams])
  useEffect(() => {
    if (!landed.current) return
    landed.current = false
    const map = mapRef.current
    // On a finished level the train waits after the last station that can be opened.
    const target = map?.querySelector<SVGAElement>('a[data-next]') ?? [...(map?.querySelectorAll<SVGAElement>('a.rm-station') ?? [])].at(-1)
    target?.focus({ preventScroll: true })
    ;(target ?? map)?.scrollIntoView?.({ block: 'center', behavior: still ? 'auto' : 'smooth' })
  }, [level, still])

  const next = shown?.stages.find((s) => s.percent < 100)
  const onward = IELTS_LEVELS[(IELTS_LEVELS.indexOf(level) + 1) % IELTS_LEVELS.length]
  return (
    <div className="vr-page practice-page">
      <Seo title={t('vocabRoadmap.title')} noindex canonicalPath={false} />
      <Link to="/dashboard/practice/vocabulary" className="vr-back">
        <ChevronLeft size={18} aria-hidden="true" />
        {t('vocabRoadmap.back')}
      </Link>

      <Card as="section" className="vr-card rm-card" data-hue="teal" aria-labelledby="rm-title">
        <header className="rm-head">
          <div>
            <h1 id="rm-title" className="rm-head__title">{t('vocabRoadmap.title')}</h1>
            {shown && shown.stages.length > 0 && (
              <p className="rm-head__summary" aria-live="polite">
                {t('vocabRoadmap.summary', { percent: shown.percent, done: shown.stages.filter((s) => s.status === 'COMPLETED').length, total: shown.stages.length })}
              </p>
            )}
          </div>
          {next && (
            <Button to={stagePath(next.id)} size="sm">
              {t(next.status === 'NOT_STARTED' ? 'vocabRoadmap.start' : 'vocabRoadmap.continue', { name: stageName(next, locale) })}
            </Button>
          )}
        </header>
        {roadmap.isPending ? (
          <Skeleton height={420} />
        ) : !roadmap.data || !shown ? (
          <QueryError error={roadmap.error} onRetry={() => void roadmap.refetch()} retrying={roadmap.isFetching} />
        ) : (
          <>
            <RoadmapDefs />
            <LevelTrack value={trip?.to ?? level} onChange={(to) => travel(to, false)} />
            <div ref={mapRef} className={trip ? 'rm-stage is-leaving' : 'rm-stage'}>
              {shown.stages.length > 0 ? (
                <RoadmapMap level={shown} />
              ) : (
                <EmptyState className="vr-empty" hideIcon title={t('vocabRoadmap.empty.title')} description={t('vocabRoadmap.empty.text')} />
              )}
            </div>
            <LevelTravelButton
              to={onward}
              back={IELTS_LEVELS.indexOf(onward) === 0}
              stations={roadmap.data.levels.find((l) => l.level === onward)?.stages.length ?? 0}
              flying={trip?.plane ?? false}
              onClick={() => travel(onward, true)}
            />
          </>
        )}
      </Card>
    </div>
  )
}
