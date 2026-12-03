import type { ReactNode } from 'react'
import { Menu as MenuIcon, Volume2 } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { useSiteInfo } from '../../layouts/siteInfo'
import type { AudioAction, AudioHeaderStatus } from './logic/audio'

interface Props {
  /** Name of the signed-in candidate: not shown, it is the tooltip and the screen-reader text of the label. */
  candidate: string
  /** Audio status of the exam; null when no part has audio. */
  audio: AudioHeaderStatus | null
  /** What the audio line does when pressed (pause, resume, replay, play); null when it only reports. */
  audioAction: AudioAction | null
  onAudioAction: () => void
  /** Timer zone (centre). */
  timer?: ReactNode
  /** Save and connection indicators (icons). */
  status: ReactNode
  /** Opens the Options panel (submission page, contrast, text size, theme, language, help, exit). */
  onOptions: () => void
}

const ACTION_KEY = { pause: 'exam.audio.pause', resume: 'exam.audio.resume', replay: 'exam.audio.playAgain', play: 'exam.audio.play' } as const

/**
 * One slim bar: the site logo (not a link, leaving is only through the exit dialog), the "Test taker ID" label with the
 * audio status below it, the timer in the centre, and on the right the save and connection icons and the button that
 * opens the Options panel. The audio line is the only audio control: it looks like plain text and, when the config
 * allows, pauses, resumes or replays the recording.
 */
export function ExamHeader({ candidate, audio, audioAction, onAudioAction, timer, status, onOptions }: Props) {
  const { t } = useT()
  const { siteName, logoSrc } = useSiteInfo()
  const statusText = audio ? t(`exam.header.audio.${audio}`) : ''
  const actionText = audioAction ? t(ACTION_KEY[audioAction]) : ''

  return (
    <header className="xp-header">
      <div className="xp-header__id">
        <img className="xp-header__logo" src={logoSrc} alt={siteName} height={32} decoding="async" />
        <div className="xp-header__taker" title={candidate || undefined}>
          <p className="xp-header__who">
            <strong>{t('exam.header.testTaker')}</strong>
            {candidate && <span className="visually-hidden">{`: ${candidate}`}</span>}
          </p>
          {audio &&
            (audioAction ? (
              <button type="button" className="xp-header__audio xp-header__audio--action" title={actionText} onClick={onAudioAction}>
                <Volume2 size={14} aria-hidden="true" />
                <span>{statusText}</span>
                <span className="visually-hidden">{`. ${actionText}`}</span>
              </button>
            ) : (
              <p className="xp-header__audio">
                <Volume2 size={14} aria-hidden="true" />
                <span>{statusText}</span>
              </p>
            ))}
        </div>
      </div>
      <div className="xp-header__timer">{timer}</div>
      <div className="xp-header__right">
        <div className="xp-header__status">{status}</div>
        <Button variant="ghost" size="sm" iconOnly aria-label={t('exam.options.title')} title={t('exam.options.title')} onClick={onOptions}>
          <MenuIcon size={24} aria-hidden="true" />
        </Button>
      </div>
    </header>
  )
}
