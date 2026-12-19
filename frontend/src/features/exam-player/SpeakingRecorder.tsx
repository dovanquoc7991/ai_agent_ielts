import { useEffect, useRef, useState } from 'react'
import { Check, Mic, Pause, Play, RotateCcw, Square, Upload } from 'lucide-react'
import { getRecordingPlayback } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import type { SpeakingController, SpeakingQuestion, SpeakingSnapshot, TakeProblem, TakeView } from '../speaking/controller'
import { startCountdown, type Countdown } from '../speaking/countdown'
import { RecordingPlayer } from '../speaking/RecordingPlayer'
import { formatClock } from './logic/timer'

/** Seconds of the "3, 2, 1" cue between the end of the preparation time and the start of an automatic recording. */
const CUE_SECONDS = 3
/** The warning before the response time ends. */
const LIMIT_WARNING_MS = 10_000

const PROBLEM_KEY: Record<TakeProblem, MessageKey> = {
  take_limit: 'exam.speaking.takeProblem.take_limit',
  in_progress: 'exam.speaking.takeProblem.in_progress',
  closed: 'exam.speaking.takeProblem.closed',
  out_of_order: 'exam.speaking.takeProblem.out_of_order',
  create_failed: 'exam.speaking.takeProblem.create_failed',
  discard_failed: 'exam.speaking.takeProblem.discard_failed',
}

type Flow = { step: 'idle' } | { step: 'prep'; left: number } | { step: 'cue'; left: number }

/** The microphone pre-check: instructions, the permission request from a click, and a clear next step for every way it can fail. */
export function MicCheck({ controller, snapshot }: { controller: SpeakingController; snapshot: SpeakingSnapshot }) {
  const { t } = useT()
  const phase = snapshot.mic.phase
  const problem = phase === 'denied' ? 'denied' : phase === 'no_device' ? 'unavailable' : phase === 'insecure' ? 'insecureContext' : phase === 'unsupported' ? 'unsupported' : null
  return (
    <div className="xp-speak__check">
      <h2 className="xp-speak__h">{t('exam.speaking.check.title')}</h2>
      <p>{t('exam.speaking.check.intro')}</p>
      <ul className="xp-speak__tips">
        <li>{t('exam.speaking.check.tipAllow')}</li>
        <li>{t('exam.speaking.check.tipQuiet')}</li>
        <li>{t('exam.speaking.check.tipOpen')}</li>
      </ul>
      {problem && (
        <Alert tone="error" role="alert" title={t(`exam.speaking.problem.${problem}.title`)}>
          {t(`exam.speaking.problem.${problem}.text`)}
        </Alert>
      )}
      {phase === 'requesting' && (
        <p role="status" className="xp-speak__wait">
          {t('exam.speaking.check.checking')}
        </p>
      )}
      {phase !== 'unsupported' && phase !== 'insecure' && (
        <Button size="lg" leftIcon={<Mic size={18} aria-hidden="true" />} loading={phase === 'requesting'} onClick={() => void controller.checkMic()}>
          {phase === 'denied' || phase === 'no_device' ? t('exam.speaking.check.again') : t('exam.speaking.check.action')}
        </Button>
      )}
    </div>
  )
}

interface RecorderProps {
  question: SpeakingQuestion
  controller: SpeakingController
  snapshot: SpeakingSnapshot
  readOnly: boolean
}

/** What a screen reader hears when the state of the take changes (the running clock is never announced). */
function announcementFor(prev: string, next: string, take: TakeView): MessageKey | null {
  if (next === 'recording' && prev === 'paused') return 'exam.speaking.announce.resumed'
  if (next === 'recording') return 'exam.speaking.announce.recordingStarted'
  if (next === 'paused') return 'exam.speaking.announce.paused'
  if (next === 'stopping' || (next === 'uploading' && prev === 'recording')) {
    const reason = take.state.stopReason
    if (reason === 'limit') return 'exam.speaking.announce.limitReached'
    if (reason === 'device_lost') return 'exam.speaking.announce.deviceLost'
    if (reason === 'interrupted') return 'exam.speaking.announce.interrupted'
    return 'exam.speaking.announce.recordingStopped'
  }
  if (next === 'ready' && prev === 'stopping') return 'exam.speaking.announce.nothingRecorded'
  if (next === 'uploaded') return 'exam.speaking.announce.saved'
  if (next === 'failed') return 'exam.speaking.announce.uploadFailed'
  return null
}

