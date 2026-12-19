import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  getAttempt,
  isApiError,
  resumeAttempt,
  saveAnswers,
  submitAttempt,
  type StudentAttempt,
  type StudentAttemptResult,
} from '../../api'
import { AutosaveQueue, MAX_BATCH } from './logic/autosave'
import { resolveFlags } from './logic/config'
import { answersFromServer, buildContent, countAnswers, crossesSection, navStatuses, type AnswerMap } from './logic/content'
import { initialPlayerState, playerReducer, type SubmitFailure } from './logic/playerMachine'
import { clockOffset, remainingSeconds } from './logic/timer'

/** How long a submit waits for the autosave queue before attaching what is still queued to the submit request. */
const FLUSH_BEFORE_SUBMIT_MS = 3000
/** After the local clock hits zero the server may still accept writes for `grace_seconds`: ask again this often. */
const TIME_UP_POLL_MS = 1500
/** Past the grace window the answer is only a matter of time (or of the network): ask less often. */
const TIME_UP_SLOW_POLL_MS = 5000
/** The queue is given this long to send what is left when the player goes away, then all retrying stops. */
const RELEASE_QUEUE_MS = 3000

/** Stands for "has a saved recording" in the answer map of a Speaking question (never sent to the server). */
const RECORDED_VALUE = 'recorded'

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Player outcome of an attempt that is no longer in progress. */
export const outcomeOf = (status: StudentAttempt['status']): 'submitted' | 'expired' | 'abandoned' =>
  status === 'EXPIRED' ? 'expired' : status === 'ABANDONED' ? 'abandoned' : 'submitted'

export interface SessionClock {
  offsetMs: number
  deadline: string | null
}

/**
 * Owns one running attempt: answers, current question, autosave queue, clock, player phase and the actions the
 * shell calls. The attempt passed in must be IN_PROGRESS (it carries `content`).
 * `preview` is the admin preview: answers and flags stay local and nothing is ever queued, so no request is made.
 */
