import { useEffect, useRef } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import type { Counts } from './logic/content'
import { ruleKeys } from './logic/rules'
import type { PlayerFlags } from './logic/config'

/** "Submit your answers?" Cancel takes the initial focus (alertdialog rule); while pending nothing can dismiss it. */
export function SubmissionConfirmationDialog({
  open,
  counts,
  pending,
  onConfirm,
  onCancel,
}: {
  open: boolean
  counts: Counts
  pending: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const { t } = useT()
  return (
    <ConfirmDialog
      open={open}
      title={t('exam.submit.confirmTitle')}
      description={t('exam.submit.confirmBody', { answered: counts.answered, unanswered: counts.unanswered, flagged: counts.flagged })}
      confirmLabel={t('exam.submit.button')}
      cancelLabel={t('common.cancel')}
      loading={pending}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>{t('exam.submit.consequence')}</p>
      {pending && (
        <p role="status" className="xp-hint">
          {t('exam.submit.pending')}
        </p>
      )}
    </ConfirmDialog>
  )
}

/** Neutral exit confirmation; the copy depends on whether a deadline keeps running, not on the mode name. */
export function ExamExitDialog({
  open,
  timed,
  busy,
  onStay,
  onLeave,
}: {
  open: boolean
  timed: boolean
  busy: boolean
  onStay: () => void
  onLeave: () => void
}) {
  const { t } = useT()
  return (
    <ConfirmDialog
      open={open}
      title={t('exam.exit.title')}
      description={timed ? t('exam.exit.bodyTimed') : t('exam.exit.bodyUntimed')}
      confirmLabel={t('exam.exit.leave')}
      cancelLabel={t('exam.exit.stay')}
      loading={busy}
      onConfirm={onLeave}
      onCancel={onStay}
    />
  )
}

/** Time is up. Not dismissible; the server already ended (and graded) the attempt. */
export function ExpiredDialog({ open, resultHref }: { open: boolean; resultHref: string }) {
  const { t } = useT()
  return (
    <Modal
      open={open}
      onClose={() => {}}
      dismissible={false}
      showClose={false}
      role="alertdialog"
      size="sm"
      title={t('exam.expired.title')}
      description={t('exam.expired.body')}
      footer={
        <Button to={resultHref} variant="primary">
          {t('exam.result.view')}
        </Button>
      }
    />
  )
}

/** Another window resumed this attempt. This tab stops writing until the candidate chooses to continue here. */
export function TakenOverDialog({
  open,
  busy,
  failed,
  onContinue,
  onLeave,
}: {
  open: boolean
  busy: boolean
  failed: boolean
  onContinue: () => void
  onLeave: () => void
}) {
  const { t } = useT()
  return (
    <Modal
      open={open}
      onClose={() => {}}
      dismissible={false}
      showClose={false}
      role="alertdialog"
      size="sm"
      title={t('exam.takenOver.title')}
      description={t('exam.takenOver.body')}
      footer={
        <>
          <Button variant="secondary" onClick={onLeave} disabled={busy}>
            {t('exam.takenOver.leave')}
          </Button>
          <Button variant="primary" onClick={onContinue} loading={busy}>
            {t('exam.takenOver.continue')}
          </Button>
        </>
      }
    >
      {failed && <Alert tone="error">{t('exam.takenOver.failed')}</Alert>}
    </Modal>
  )
}

/** Rules, legend and help (opened from the header). Also serves as the in-exam instructions page. */
export function ExamHelpDialog({ open, flags, timed, hasAudio = true, onClose }: { open: boolean; flags: PlayerFlags; timed: boolean; hasAudio?: boolean; onClose: () => void }) {
  const { t } = useT()
  const legend: MessageKey[] = ['exam.nav.answered', 'exam.nav.unanswered', 'exam.nav.flagged', 'exam.nav.current']
  return (
    <Modal open={open} onClose={onClose} title={t('exam.help.title')} size="md" footer={<Button onClick={onClose}>{t('common.close')}</Button>}>
      <h3 className="xp-help__h">{t('exam.help.rules')}</h3>
      <ul className="xp-rules">
        {ruleKeys(flags, timed, hasAudio).map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
      <h3 className="xp-help__h">{t('exam.nav.legend')}</h3>
      <ul className="xp-rules">
        {legend.map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
    </Modal>
  )
}

/** Full-page state inside the layout once the attempt has ended (no way back into the exam). */
export function EndedScreen({
  outcome,
  resultHref,
  dashboardHref,
}: {
  outcome: 'submitted' | 'expired' | 'abandoned'
  resultHref: string
  dashboardHref: string
}) {
  const { t } = useT()
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    headingRef.current?.focus()
  }, [])
  return (
    <section className="xp-ended" aria-labelledby="xp-ended-title">
      <CheckCircle2 size={48} aria-hidden="true" className="xp-ended__icon" />
      <h2 id="xp-ended-title" ref={headingRef} tabIndex={-1} className="xp-ended__title">
        {outcome === 'submitted' ? t('exam.submitted.title') : outcome === 'expired' ? t('exam.expired.title') : t('exam.abandoned.title')}
      </h2>
      <p>{outcome === 'submitted' ? t('exam.submitted.body') : outcome === 'expired' ? t('exam.expired.endedBody') : t('exam.abandoned.body')}</p>
      <div className="xp-ended__actions">
        {outcome !== 'abandoned' && (
          <Button to={resultHref} variant="primary">
            {t('exam.result.view')}
          </Button>
        )}
        <Button to={dashboardHref} variant={outcome === 'abandoned' ? 'primary' : 'secondary'}>
          {t('exam.submitted.back')}
        </Button>
      </div>
    </section>
  )
}
