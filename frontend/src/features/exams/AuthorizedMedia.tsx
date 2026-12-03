import { useEffect, useState, type ReactNode } from 'react'
import { getAdminMediaFile, isAbortError, type MediaKind } from '../../api'
import { useT } from '../../i18n/i18nContext'

type Loaded = { id: string; url: string } | { id: string; failed: true }

interface Props {
  id: string
  kind: MediaKind
  alt: string
  /** Laid over a loaded image (same box as the picture); never shown while loading or when the image failed. */
  children?: ReactNode
}

/**
 * Audio or image preview of a media asset. The bytes come from the admin-only file endpoint with the
 * session cookie (never a public URL) and are shown through an object URL that is revoked on unmount.
 */
export function AuthorizedMedia({ id, kind, alt, children }: Props) {
  const { t } = useT()
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let objectUrl: string | null = null
    getAdminMediaFile(id, controller.signal)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob)
        setLoaded({ id, url: objectUrl })
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) setLoaded({ id, failed: true })
      })
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [id])

  const current = loaded?.id === id ? loaded : null
  if (!current) return <p className="adm-note" role="status">{t('bank.media.loadingPreview')}</p>
  if ('failed' in current) return <p className="field__error" role="alert">{t('bank.media.previewFailed')}</p>
  if (kind === 'AUDIO') return <audio controls src={current.url} aria-label={alt} className="ex-media" />
  if (children) {
    return (
      <div className="ex-stage">
        <img src={current.url} alt={alt} className="ex-media" />
        {children}
      </div>
    )
  }
  return <img src={current.url} alt={alt} className="ex-media" />
}