export function useExamSession(attempt: StudentAttempt, clientId: string, preview = false) {
  const content = attempt.content
  const model = useMemo(() => buildContent(content ?? { sections: [] }), [content])
  const flags = useMemo(() => resolveFlags(attempt.config, attempt.deadline_at !== null), [attempt.config, attempt.deadline_at])

  const [answers, setAnswers] = useState<AnswerMap>(() => answersFromServer(attempt.answers))
  const [currentId, setCurrentId] = useState<string | null>(() => {
    const saved = attempt.last_position?.question_id
    return model.questions.find((q) => q.id === saved)?.id ?? model.questions[0]?.id ?? null
  })
  const [focusSeq, setFocusSeq] = useState(0)
  const [clock, setClock] = useState<SessionClock>(() => ({
    offsetMs: clockOffset(attempt.server_now, Date.now()),
    deadline: attempt.deadline_at,
  }))
  const [timeUp, setTimeUp] = useState(false)
  const [state, dispatch] = useReducer(playerReducer, undefined, () =>
    playerReducer(initialPlayerState(typeof navigator === 'undefined' ? true : navigator.onLine), {
      type: 'LOADED',
      restored: attempt.answers.some((a) => a.value !== null && a.value !== ''),
    }),
  )

  const positionRef = useRef<{ question_id: string; number: number; part: number } | null>(null)
  const submittingRef = useRef(false)
  const timeUpRef = useRef(false)
  const lookingUpRef = useRef(false)
  const aliveRef = useRef(true)
  const phaseRef = useRef(state.phase)
  useEffect(() => {
    phaseRef.current = state.phase
  })

  /** The server says the attempt ended: show how (submitted, time ended, abandoned). */
  const endWith = useCallback((status: StudentAttempt['status']) => {
    dispatch({ type: 'LOAD_ENDED', outcome: outcomeOf(status) })
  }, [])

  /** A write or a grant was refused as closed (409 attempt_closed): look up what really happened. */
  const lookUpOutcome = useCallback(() => {
    if (lookingUpRef.current) return
    lookingUpRef.current = true
    void getAttempt(attempt.id).then(
      (fresh) => endWith(fresh.status),
      () => endWith('SUBMITTED'),
    ).finally(() => {
      lookingUpRef.current = false
    })
  }, [attempt.id, endWith])

  /** Routes the 409s every attempt call can return (grants, submit) to the same outcome path as autosave. */
  const settleFromError = useCallback(
    (err: unknown) => {
      if (!isApiError(err) || err.status !== 409) return
      if (err.reason === 'attempt_expired') dispatch({ type: 'EXPIRED' })
      else if (err.reason === 'attempt_taken_over') dispatch({ type: 'TAKEN_OVER' })
      else if (err.reason === 'attempt_closed') lookUpOutcome()
    },
    [lookUpOutcome],
  )

  const syncClock = useCallback((serverNow: string, deadline: string | null) => {
    setClock({ offsetMs: clockOffset(serverNow, Date.now()), deadline })
  }, [])

  const [queue] = useState(() => {
    const q = new AutosaveQueue({
      intervalMs: flags.autosave.intervalMs,
      send: async (items) => {
        const res = await saveAnswers(attempt.id, {
          client_id: clientId,
          answers: items,
          ...(positionRef.current ? { last_position: positionRef.current } : {}),
        })
        syncClock(res.server_now, res.deadline_at)
        return res
      },
    })
    q.seed(attempt.answers)
    return q
  })

  // Autosave state into the machine; leave-the-page flush; browser online/offline.
  useEffect(() => {
    aliveRef.current = true
    queue.activate()
    const unsubscribe = queue.subscribe(() => {
      const autosave = queue.getState()
      dispatch({ type: 'SAVE', autosave })
      if (autosave.blocked === 'closed') lookUpOutcome()
    })
    const onOnline = () => {
      dispatch({ type: 'BROWSER_ONLINE' })
      queue.retryNow()
    }
    const onOffline = () => dispatch({ type: 'BROWSER_OFFLINE' })
    const onHide = () => {
      if (document.visibilityState === 'hidden') void queue.flush()
    }
    const onUnload = (e: BeforeUnloadEvent) => {
      // Only while edits can still be saved: not once the attempt ended, not when the server refuses writes.
      const live = phaseRef.current === 'in_progress' || phaseRef.current === 'reviewing' || phaseRef.current === 'submitting'
      const { pending, blocked } = queue.getState()
      if (live && blocked === null && pending > 0) {
        void queue.flush()
        e.preventDefault()
      }
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('pagehide', onHide)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      unsubscribe()
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('pagehide', onHide)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onUnload)
      aliveRef.current = false
      // Leaving the player never drops queued edits: send them, then stop retrying for good.
      queue.release(RELEASE_QUEUE_MS)
    }
  }, [queue, lookUpOutcome])

  // Nothing queued can be sent once the attempt ended: forget it, so no stale "leave the page?" prompt appears.
  useEffect(() => {
    if (state.phase === 'submitted' || state.phase === 'expired' || state.phase === 'abandoned' || state.phase === 'closed') queue.clear()
  }, [state.phase, queue])

  const current = model.questions.find((q) => q.id === currentId) ?? null
  useEffect(() => {
    positionRef.current = current ? { question_id: current.id, number: current.number, part: model.parts[current.partIndex].position } : null
  }, [current, model.parts])

  const readOnly = (state.phase !== 'in_progress' && state.phase !== 'reviewing') || state.takenOver || timeUp

  const setAnswer = useCallback(
    (id: string, value: string) => {
      if (readOnly) return
      setAnswers((prev) => ({ ...prev, [id]: { flagged: prev[id]?.flagged ?? false, value } }))
      if (!preview) queue.set(id, { value: value.trim() === '' ? null : value })
    },
    [queue, readOnly, preview],
  )

  const toggleFlag = useCallback(
    (id: string) => {
      if (readOnly || !flags.review.allowFlag) return
      const next = !(answers[id]?.flagged ?? false)
      setAnswers((prev) => ({ ...prev, [id]: { value: prev[id]?.value ?? '', flagged: next } }))
      if (!preview) queue.set(id, { flagged: next })
    },
    [answers, flags.review.allowFlag, queue, readOnly, preview],
  )

  // A Speaking question has no text answer: it counts as answered once its recording is saved on the server.
  const [recorded, setRecorded] = useState<ReadonlySet<string>>(() => new Set())
  const markRecorded = useCallback((id: string, saved: boolean) => {
    setRecorded((prev) => {
      if (prev.has(id) === saved) return prev
      const next = new Set(prev)
      if (saved) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])
  const shownAnswers = useMemo<AnswerMap>(() => {
    if (recorded.size === 0) return answers
    const merged = { ...answers }
    for (const id of recorded) merged[id] = { flagged: answers[id]?.flagged ?? false, value: RECORDED_VALUE }
    return merged
  }, [answers, recorded])

  const statuses = useMemo(() => navStatuses(model.questions, shownAnswers, currentId, flags), [model.questions, shownAnswers, currentId, flags])
  const counts = useMemo(() => countAnswers(model.questions, shownAnswers), [model.questions, shownAnswers])

  const moveTo = useCallback((id: string) => {
    setCurrentId(id)
    setFocusSeq((n) => n + 1)
    dispatch({ type: 'CLOSE_REVIEW' })
  }, [])

  /** A move into the next section that would lock the current one waits for the candidate to confirm it. */
  const [pendingSection, setPendingSection] = useState<string | null>(null)

  const goTo = useCallback(
    (id: string) => {
      const status = statuses.find((s) => s.id === id)
      if (!status || status.locked) return
      if (crossesSection(model.questions, currentId, id, flags.navigation.returnToPreviousSection)) {
        setPendingSection(id)
        return
      }
      moveTo(id)
    },
    [statuses, model.questions, currentId, flags.navigation.returnToPreviousSection, moveTo],
  )

  const confirmSection = useCallback(() => {
    if (pendingSection !== null) moveTo(pendingSection)
    setPendingSection(null)
  }, [pendingSection, moveTo])
  const cancelSection = useCallback(() => setPendingSection(null), [])
  const pendingTarget = pendingSection === null ? null : (model.questions.find((q) => q.id === pendingSection) ?? null)

  const step = useCallback(
    (delta: 1 | -1) => {
      if (!current) return
      const target = model.questions[current.index + delta]
      if (target) goTo(target.id)
    },
    [current, goTo, model.questions],
  )

  /** Final answers: wait briefly for the queue, then attach whatever is still queued to the submit request. */
  const submit = useCallback(async (): Promise<StudentAttemptResult | null> => {
    if (submittingRef.current) return null
    submittingRef.current = true
    dispatch({ type: 'SUBMIT_START' })
    try {
      await Promise.race([queue.flush(), new Promise<void>((resolve) => setTimeout(resolve, FLUSH_BEFORE_SUBMIT_MS))])
      // More edits than one request takes (a very slow connection): do not drop any, let the candidate retry.
      if (queue.getState().pending > MAX_BATCH) {
        dispatch({ type: 'SUBMIT_FAILED', failure: 'network' })
        return null
      }
      const pending = queue.pendingItems()
      const result = await submitAttempt(attempt.id, { client_id: clientId, ...(pending.length > 0 ? { answers: pending } : {}) })
      // A plain submit of an attempt whose time already ended returns 200 with the EXPIRED result: show that outcome.
      endWith(result.attempt.status)
      return result
    } catch (err) {
      let failure: SubmitFailure = 'server'
      if (isApiError(err)) {
        if (err.status === 0) failure = 'network'
        else if (err.status === 409 && err.reason === 'attempt_expired') failure = 'not_applied'
        settleFromError(err)
      }
      dispatch({ type: 'SUBMIT_FAILED', failure })
      return null
    } finally {
      submittingRef.current = false
    }
  }, [attempt.id, clientId, queue, endWith, settleFromError])

  /**
   * The local clock hit zero. Lock the inputs, send what is queued (the server still accepts writes for
   * `grace_seconds`), then ask the server until it ends the attempt: it expires only at deadline + grace, so an
   * IN_PROGRESS answer right at zero is normal and must NOT unlock anything. The inputs unlock only when the server
   * itself reports a deadline that is still ahead (it extended the time).
   */
  const onTimeUp = useCallback(async () => {
    if (timeUpRef.current) return
    timeUpRef.current = true
    setTimeUp(true)
    try {
      await Promise.race([queue.flush(), wait(FLUSH_BEFORE_SUBMIT_MS)])
      const graceMs = (flags.autosave.graceSeconds + 1) * 1000
      const startedAt = Date.now()
      while (aliveRef.current) {
        try {
          const fresh = await getAttempt(attempt.id)
          if (!aliveRef.current) return
          if (fresh.status !== 'IN_PROGRESS') {
            endWith(fresh.status)
            return
          }
          const left = remainingSeconds(fresh.deadline_at, clockOffset(fresh.server_now, Date.now()), Date.now())
          if (left !== null && left > 0) {
            syncClock(fresh.server_now, fresh.deadline_at)
            setTimeUp(false)
            return
          }
        } catch {
          // Unreachable for now: stay locked and ask again.
        }
        await wait(Date.now() - startedAt < graceMs ? TIME_UP_POLL_MS : TIME_UP_SLOW_POLL_MS)
      }
    } finally {
      timeUpRef.current = false
    }
  }, [attempt.id, queue, flags.autosave.graceSeconds, endWith, syncClock])

  /** "Use this window" after a takeover: claim the attempt again and adopt the server's answers plus our queued edits. */
  const continueHere = useCallback(async () => {
    const fresh = await resumeAttempt(attempt.id, clientId)
    if (fresh.status !== 'IN_PROGRESS') {
      dispatch({ type: 'LOAD_ENDED', outcome: outcomeOf(fresh.status) })
      return
    }
    queue.seed(fresh.answers)
    const merged = answersFromServer(fresh.answers)
    for (const item of queue.pendingItems()) {
      const base = merged[item.question_id] ?? { value: '', flagged: false }
      merged[item.question_id] = {
        value: item.value !== undefined ? (item.value ?? '') : base.value,
        flagged: item.flagged !== undefined ? item.flagged : base.flagged,
      }
    }
    setAnswers(merged)
    syncClock(fresh.server_now, fresh.deadline_at)
    queue.unblock()
    dispatch({ type: 'CONTINUE_HERE' })
  }, [attempt.id, clientId, queue, syncClock])

  return {
    model,
    flags,
    state,
    dispatch,
    answers: shownAnswers,
    markRecorded,
    statuses,
    counts,
    current,
    currentId,
    focusSeq,
    clock,
    readOnly,
    timeUp,
    setAnswer,
    toggleFlag,
    goTo,
    /** The question a section change is waiting on (confirm or cancel), null when none. */
    pendingTarget,
    confirmSection,
    cancelSection,
    next: () => step(1),
    previous: () => step(-1),
    flushNow: () => queue.flush(),
    submit,
    onTimeUp,
    continueHere,
    settleFromError,
  }
}

export type ExamSession = ReturnType<typeof useExamSession>
