import { useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Volume2, VolumeX, X } from 'lucide-react'
import { ConfirmDialog } from '../../../components/ui/Modal'
import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'
import { Brand } from '../../../layouts/Brand'
import { Seo } from '../../../seo'
import { ThemeToggle } from '../../../theme'
import type { AnswerSetting } from './answerModes'
import { AnswerModeButton } from './AnswerModeButton'
import type { useFeedbackSound } from './feedbackSound'
import { HeartsCounter } from './HeartsCounter'
import { PracticeProgressContext, ResultScreenContext, type PracticeProgress } from './practiceActive'
import { useExitLoader } from '../loading/loaderContext'

/**
 * The full-screen practice frame: logo and a few icon actions on top, the progress bar while a round is under way,
 * and a confirm before leaving it. Leaving returns to where the learner came from, else to `exitPath`.
 */
export function PracticeShell({ sound, exitPath, titleKey = 'flashcards.title', answer, children }: { sound: ReturnType<typeof useFeedbackSound>; exitPath: string; titleKey?: MessageKey; answer?: { value: AnswerSetting; onChange: (next: AnswerSetting) => void }; children: ReactNode }) {
  const { t } = useT()
  const SoundIcon = sound.enabled ? Volume2 : VolumeX
  const navigate = useNavigate()
  const location = useLocation()
  /** Set while a round is under way: shown as the progress bar, and leaving asks first. */
  const [progress, setProgress] = useState<PracticeProgress | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [onResult, setOnResult] = useState(false)
  const exitLoader = useExitLoader()
  // Leaving returns to wherever the learner came from; the practice hub only when this page was opened directly.
  const leave = () => {
    if (location.key === 'default') void navigate(exitPath)
    else void navigate(-1)
  }
  return (
    <div className="fcp">
      <Seo title={t(titleKey)} noindex canonicalPath={false} />
      <header className="fcp__header">
        <Brand />
        <div className="fcp__actions">
          {answer && <AnswerModeButton value={answer.value} onChange={answer.onChange} />}
          <button
            type="button"
            className="fcp__icon"
            aria-pressed={sound.enabled}
            aria-label={t(sound.enabled ? 'flashcards.soundOff' : 'flashcards.soundOn')}
            title={t(sound.enabled ? 'flashcards.soundOff' : 'flashcards.soundOn')}
            onClick={sound.toggle}
          >
            <SoundIcon size={18} aria-hidden="true" />
          </button>
          <ThemeToggle />
          <button
            type="button"
            className="fcp__icon"
            aria-label={t('flashcards.exit')}
            title={t('flashcards.exit')}
            onClick={() => {
              if (progress && (!progress.heart || progress.heart.answered)) return setConfirming(true)
              if (onResult) exitLoader()
              leave()
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </header>
      {progress && (
        <div className="fcp__progress">
          <HeartsCounter />
          <div className="fc-progress__track" role="progressbar" aria-label={t('flashcards.progress', { n: progress.n, total: progress.total })} aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.finished}>
            <div className="fc-progress__fill" style={{ width: `${(progress.finished / Math.max(1, progress.total)) * 100}%` }} />
            {progress.heart && <span className="fc-progress__pass" aria-hidden="true" style={{ left: `${(progress.heart.need / Math.max(1, progress.total)) * 100}%` }} />}
          </div>
          <span className="fc-progress__text">{t('flashcards.progress', { n: progress.n, total: progress.total })}</span>
        </div>
      )}
      <main className="fcp__main">
        <ResultScreenContext.Provider value={setOnResult}>
          <PracticeProgressContext.Provider value={setProgress}>{children}</PracticeProgressContext.Provider>
        </ResultScreenContext.Provider>
      </main>
      <ConfirmDialog
        open={confirming}
        destructive
        title={t('flashcards.exitConfirm.title')}
        description={progress?.heart ? t('heartRestore.exitText') : t('flashcards.exitConfirm.text')}
        confirmLabel={t('flashcards.exitConfirm.leave')}
        cancelLabel={t('flashcards.exitConfirm.stay')}
        onConfirm={leave}
        onCancel={() => setConfirming(false)}
      />
    </div>
  )
}
