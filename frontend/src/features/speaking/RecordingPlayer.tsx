import { useEffect, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import { buildUrl, type RecordingPlayback } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { isPlaybackExpired } from './playback'
import './speaking.css'

const SPEEDS = [0.75, 1, 1.25, 1.5]


interface Props {
  /** Asks the server for a fresh signed URL (called on the first play and again whenever the last one has expired). */
  load: () => Promise<RecordingPlayback>
  /** Accessible name of the audio element and the play button. */
  label: string
  /** A speed selector (the examiner screen). */
  speedControl?: boolean
}

/**
 * A recording on a native audio element. Nothing is requested until the first press of Play. The URL is short-lived: when
 * it has expired (or the element reports an error) the player asks for a new one and carries on from the same position.
 */
export function RecordingPlayer({ load, label, speedControl = false }: Props) {
  const { t } = useT()
  const ref = useRef<HTMLAudioElement>(null)
  const expiresAt = useRef(0)
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [rate, setRate] = useState(1)
  const retried = useRef(false)

  /** Sets a fresh URL; `resume` puts the playback back where it was. */
  const fetchUrl = async (resume?: { time: number; play: boolean }) => {
    const el = ref.current
    if (!el) return
    setStatus('loading')
    try {
      const grant = await load()
      expiresAt.current = Date.parse(grant.expires_at)
      el.src = buildUrl(grant.url)
      el.playbackRate = rate
      const start = resume ?? { time: 0, play: true }
      el.addEventListener(
        'loadedmetadata',
        () => {
          if (start.time > 0) el.currentTime = start.time
          if (start.play) void el.play()?.catch(() => undefined)
        },
        { once: true },
      )
      el.load()
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }

  const refreshIfExpired = () => {
    const el = ref.current
    if (!el || status !== 'ready' || !isPlaybackExpired(expiresAt.current, Date.now())) return false
    const time = el.currentTime
    el.pause()
    void fetchUrl({ time, play: true })
    return true
  }

  useEffect(() => {
    const el = ref.current
    return () => el?.pause()
  }, [])

  return (
    <div className="rec-player">
      {status !== 'ready' && (
        <Button variant="secondary" leftIcon={<Play size={16} aria-hidden="true" />} loading={status === 'loading'} onClick={() => void fetchUrl()}>
          {label}
        </Button>
      )}
      {status === 'error' && (
        <Alert tone="error" role="alert">
          {t('exam.speaking.player.error')}
        </Alert>
      )}
      <audio
        ref={ref}
        controls
        preload="none"
        hidden={status !== 'ready'}
        aria-label={label}
        onPlay={() => {
          refreshIfExpired()
        }}
        onSeeking={() => {
          refreshIfExpired()
        }}
        onPlaying={() => {
          retried.current = false
        }}
        onError={() => {
          // An expired or revoked URL looks like a media error: ask once for a new one.
          const el = ref.current
          if (!el || status !== 'ready' || retried.current) {
            setStatus('error')
            return
          }
          retried.current = true
          void fetchUrl({ time: el.currentTime, play: !el.paused })
        }}
      />
      {speedControl && status === 'ready' && (
        <label className="rec-player__speed">
          <span>{t('exam.speaking.player.speed')}</span>
          <select
            value={rate}
            onChange={(e) => {
              const next = Number(e.target.value)
              setRate(next)
              if (ref.current) ref.current.playbackRate = next
            }}
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}x
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}
