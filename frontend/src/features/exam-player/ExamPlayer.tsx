import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { grantMedia, type MediaGrant, type StudentAttempt } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { useAuth } from '../auth/authContext'
import { useLoader, useLoaderHold } from '../practice/loading/loaderContext'
import { SKILL_KEY } from '../exams/labels'
import { ExamExitDialog, ExamHelpDialog, ExpiredDialog, SubmissionConfirmationDialog, EndedScreen, TakenOverDialog } from './dialogs'
import { ExamFooter } from './ExamFooter'
import { ExamHeader } from './ExamHeader'
import { ExamPlayerLayout } from './ExamPlayerLayout'
import { attemptResultPath, EXAMS_PATH } from './paths'
import { ExamTimer, type Announce } from './ExamTimer'
import { ExamWorkspace } from './ExamWorkspace'
import { OptionsDialog } from './OptionsDialog'
import { audioAction, audioSummary, type AudioState } from './logic/audio'
import { readDisplay, writeDisplay, type DisplaySettings } from './logic/display'
import { connectionOf, saveIndicatorOf } from './logic/playerMachine'
import { SPEAKING_ENABLED } from './logic/release'
import { isUnsaved } from '../speaking/recorderMachine'
import { useSpeakingController, SpeakingContext, useSpeakingSnapshot } from '../speaking/useSpeaking'
import { MediaGrantContext, type GrantMedia, type MediaGrants } from './mediaContext'
import type { PreviewMode } from './previewAdapter'
import { ConnectionIndicator, SaveStatusIndicator } from './StatusIndicators'
import { SubmissionSummary } from './SubmissionSummary'
import { useAttemptHeartbeat } from './useAttemptHeartbeat'
import { AnnotationsContext, useAnnotations } from './useAnnotations'
import { useExamSession } from './useExamSession'

const LEAVE_FLUSH_MS = 3000
/** A submit waits this long for the recordings to finish uploading. */
const UPLOAD_WAIT_MS = 45_000

/**
 * The running exam: header, workspace (or review), footer, dialogs and live regions around one session. With `preview`
 * (admin, read-only) it is the same screen fed by the admin preview: answers stay in the browser, nothing is saved or
 * submitted, the media comes from the admin file endpoint and leaving goes back to the admin page.
 */
