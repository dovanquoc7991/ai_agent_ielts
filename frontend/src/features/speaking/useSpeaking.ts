import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { SpeakingController, type SpeakingSnapshot } from './controller'

/** The controller of the running Speaking attempt, shared by the workspace, the footer, the previous/next buttons and the submit flow. */
export const SpeakingContext = createContext<SpeakingController | null>(null)

const NO_SNAPSHOT: SpeakingSnapshot = {
  mic: { phase: 'idle', pausable: false, stopReason: null },
  meta: null,
  loaded: false,
  loadFailed: false,
  takes: {},
  activeId: null,
}
const noSubscribe = () => () => undefined

/** The current state of a controller (a quiet default without one). */
export function useSpeakingSnapshot(controller: SpeakingController | null): SpeakingSnapshot {
  return useSyncExternalStore(controller?.subscribe ?? noSubscribe, controller?.getSnapshot ?? (() => NO_SNAPSHOT))
}

/** The controller and its current state; null outside a Speaking attempt. */
export function useSpeaking(): { controller: SpeakingController; snapshot: SpeakingSnapshot } | null {
  const controller = useContext(SpeakingContext)
  const snapshot = useSpeakingSnapshot(controller)
  return controller ? { controller, snapshot } : null
}

/** True while a recording is running or being finished: moving to another question would cut it. */
export function useNavLocked(): boolean {
  return useSpeaking()?.snapshot.activeId != null
}

/**
 * Owns the controller of one attempt (null when the attempt has no Speaking questions or Speaking is off): loads the takes
 * already on the server, warns before the page is closed while audio is unsaved, resumes waiting uploads when the
 * browser is back online, notes a backgrounded page, and lets go of the microphone when the player goes away.
 */
export function useSpeakingController(attemptId: string, enabled: boolean, onSaved: (questionId: string, saved: boolean) => void): SpeakingController | null {
  const savedRef = useRef(onSaved)
  useEffect(() => {
    savedRef.current = onSaved
  })
  const [controller] = useState(() => (enabled ? new SpeakingController(attemptId, { onSaved: (id, saved) => savedRef.current(id, saved) }) : null))

  useEffect(() => {
    if (!controller) return
    void controller.load()
    const onOnline = () => controller.notifyOnline()
    const onHide = () => {
      if (document.visibilityState === 'hidden') controller.markBackgrounded()
    }
    const onUnload = (e: BeforeUnloadEvent) => {
      if (controller.hasUnsaved()) e.preventDefault()
    }
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onUnload)
      controller.release()
    }
  }, [controller])

  return controller
}
