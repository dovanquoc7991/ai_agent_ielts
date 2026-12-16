import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useT } from '../../i18n/i18nContext'
import { useReducedMotion } from '../../theme/useReducedMotion'
import type { HomeMedia } from './homeMedia'

const clock = (seconds: number) => {
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** Control glyphs, drawn for this player. */
const GLYPHS = {
  play: <path className="media__glyph-fill" d="M7 5.5v13l11-6.5z" />,
  pause: <path className="media__glyph-fill" d="M7 5h3.4v14H7zm6.6 0H17v14h-3.4z" />,
  expand: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  shrink: <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />,
}

function ControlButton({ glyph, label, onClick }: { glyph: keyof typeof GLYPHS; label: string; onClick: () => void }) {
  return (
    <button type="button" className="media__btn" aria-label={label} title={label} onClick={onClick}>
      <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">
        {GLYPHS[glyph]}
      </svg>
    </button>
  )
}

/**
 * A silent, looping screen recording with its own controls (play / pause, seek, full screen). It plays only while in
 * view; under reduced motion it stays on its poster until the visitor presses Play. Nothing is downloaded before it is
 * needed.
 */
export function MediaFrame({ media, label }: { media: HomeMedia | null; label: string }) {
  const { t } = useT()
  const reduced = useReducedMotion()
  const video = useRef<HTMLVideoElement>(null)
  // null: follow the default (play unless reduced motion).
  const [wanted, setWanted] = useState<boolean | null>(null)
  const [inView, setInView] = useState(false)
  const playing = wanted ?? !reduced
  const frame = useRef<HTMLDivElement>(null)
  // Unknown (0) until the recording starts loading: the seek bar is disabled until then.
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [full, setFull] = useState(false)

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement !== null && document.fullscreenElement === frame.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  useEffect(() => {
    const el = video.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.4 })
    observer.observe(el)
    return () => observer.disconnect()
  }, [media])

  useEffect(() => {
    const el = video.current
    if (!el) return
    // Autoplay can be refused by the browser: the poster and the Play button remain.
    if (playing && inView)
      void el.play()?.catch((error: unknown) => {
        // Pausing while play() is pending rejects with AbortError: not a refusal.
        if ((error as Error).name !== 'AbortError') setWanted(false)
      })
    else if (!el.paused) el.pause()
  }, [playing, inView])

  if (!media) {
    return (
      <div className="media media--empty" role="img" aria-label={label}>
        <svg viewBox="0 0 320 200" focusable="false" aria-hidden="true">
          <rect className="media__win" x="10" y="10" width="300" height="180" rx="14" />
          <path className="media__rule" d="M10 42h300" />
          <rect className="media__bar" x="34" y="64" width="120" height="12" rx="6" />
          <rect className="media__bar" x="34" y="90" width="92" height="10" rx="5" />
          <rect className="media__bar" x="34" y="112" width="104" height="10" rx="5" />
          <rect className="media__mark" x="34" y="144" width="70" height="24" rx="12" />
          <rect className="media__card" x="180" y="62" width="106" height="106" rx="12" />
          <path className="media__line" d="M196 146l22-26 18 14 32-42" />
        </svg>
      </div>
    )
  }
  const toggle = () => setWanted(!playing)
  const seek = (to: number) => {
    setTime(to)
    if (video.current) video.current.currentTime = to
  }
  const toggleFull = () => {
    if (full) {
      void document.exitFullscreen?.()
      return
    }
    // iPhone Safari cannot make an element full screen, only the video itself (with its own controls).
    if (frame.current?.requestFullscreen) void frame.current.requestFullscreen().catch(() => {})
    else (video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)?.webkitEnterFullscreen?.()
  }
  return (
    <div className="media media--video" ref={frame}>
      <video
        ref={video}
        poster={media.poster}
        width={1280}
        height={800}
        muted
        loop
        playsInline
        preload="none"
        aria-label={label}
        onClick={toggle}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
      >
        <source src={media.webm} type="video/webm" />
        <source src={media.mp4} type="video/mp4" />
      </video>
      <div className="media__bar-ctl">
        <ControlButton glyph={playing ? 'pause' : 'play'} label={t(playing ? 'home.media.pause' : 'home.media.play')} onClick={toggle} />
        <input
          type="range"
          className="media__seek"
          min={0}
          max={duration || 1}
          step={0.1}
          value={Math.min(time, duration || 1)}
          disabled={!duration}
          aria-label={t('home.media.seek')}
          aria-valuetext={`${clock(time)} / ${clock(duration)}`}
          style={{ '--played': `${duration ? (Math.min(time, duration) / duration) * 100 : 0}%` } as CSSProperties}
          onChange={(e) => seek(Number(e.target.value))}
        />
        <span className="media__time" aria-hidden="true">
          {clock(time)} / {clock(duration)}
        </span>
        <ControlButton glyph={full ? 'shrink' : 'expand'} label={t(full ? 'home.media.exitFullscreen' : 'home.media.fullscreen')} onClick={toggleFull} />
      </div>
    </div>
  )
}