export function ExamPlayer({ attempt, clientId, preview }: { attempt: StudentAttempt; clientId: string; preview?: PreviewMode }) {
  const { t } = useT()
  const navigate = useNavigate()
  const session = useExamSession(attempt, clientId, preview !== undefined)
  const { state, flags, model, current, clock, dispatch } = session

  // Speaking: one recorder controller for the whole attempt (it must outlive the workspace: the review screen replaces it).
  const hasSpeaking = SPEAKING_ENABLED && preview === undefined && model.questions.some((q) => q.group.skill === 'SPEAKING')
  const speaking = useSpeakingController(attempt.id, hasSpeaking, session.markRecorded)
  const speakingState = useSpeakingSnapshot(speaking)
  const [uploadsWaiting, setUploadsWaiting] = useState(false)
  const [uploadsBlocked, setUploadsBlocked] = useState(false)
  const recordingsFailed = Object.values(speakingState.takes).some((take) => take.state.phase === 'failed')
  const recordingsPending = Object.values(speakingState.takes).some((take) => isUnsaved(take.state.phase))

  const [live, setLive] = useState({ polite: '', assertive: '' })
  const announce = useCallback<Announce>((kind, text) => {
    // A repeated sentence is not re-read unless the region content changes.
    setLive((prev) => ({ ...prev, [kind]: prev[kind] === text ? `${text}​` : text }))
  }, [])

  const announceAnnotation = useCallback(
    (kind: 'added' | 'removed' | 'noteAdded' | 'noteRemoved') => {
      const text = {
        added: t('exam.annotations.announce.added'),
        removed: t('exam.annotations.announce.removed'),
        noteAdded: t('exam.annotations.announce.noteAdded'),
        noteRemoved: t('exam.annotations.announce.noteRemoved'),
      }[kind]
      announce('polite', text)
    },
    [announce, t],
  )
  const annotations = useAnnotations(attempt.id, announceAnnotation)
  // The attempt is over: its highlights and notes are removed from this device.
  const { clear: clearAnnotations } = annotations
  useEffect(() => {
    if (state.phase === 'submitted' || state.phase === 'expired' || state.phase === 'abandoned') clearAnnotations()
  }, [state.phase, clearAnnotations])
  const { user } = useAuth()
  const [audioStates, setAudioStates] = useState<Record<string, AudioState>>({})
  const [audioTouched, setAudioTouched] = useState(false)
  const audioRunners = useRef<Record<string, () => void>>({})
  const onAudioRunner = useCallback((partKey: string, run: () => void) => {
    audioRunners.current[partKey] = run
  }, [])
  const onAudioState = useCallback((partKey: string, audio: AudioState) => {
    setAudioStates((prev) => (prev[partKey] === audio ? prev : { ...prev, [partKey]: audio }))
    if (audio !== 'idle') setAudioTouched(true)
  }, [])

  const [confirmOpen, setConfirmOpen] = useState(false)
  const [exitOpen, setExitOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [optionsOpen, setOptionsOpen] = useState(false)
  // Read synchronously on the first render, so the saved contrast and text size are there before the first paint.
  const [display, setDisplay] = useState<DisplaySettings>(() => readDisplay())
  const updateDisplay = (patch: Partial<DisplaySettings>) => {
    const next = { ...display, ...patch }
    setDisplay(next)
    writeDisplay(next)
  }
  const [claiming, setClaiming] = useState(false)
  const [claimFailed, setClaimFailed] = useState(false)
  const [submitTried, setSubmitTried] = useState(false)
  const loader = useLoader()
  const submitting = useRef(false)
  useLoaderHold(state.phase === 'submitting')

  // A grant the server refuses as expired/closed ends the attempt exactly like a refused save does.
  const { settleFromError } = session
  const audioGrant = useCallback<GrantMedia>(
    async (mediaId) => {
      try {
        return await grantMedia(attempt.id, mediaId, clientId)
      } catch (err) {
        settleFromError(err)
        throw err
      }
    },
    [attempt.id, clientId, settleFromError],
  )
  const imageGrants = useRef(new Map<string, Promise<MediaGrant>>())
  const imageGrant = useCallback<MediaGrants['image']>(
    (mediaId, fresh = false) => {
      const known = imageGrants.current.get(mediaId)
      if (known && !fresh) return known
      const asked = audioGrant(mediaId)
      imageGrants.current.set(mediaId, asked)
      asked.catch(() => {
        if (imageGrants.current.get(mediaId) === asked) imageGrants.current.delete(mediaId)
      })
      return asked
    },
    [audioGrant],
  )
  const grants = useMemo<MediaGrants>(() => preview?.grants ?? { audio: audioGrant, image: imageGrant }, [preview?.grants, audioGrant, imageGrant])

  const currentPartKey = model.parts[current?.partIndex ?? 0]?.key
  // A full mock runs Listening then Reading: a Reading part has no recordings to report on or control.
  const inReading = model.questions.find((q) => q.partIndex === (current?.partIndex ?? 0))?.group.skill === 'READING'
  const inQuestions = state.phase === 'in_progress' && !inReading
  // The part whose recording is running (or paused), otherwise the one the candidate is in.
  const audioKey = Object.entries(audioStates).find(([, st]) => st === 'playing' || st === 'loading' || st === 'paused')?.[0] ?? currentPartKey
  const action = audioKey ? audioAction(audioStates[audioKey], flags.audio) : null
  const connection = connectionOf(state)
  const indicator = saveIndicatorOf(state)
  const active = state.phase === 'in_progress' || state.phase === 'reviewing' || state.phase === 'submitting'
  const timed = flags.timer.countdown && clock.deadline !== null
  const resultHref = attemptResultPath(attempt.id)
  // Study time (active time only); never in the admin preview, and not while another window holds the attempt.
  useAttemptHeartbeat(attempt.id, preview === undefined && (state.phase === 'in_progress' || state.phase === 'reviewing') && !state.takenOver)

  // Section change that locks the section left behind (a full mock: Listening, then Reading).
  const pending = session.pendingTarget
  const fromSkill = model.parts[current?.partIndex ?? 0]?.sectionSkill
  const toSkill = pending ? model.parts[pending.partIndex]?.sectionSkill : null
  const fromName = fromSkill ? t(SKILL_KEY[fromSkill]) : ''
  const toName = toSkill ? t(SKILL_KEY[toSkill]) : ''

  useEffect(() => {
    if (state.reconnected) announce('polite', t('exam.connection.restoredAnnounce'))
  }, [state.reconnected, announce, t])

  /** From the confirmation straight to the result, behind the loading screen. */
  const confirmSubmit = async () => {
    if (submitting.current) return
    submitting.current = true
    // Recordings first: a submit locks the attempt, and audio that is still uploading would arrive after the lock.
    if (speaking?.hasUnsaved()) {
      setUploadsBlocked(false)
      setUploadsWaiting(true)
      const saved = await speaking.flush(UPLOAD_WAIT_MS)
      setUploadsWaiting(false)
      if (!saved) {
        setUploadsBlocked(true)
        setConfirmOpen(false)
        submitting.current = false
        return
      }
    }
    setUploadsBlocked(false)
    loader.play()
    const result = await session.submit()
    submitting.current = false
    setConfirmOpen(false)
    // Failed, or the time had already ended: stay, so the message or the "Time is up" outcome is seen.
    if (result?.attempt.status === 'SUBMITTED') void navigate(resultHref)
    else loader.hide()
  }

  const leave = async () => {
    if (preview) {
      navigate(preview.exitTo)
      return
    }
    setLeaving(true)
    await Promise.race([Promise.all([session.flushNow(), speaking?.flush(LEAVE_FLUSH_MS)]), new Promise<void>((resolve) => setTimeout(resolve, LEAVE_FLUSH_MS))])
    navigate(EXAMS_PATH)
  }

  const claim = async () => {
    setClaiming(true)
    setClaimFailed(false)
    try {
      await session.continueHere()
    } catch {
      setClaimFailed(true)
    } finally {
      setClaiming(false)
    }
  }

  const statusNotices = active && (
    <>
      {state.restored && (
        <Alert tone="info" onDismiss={() => dispatch({ type: 'DISMISS_NOTICES' })}>
          {t('exam.player.restored')}
        </Alert>
      )}
      {state.reconnected && indicator === 'saved' && (
        <Alert tone="success" role="none" onDismiss={() => dispatch({ type: 'DISMISS_NOTICES' })}>
          {t('exam.connection.restored')}
        </Alert>
      )}
      {connection !== 'online' && indicator !== 'failed' && <Alert tone="warning">{t('exam.connection.offlineNotice')}</Alert>}
      {session.timeUp && <Alert tone="warning" role="status">{t('exam.timer.finishing')}</Alert>}
      {state.writesRefused ? (
        <Alert tone="error">{t('exam.save.refusedNotice')}</Alert>
      ) : (
        indicator === 'failed' && <Alert tone="error">{t('exam.save.failedNotice')}</Alert>
      )}
      {uploadsWaiting && (
        <Alert tone="info" role="status">
          {t('exam.speaking.submit.waiting')}
        </Alert>
      )}
      {((uploadsBlocked && recordingsPending) || recordingsFailed) && (
        <Alert tone="error">{t('exam.speaking.submit.blocked')}</Alert>
      )}
      {state.save.rejected > 0 && <Alert tone="warning">{t('exam.save.rejected', { n: state.save.rejected })}</Alert>}
    </>
  )
  const notices = preview ? (
    <>
      {preview.banner(session)}
      {submitTried && (
        <Alert tone="info" role="status">
          {t('exams.studentPreview.submitDisabled')}
        </Alert>
      )}
      {statusNotices}
    </>
  ) : (
    statusNotices
  )

  const body =
    state.phase === 'submitted' || state.phase === 'abandoned' ? (
      <EndedScreen outcome={state.phase} resultHref={resultHref} dashboardHref="/dashboard" />
    ) : state.phase === 'closed' ? (
      <div className="xp-loading" role="status">
        <span className="visually-hidden">{t('exam.player.loading')}</span>
        <Skeleton variant="card" />
      </div>
    ) : state.phase === 'reviewing' || state.phase === 'submitting' ? (
      <SubmissionSummary
        session={session}
        failure={state.submitFailure}
        onReturn={() => dispatch({ type: 'CLOSE_REVIEW' })}
        onSubmit={() => (preview ? setSubmitTried(true) : setConfirmOpen(true))}
      />
    ) : (
      <ExamWorkspace session={session} onAudioState={onAudioState} onAudioRunner={onAudioRunner} audioGate={preview === undefined && !audioTouched} />
    )

  return (
    <AnnotationsContext.Provider value={annotations}>
    <MediaGrantContext.Provider value={grants}>
      <SpeakingContext.Provider value={speaking}>
      <ExamPlayerLayout
        display={display}
        polite={live.polite}
        assertive={live.assertive}
        notices={notices}
        header={
          <ExamHeader
            candidate={user?.name ?? ''}
            // The players live in the workspace: with the review screen open there is no audio to report on.
            audio={inQuestions ? audioSummary(audioStates, currentPartKey) : null}
            audioAction={inQuestions && !session.readOnly ? action : null}
            onAudioAction={() => audioKey && audioRunners.current[audioKey]?.()}
            timer={active && timed && clock.deadline ? <ExamTimer deadline={clock.deadline} offsetMs={clock.offsetMs} onTimeUp={() => void session.onTimeUp()} announce={announce} /> : null}
            status={
              <>
                <ConnectionIndicator connection={connection} />
                <SaveStatusIndicator indicator={indicator} />
              </>
            }
            onOptions={() => setOptionsOpen(true)}
            notes={state.phase === 'in_progress' && inReading ? { open: annotations.panelOpen, count: annotations.count, onToggle: () => annotations.setPanelOpen(!annotations.panelOpen) } : undefined}
          />
        }
        footer={active ? <ExamFooter session={session} onReview={() => dispatch({ type: 'OPEN_REVIEW' })} /> : null}
        overlays={
          <>
          <OptionsDialog
            open={optionsOpen}
            onClose={() => setOptionsOpen(false)}
            display={display}
            onDisplay={updateDisplay}
            onSubmission={() => dispatch({ type: 'OPEN_REVIEW' })}
            onHelp={() => setHelpOpen(true)}
            onExit={() => (preview ? void leave() : setExitOpen(true))}
          />
          <SubmissionConfirmationDialog
            open={confirmOpen && (state.phase === 'reviewing' || state.phase === 'submitting')}
            counts={session.counts}
            pending={state.phase === 'submitting' || uploadsWaiting}
            onConfirm={() => void confirmSubmit()}
            onCancel={() => setConfirmOpen(false)}
          />
          <ExamExitDialog open={exitOpen} timed={timed} busy={leaving} onStay={() => setExitOpen(false)} onLeave={() => void leave()} />
          <ExamHelpDialog open={helpOpen} flags={flags} timed={timed} hasAudio={model.parts.some((p) => p.passage?.audio)} onClose={() => setHelpOpen(false)} />
          <ConfirmDialog
            open={pending !== null && active}
            title={t('exam.section.confirmTitle', { next: toName })}
            description={t('exam.section.confirmText', { current: fromName })}
            confirmLabel={t('exam.section.confirm', { next: toName })}
            cancelLabel={t('exam.section.stay', { current: fromName })}
            onConfirm={session.confirmSection}
            onCancel={session.cancelSection}
          />
          <ExpiredDialog open={state.phase === 'expired'} resultHref={resultHref} />
          <TakenOverDialog open={state.takenOver && active} busy={claiming} failed={claimFailed} onContinue={() => void claim()} onLeave={() => navigate(EXAMS_PATH)} />
          </>
        }
      >
        {body}
      </ExamPlayerLayout>
      </SpeakingContext.Provider>
    </MediaGrantContext.Provider>
    </AnnotationsContext.Provider>
  )
}