/**
 * The recorder side of the Speaking workspace for one question: status row with a visible recording indicator, the
 * preparation countdown and 3-2-1 cue, large Start/Stop buttons, upload progress and retry, saved state with playback and
 * Record again. Nothing records without the indicator on screen, and an automatic start is always announced by the cue.
 */
export function SpeakingRecorder({ question, controller, snapshot, readOnly }: RecorderProps) {
  const { t } = useT()
  const take = snapshot.takes[question.id] ?? controller.view(question.id)
  const phase = take.state.phase
  const meta = snapshot.meta
  const maxTakes = meta?.max_takes ?? 1
  const canRerecord = take.takeNo < maxTakes
  const capturing = phase === 'recording' || phase === 'paused'

  const [flow, setFlow] = useState<Flow>({ step: 'idle' })
  const countdown = useRef<Countdown | null>(null)
  const [, tick] = useState(0)

  // Leaving the question (or the page) ends a preparation in progress and closes the microphone opened for it.
  useEffect(
    () => () => {
      countdown.current?.stop()
      controller.disarm()
    },
    [controller],
  )

  // The running clock repaints a few times a second while capturing.
  useEffect(() => {
    if (!capturing) return
    const id = setInterval(() => tick((n) => n + 1), 250)
    return () => clearInterval(id)
  }, [capturing])

  const elapsed = controller.elapsedMs(question.id)
  const leftMs = capturing ? Math.max(0, take.limitMs - elapsed) : 0

  // Announcements: one polite sentence per change that matters.
  const [seen, setSeen] = useState<string>(phase)
  const [limitWarned, setLimitWarned] = useState(false)
  const [message, setMessage] = useState('')
  if (seen !== phase) {
    setSeen(phase)
    const key = announcementFor(seen, phase, take)
    if (key) setMessage(t(key))
    if (phase === 'recording' && seen === 'ready') setLimitWarned(false)
  }
  if (capturing && !limitWarned && take.limitMs > 0 && leftMs <= LIMIT_WARNING_MS && take.limitMs > LIMIT_WARNING_MS) {
    setLimitWarned(true)
    setMessage(t('exam.speaking.announce.limitWarning'))
  }

  const beginCue = () => {
    setFlow({ step: 'cue', left: CUE_SECONDS })
    countdown.current = startCountdown({
      seconds: CUE_SECONDS,
      onTick: (left) => setFlow((f) => (f.step === 'cue' ? { step: 'cue', left } : f)),
      onDone: () => {
        setFlow({ step: 'idle' })
        setMessage(t('exam.speaking.announce.recordingStartedAuto'))
        void controller.start(question)
      },
    })
  }

  const beginPrep = async () => {
    if (!(await controller.arm())) return
    setMessage(t('exam.speaking.announce.prepStarted'))
    setFlow({ step: 'prep', left: question.prepSeconds })
    countdown.current = startCountdown({
      seconds: question.prepSeconds,
      onTick: (left) => setFlow((f) => (f.step === 'prep' ? { step: 'prep', left } : f)),
      onDone: beginCue,
    })
  }

  const skipPrep = () => {
    countdown.current?.stop()
    setFlow({ step: 'idle' })
    void controller.start(question)
  }

  const cancelFlow = () => {
    countdown.current?.stop()
    controller.disarm()
    setFlow({ step: 'idle' })
  }

  const upload = take.upload
  const pct = upload && upload.total > 0 ? Math.min(100, Math.floor((upload.sent / upload.total) * 100)) : 0
  const failure = upload?.failure ?? null
  const reason = take.state.stopReason
  const time = formatClock(Math.round((take.durationMs ?? elapsed) / 1000))

  const secs = (ms: number) => formatClock(Math.floor(ms / 1000))
  const { status, tone } = ((): { status: string; tone: 'idle' | 'recording' | 'busy' | 'ok' | 'bad' } => {
    if (flow.step === 'prep') return { status: t('exam.speaking.status.preparing', { time: formatClock(flow.left) }), tone: 'busy' }
    if (flow.step === 'cue') return { status: t('exam.speaking.cue', { n: flow.left }), tone: 'busy' }
    if (take.starting) return { status: t('exam.speaking.status.requesting'), tone: 'busy' }
    switch (phase) {
      case 'recording':
        return { status: t('exam.speaking.status.recording', { time: secs(elapsed) }), tone: 'recording' }
      case 'paused':
        return { status: t('exam.speaking.status.paused', { time: secs(elapsed) }), tone: 'busy' }
      case 'stopping':
        return { status: t('exam.speaking.status.stopping'), tone: 'busy' }
      case 'uploading':
        return { status: t('exam.speaking.status.uploading', { pct }), tone: 'busy' }
      case 'uploaded':
        return take.incomplete ? { status: t('exam.speaking.status.incomplete'), tone: 'bad' } : { status: t('exam.speaking.status.saved'), tone: 'ok' }
      case 'failed':
        return { status: t('exam.speaking.status.failed'), tone: 'bad' }
      case 'interrupted':
        return { status: t('exam.speaking.status.incomplete'), tone: 'bad' }
      default:
        return { status: t('exam.speaking.status.ready'), tone: 'idle' }
    }
  })()

  const hint =
    flow.step === 'prep'
      ? t('exam.speaking.hint.notRecording')
      : phase === 'recording' || phase === 'paused'
        ? t('exam.speaking.hint.recording')
        : phase === 'uploading'
          ? t('exam.speaking.hint.uploading')
          : phase === 'uploaded' && !take.incomplete
            ? t('exam.speaking.hint.saved')
            : phase === 'ready' && question.prepSeconds > 0
              ? t('exam.speaking.hint.readyPrep', { seconds: question.prepSeconds })
              : phase === 'ready'
                ? t('exam.speaking.hint.ready')
                : null

  const failureKey: MessageKey | null = failure
    ? failure.kind === 'auth'
      ? 'exam.speaking.failure.auth'
      : failure.kind === 'locked'
        ? 'exam.speaking.failure.locked'
        : failure.kind === 'rejected' || failure.kind === 'incomplete'
          ? 'exam.speaking.failure.rejected'
          : 'exam.speaking.failure.transient'
    : null
  const waitingNote =
    phase === 'uploading' || phase === 'recording'
      ? upload?.phase === 'offline'
        ? t('exam.speaking.upload.offline')
        : upload?.phase === 'retrying'
          ? t('exam.speaking.upload.retrying')
          : null
      : null
  const stoppedNote =
    reason === 'limit' && (phase === 'uploading' || phase === 'uploaded' || phase === 'failed')
      ? t('exam.speaking.stopped.limit')
      : reason === 'device_lost' && phase !== 'ready' && phase !== 'recording'
        ? t('exam.speaking.stopped.deviceLost', { time })
        : reason === 'interrupted' && (phase === 'uploading' || phase === 'uploaded' || phase === 'failed')
          ? t('exam.speaking.stopped.interrupted', { time })
          : null

  const canPlay = phase === 'uploaded' && meta?.playback_allowed === true && take.recording?.can_play === true
  const recordAgain =
    canRerecord && (phase === 'uploaded' || phase === 'failed' || phase === 'interrupted') ? (
      <Button variant="secondary" size="lg" leftIcon={<RotateCcw size={18} aria-hidden="true" />} disabled={readOnly} onClick={() => void controller.rerecord(question.id)}>
        {t('exam.speaking.action.rerecord')}
      </Button>
    ) : null

  return (
    <div className="xp-rec" data-phase={phase}>
      {/* The one place the state is announced: polite, one sentence per change, never the clock. */}
      <p role="status" aria-live="polite" className="visually-hidden">
        {message}
      </p>

      <div className={`xp-rec__status is-${tone}`}>
        {tone === 'recording' && <span className="xp-rec__dot" aria-hidden="true" />}
        {tone === 'ok' && <Check size={18} aria-hidden="true" />}
        <span className="xp-rec__label">{status}</span>
        {capturing && take.limitMs > 0 && (
          <span className="xp-rec__left">
            {t('exam.speaking.timer.left')}: {formatClock(Math.ceil(leftMs / 1000))}
          </span>
        )}
      </div>
      {flow.step === 'prep' && (
        <p className="xp-rec__timer">
          {t('exam.speaking.timer.prep')}: <strong>{formatClock(flow.left)}</strong>
        </p>
      )}
      {hint && <p className="xp-rec__hint">{hint}</p>}
      {phase === 'ready' && flow.step === 'idle' && question.responseSeconds > 0 && (
        <p className="xp-rec__hint">{t('exam.speaking.hint.limit', { time: formatClock(question.responseSeconds) })}</p>
      )}
      {maxTakes > 1 && <p className="xp-rec__hint">{t('exam.speaking.hint.takes', { used: take.takeNo, max: maxTakes })}</p>}

      {take.problem && (
        <Alert tone="error" role="alert">
          {t(PROBLEM_KEY[take.problem])}
        </Alert>
      )}
      {stoppedNote && <Alert tone="warning">{stoppedNote}</Alert>}
      {take.backgrounded && (phase === 'recording' || phase === 'paused' || phase === 'uploading' || phase === 'uploaded') && <Alert tone="warning">{t('exam.speaking.backgrounded')}</Alert>}
      {waitingNote && (
        <Alert tone="info" role="status">
          {waitingNote}
        </Alert>
      )}
      {(phase === 'failed' || (phase === 'uploading' && failureKey)) && failureKey && <Alert tone="error">{t(failureKey)}</Alert>}
      {(phase === 'interrupted' || (phase === 'uploaded' && take.incomplete)) && <Alert tone="warning">{t('exam.speaking.recovery.incomplete')}</Alert>}

      {phase === 'uploading' && (
        <progress className="xp-rec__progress" max={100} value={pct} aria-label={t('exam.speaking.upload.progress', { pct })} />
      )}

      <div className="xp-rec__actions">
        {phase === 'ready' && flow.step === 'idle' && !take.starting && (
          <Button
            size="lg"
            fullWidth
            leftIcon={<Mic size={20} aria-hidden="true" />}
            disabled={readOnly}
            onClick={() => (question.prepSeconds > 0 ? void beginPrep() : void controller.start(question))}
          >
            {question.prepSeconds > 0 ? t('exam.speaking.action.startPrep') : t('exam.speaking.action.start')}
          </Button>
        )}
        {flow.step === 'prep' && (
          <>
            <Button size="lg" fullWidth leftIcon={<Mic size={20} aria-hidden="true" />} onClick={skipPrep}>
              {t('exam.speaking.action.skipPrep')}
            </Button>
            <Button size="lg" fullWidth variant="secondary" onClick={cancelFlow}>
              {t('exam.speaking.action.cancelPrep')}
            </Button>
          </>
        )}
        {flow.step === 'cue' && (
          <Button size="lg" fullWidth variant="danger" leftIcon={<Square size={18} aria-hidden="true" />} onClick={cancelFlow}>
            {t('exam.speaking.action.stop')}
          </Button>
        )}
        {take.starting && <Button size="lg" fullWidth loading disabled>{t('exam.speaking.status.requesting')}</Button>}
        {capturing && (
          <>
            <Button size="lg" fullWidth variant="danger" leftIcon={<Square size={18} aria-hidden="true" />} onClick={() => controller.stop()}>
              {t('exam.speaking.action.stop')}
            </Button>
            {meta?.pausable ? (
              <Button
                size="lg"
                fullWidth
                variant="secondary"
                leftIcon={phase === 'paused' ? <Play size={18} aria-hidden="true" /> : <Pause size={18} aria-hidden="true" />}
                onClick={() => (phase === 'paused' ? controller.resume() : controller.pause())}
              >
                {phase === 'paused' ? t('exam.speaking.action.resume') : t('exam.speaking.action.pause')}
              </Button>
            ) : null}
          </>
        )}
        {phase === 'failed' && !failure?.permanent && (
          <Button size="lg" fullWidth leftIcon={<Upload size={18} aria-hidden="true" />} onClick={() => controller.retry(question.id)}>
            {t('exam.speaking.action.retry')}
          </Button>
        )}
        {recordAgain}
      </div>

      {canPlay && take.recording && (
        <div className="xp-rec__playback">
          <RecordingPlayer load={() => getRecordingPlayback(take.recording?.id ?? '')} label={t('exam.speaking.playback')} />
        </div>
      )}
    </div>
  )
}
