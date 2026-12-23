import type { ReactNode } from 'react'
import { Menu as MenuIcon, SquarePen, Volume2 } from 'lucide-react'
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
  /** Reading: the button that opens the Notes panel (with the number of notes); absent elsewhere. */
  notes?: { open: boolean; count: number; onToggle: () => void }
}

const ACTION_KEY = { pause: 'exam.audio.pause', resume: 'exam.audio.resume', replay: 'exam.audio.playAgain', play: 'exam.audio.play' } as const

/**
 * One slim bar: the site logo (not a link, leaving is only through the exit dialog), the "Test taker ID" label with the
 * audio status below it, the timer in the centre, and on the right the save and connection icons and the button that
 * opens the Options panel. The audio line is the only audio control: it looks like plain text and, when the config
 * allows, pauses, resumes or replays the recording.
 */
export function ExamHeader({ candidate, audio, audioAction, onAudioAction, timer, status, onOptions, notes }: Props) {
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
          <MenuIcon size={26} strokeWidth={3.5} aria-hidden="true" />
        </Button>
        {notes && (
          <button type="button" id="xp-notes-toggle" className="xp-header__notes" aria-expanded={notes.open} aria-controls="xp-notes" aria-label={t('exam.annotations.title')} title={t('exam.annotations.title')} onClick={notes.onToggle}>
            <SquarePen size={24} strokeWidth={2.25} aria-hidden="true" />
            {notes.count > 0 && <span className="xp-header__notescount">{notes.count}</span>}
          </button>
        )}
      </div>
    </header>
  )
}
