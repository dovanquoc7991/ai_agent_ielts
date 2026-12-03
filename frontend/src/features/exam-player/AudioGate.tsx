import { useEffect, useRef, type KeyboardEvent } from 'react'
import { CirclePlay, Headphones } from 'lucide-react'
import { useT } from '../../i18n/i18nContext'
import type { PlayerFlags } from './logic/config'
import { gateKey } from './logic/rules'

/**
 * Covers the page until the candidate starts the audio. Pressing Play is the user gesture the browser needs to start
 * sound, and it is the same start as the Play button of the audio bar (one grant, play-once rules unchanged). The
 * wording follows the attempt's audio flags. Focus starts on Play and stays there (the only control).
 */
export function AudioGate({ audio, onPlay }: { audio: PlayerFlags['audio']; onPlay: () => void }) {
  const { t } = useT()
  const play = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    play.current?.focus()
  }, [])
  const trap = (e: KeyboardEvent) => {
    if (e.key === 'Tab') e.preventDefault()
  }
  return (
    <div className="xp-gate" role="dialog" aria-modal="true" aria-labelledby="xp-gate-text" onKeyDown={trap}>
      <Headphones className="xp-gate__icon" size={96} aria-hidden="true" />
      <p id="xp-gate-text" className="xp-gate__text">
        {t(gateKey(audio))}
      </p>
      <p className="xp-gate__text">{t('exam.gate.continue')}</p>
      <button ref={play} type="button" className="xp-gate__play" onClick={onPlay}>
        <CirclePlay size={22} aria-hidden="true" />
        {t('exam.gate.play')}
      </button>
    </div>
  )
}
