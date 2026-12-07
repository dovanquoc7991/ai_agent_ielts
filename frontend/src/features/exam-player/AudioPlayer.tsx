import { useEffect, useRef, useState } from 'react'
import { buildUrl, isApiError, type StudentMedia } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { useT } from '../../i18n/i18nContext'
import { AudioGate } from './AudioGate'
import type { AudioState } from './logic/audio'
import type { PlayerFlags } from './logic/config'
import { isRateLimited, useGrantMedia } from './mediaContext'

interface Props {
  media: StudentMedia
  /** Accessible name, for example "Audio for Part 2". */
  label: string
  audio: PlayerFlags['audio']
  disabled?: boolean
  /** Told the state on mount and on every change (the header shows it). */
  onStateChange?: (state: AudioState) => void
  /** Hands the shell one function that pauses, resumes or starts this part's audio (the header button runs it). */
  onRunner?: (run: () => void) => void
  /** Cover the page with the audio start screen while the audio has not started. */
  gate?: boolean
}

/**
 * Exam audio on a native media element with no visible bar: the shell shows its status in the header and offers pause, resume
 * or replay there, only as the config flags allow (no seek). Every play needs a server grant
 * (one signed URL per play); a refused grant (`audio_already_played`) is shown as a calm notice.
 * Honest limit: this limits the UI; the server enforces play-once at the grant, no lockdown is claimed.
 */
export function AudioPlayer({ media, label, audio, disabled = false, onStateChange, onRunner, gate = false }: Props) {
  const { t } = useT()
  const grant = useGrantMedia()
  const ref = useRef<HTMLAudioElement>(null)
  const [state, setState] = useState<AudioState>('idle')
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    onStateChange?.(state)
  }, [state, onStateChange])

  // Unmounted while playing (a full mock moving on from Listening to the Reading workspace): stop the recording and
  // tell the shell, so the header does not keep reporting audio that no longer exists.
  const reportRef = useRef(onStateChange)
  useEffect(() => {
    reportRef.current = onStateChange
  })
  useEffect(() => {
    const el = ref.current
    return () => {
      el?.pause()
      reportRef.current?.('idle')
    }
  }, [])

  const playNow = async () => {
    const el = ref.current
    if (!el) return
    try {
      await el.play()
      setState('playing')
    } catch {
      // The browser refused to start (autoplay policy): the file is loaded, the candidate can press Play again.
      setState('paused')
    }
  }

  const start = async () => {
    const el = ref.current
    if (!el) return
    if (loaded && state === 'paused') {
      await playNow()
      return
    }
    setState('loading')
    try {
      const g = await grant(media.id)
      el.src = buildUrl(g.url)
      setLoaded(true)
      await playNow()
    } catch (err) {
      setState(isRateLimited(err) ? 'rate' : isApiError(err) && err.reason === 'audio_already_played' ? 'already_played' : 'error')
    }
  }

  const pause = () => {
    ref.current?.pause()
    setState('paused')
  }

  // The header drives the player (pause, resume, replay) through this one stable function; the audio itself has no bar.
  const runNow = useRef<() => void>(() => {})
  useEffect(() => {
    runNow.current = () => {
      if (disabled) return
      if (state === 'playing') pause()
      else void start()
    }
  })
  useEffect(() => {
    onRunner?.(() => runNow.current())
  }, [onRunner])

  return (
    <div className="xp-audio" data-state={state}>
      {gate && state === 'idle' && !disabled && (
        <AudioGate
          audio={audio}
          onPlay={() => {
            void start()
            document.getElementById('xp-questions')?.focus({ preventScroll: true })
          }}
        />
      )}
      <audio
        ref={ref}
        preload="none"
        aria-label={label}
        onEnded={() => setState('ended')}
        onError={() => setState((s) => (s === 'loading' || s === 'playing' ? 'error' : s))}
      />
      {state === 'already_played' && (
        <Alert tone="info" role="status">
          {t('exam.audio.alreadyPlayed')}
        </Alert>
      )}
      {state === 'rate' && <Alert tone="warning">{t('exam.audio.rate')}</Alert>}
      {state === 'error' && (
        <Alert tone="error">
          {audio.replayAllowed ? t('exam.audio.error') : t('exam.audio.errorOnce')}
        </Alert>
      )}
    </div>
  )
}
