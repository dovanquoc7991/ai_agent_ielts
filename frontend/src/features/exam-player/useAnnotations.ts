import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  addHighlight as mergeHighlight,
  clearAnnotations,
  purgeStale,
  readAnnotations,
  subtractHighlights,
  writeAnnotations,
  type Annotation,
  type AnnotationsByPart,
  type Picked,
} from './logic/annotations'

let seq = 0
const newId = () => `a${Date.now().toString(36)}${(seq++).toString(36)}`

/** The selection a command works on: its range and the text of the whole passage it was made in. */
export interface Target {
  partKey: string
  range: Picked
  text: string
}

export type AnnotationEvent = 'added' | 'removed' | 'noteAdded' | 'noteRemoved'

/**
 * Highlights and notes of one attempt, per part. Kept in memory and mirrored to this device's localStorage; never sent to
 * the server. `active` is the focused note, `focusNote` asks the panel to move the cursor into a new note's textarea.
 */
export function useAnnotations(attemptId: string, announce: (event: AnnotationEvent) => void) {
  const [parts, setParts] = useState<AnnotationsByPart>(() => {
    purgeStale()
    return readAnnotations(attemptId)
  })
  const [active, setActive] = useState<string | null>(null)
  const [focusNote, setFocusNote] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)
  const ended = useRef(false)

  useEffect(() => {
    if (!ended.current) writeAnnotations(attemptId, parts)
  }, [attemptId, parts])

  const update = useCallback((partKey: string, change: (list: Annotation[]) => Annotation[]) => {
    setParts((prev) => ({ ...prev, [partKey]: change(prev[partKey] ?? []) }))
  }, [])

  const highlight = useCallback(
    ({ partKey, range, text }: Target) => {
      update(partKey, (list) => mergeHighlight(list, range, text, newId()))
      announce('added')
    },
    [update, announce],
  )
  const unhighlight = useCallback(
    ({ partKey, range, text }: Target) => {
      update(partKey, (list) => subtractHighlights(list, range.start, range.end, text, newId))
      announce('removed')
    },
    [update, announce],
  )
  const removeHighlight = useCallback(
    (partKey: string, id: string) => {
      update(partKey, (list) => list.filter((a) => a.id !== id))
      announce('removed')
    },
    [update, announce],
  )
  const addNote = useCallback(
    ({ partKey, range }: Target) => {
      const id = newId()
      update(partKey, (list) => [...list, { id, kind: 'note' as const, ...range, text: '' }])
      setActive(id)
      setFocusNote(id)
      setPanelOpen(true)
      announce('noteAdded')
    },
    [update, announce],
  )
  const setNoteText = useCallback((partKey: string, id: string, text: string) => update(partKey, (list) => list.map((a) => (a.id === id ? { ...a, text } : a))), [update])
  const removeNote = useCallback(
    (partKey: string, id: string) => {
      update(partKey, (list) => list.filter((a) => a.id !== id))
      setActive((now) => (now === id ? null : now))
      announce('noteRemoved')
    },
    [update, announce],
  )
  const showNote = useCallback((id: string) => {
    setActive(id)
    setPanelOpen(true)
  }, [])
  /** The attempt ended: the saved set is removed and nothing is written again. */
  const clear = useCallback(() => {
    ended.current = true
    clearAnnotations(attemptId)
  }, [attemptId])

  const count = useMemo(() => Object.values(parts).reduce((n, l) => n + l.filter((a) => a.kind === 'note').length, 0), [parts])

  return useMemo(
    () => ({ parts, active, setActive, focusNote, clearFocus: () => setFocusNote(null), panelOpen, setPanelOpen, count, highlight, unhighlight, removeHighlight, addNote, setNoteText, removeNote, showNote, clear }),
    [parts, active, focusNote, panelOpen, count, highlight, unhighlight, removeHighlight, addNote, setNoteText, removeNote, showNote, clear],
  )
}

export type Annotations = ReturnType<typeof useAnnotations>
/** Provided by the player shell; null (no highlights or notes) wherever there is no provider. */
export const AnnotationsContext = createContext<Annotations | null>(null)
export const useAnnotationsContext = () => useContext(AnnotationsContext)
