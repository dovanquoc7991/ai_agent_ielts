import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Maximize2 } from 'lucide-react'
import { buildUrl } from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { ErrorState } from '../../../components/ui/ErrorState'
import { Modal } from '../../../components/ui/Modal'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import { isEntitlementRequired, isRateLimited, useGrantImage } from '../mediaContext'

type Load =
  | { id: string; status: 'ok'; src: string }
  | { id: string; status: 'failed' }
  | { id: string; status: 'entitlement' }
  | { id: string; status: 'rate' }

/**
 * Diagram or map of a group. The file has no public URL: a grant gives a time-limited signed path. A failed image
 * shows an inline error with retry and never blocks the other questions.
 */
export function AttemptImage({ mediaId, alt, children }: { mediaId: string; alt: string; children?: ReactNode }) {
  const { t } = useT()
  const grant = useGrantImage()
  const [load, setLoad] = useState<Load | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [zoom, setZoom] = useState(false)

  useEffect(() => {
    let cancelled = false
    // The first load may reuse the grant of an earlier visit; a retry always asks again.
    grant(mediaId, attempt > 0)
      .then((g) => {
        if (!cancelled) setLoad({ id: mediaId, status: 'ok', src: buildUrl(g.url) })
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoad({ id: mediaId, status: isEntitlementRequired(err) ? 'entitlement' : isRateLimited(err) ? 'rate' : 'failed' })
      })
    return () => {
      cancelled = true
    }
  }, [grant, mediaId, attempt])

  const retry = useCallback(() => {
    setLoad(null)
    setAttempt((n) => n + 1)
  }, [])

  const current = load?.id === mediaId ? load : null
  if (!current) return <Skeleton variant="rect" height={200} width="100%" />
  if (current.status === 'entitlement') {
    return (
      <Alert
        tone="warning"
        action={
          <Button to="/packages" variant="secondary" size="sm">
            {t('exam.detail.viewPackages')}
          </Button>
        }
      >
        {t('exam.audio.entitlement')}
      </Alert>
    )
  }
  if (current.status === 'failed' || current.status === 'rate') {
    return <ErrorState variant="inline" title={t('exam.player.imageFailedTitle')} message={current.status === 'rate' ? t('exam.player.imageRate') : t('exam.player.imageFailed')} onRetry={retry} retryLabel={t('common.tryAgain')} />
  }
  return (
    <figure className="xp-figure">
      <div className="xp-figure__stage">
        <img src={current.src} alt={alt} className="xp-figure__img" onError={() => setLoad({ id: mediaId, status: 'failed' })} />
        {children}
      </div>
      <Button variant="secondary" size="sm" leftIcon={<Maximize2 size={16} aria-hidden="true" />} onClick={() => setZoom(true)}>
        {t('exam.player.viewFullSize')}
      </Button>
      <Modal open={zoom} onClose={() => setZoom(false)} title={t('exam.player.viewFullSize')} size="lg">
        <img src={current.src} alt={alt} className="xp-figure__full" />
      </Modal>
    </figure>
  )
}
