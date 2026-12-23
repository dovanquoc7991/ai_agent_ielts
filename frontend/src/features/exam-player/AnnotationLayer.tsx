import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Highlighter, MessageSquareQuote, Trash2 } from 'lucide-react'
import { cx } from '../../components/ui/cx'
import { useT } from '../../i18n/i18nContext'
import type { Annotate } from '../exams/SafeHtml'
import type { AnnotationKind, Picked } from './logic/annotations'
import { matchesText } from './logic/annotations'
import { useAnnotationsContext, type Target } from './useAnnotations'

export interface Mark {
  id: string
  kind: AnnotationKind
  start: number
  end: number
}

/**
 * Draws the annotations while SafeHtml builds the passage: each text node is cut at the range boundaries and the covered
 * pieces become <mark> elements (React elements, so the markup stays React's own and survives every re-render).
 */
export function makeAnnotate(marks: Mark[], active: string | null): Annotate {
  return (text, base) => {
    const end = base + text.length
    const cuts = new Set([base, end])
    for (const m of marks) for (const p of [m.start, m.end]) if (p > base && p < end) cuts.add(p)
    const points = [...cuts].sort((a, b) => a - b)
    const out: ReactNode[] = []
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i] ?? base
      const b = points[i + 1] ?? end
      const piece = text.slice(a - base, b - base)
      const cover = marks.filter((m) => m.start <= a && m.end >= b)
      const hl = cover.find((m) => m.kind === 'highlight')
      const note = cover.find((m) => m.kind === 'note')
      out.push(
        hl || note ? (
          <mark key={a} className={cx('xp-mark', hl && 'xp-mark--hl', note && 'xp-mark--note', note && note.id === active && 'xp-mark--active')} data-xp-hl={hl?.id} data-xp-note={note?.id}>
            {piece}
          </mark>
        ) : (
          piece
        ),
      )
    }
    return out
  }
}

/** Anything inside the passage a candidate interacts with (heading slots, chips, inputs): never part of a selection. */
const SKIP = 'button,input,textarea,select,[contenteditable],[draggable],[role="button"],.xp-headslot,[data-xp-skip]'

function textNodes(root: HTMLElement): Text[] {
  const out: Text[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  })
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text)
  return out
}

/** Character offset of a DOM boundary point in the passage text, or null when it is not in annotatable text. */
function offsetOf(nodes: Text[], container: Node, offset: number): number | null {
  let acc = 0
  if (container.nodeType === Node.TEXT_NODE) {
    for (const n of nodes) {
      if (n === container) return acc + offset
      acc += n.length
    }
    return null
  }
  const probe = document.createRange()
  probe.setStart(container, offset)
  probe.collapse(true)
  for (const n of nodes) {
    if (probe.comparePoint(n, n.length) !== -1) break
    acc += n.length
  }
  return acc
}

interface Rect {
  top: number
  bottom: number
  left: number
  width: number
}
const rectOf = (el: { getBoundingClientRect?: () => DOMRect }): Rect => {
  const r = el.getBoundingClientRect?.()
  return r ? { top: r.top, bottom: r.bottom, left: r.left, width: r.width } : { top: 0, bottom: 0, left: 0, width: 0 }
}

interface Pick extends Picked {
  rect: Rect
  /** Text of the whole area the offsets count in. */
  text: string
}

/** The current selection as a range of the passage text; null when it is empty, outside the passage or touches a control. */
function pick(root: HTMLElement): Pick | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null
  const r = sel.getRangeAt(0)
  if (!root.contains(r.startContainer) || !root.contains(r.endContainer)) return null
  if (Array.from(root.querySelectorAll(SKIP)).some((el) => r.intersectsNode(el))) return null
  const nodes = textNodes(root)
  const text = nodes.map((n) => n.data).join('')
  let start = offsetOf(nodes, r.startContainer, r.startOffset)
  let end = offsetOf(nodes, r.endContainer, r.endOffset)
  if (start === null || end === null) return null
  while (start < end && /\s/.test(text[start] ?? '')) start++
  while (end > start && /\s/.test(text[end - 1] ?? '')) end--
  if (end <= start || end > text.length) return null
  return { start, end, quote: text.slice(start, end), rect: rectOf(r), text }
}

type Pop = { kind: 'create'; pick: Pick } | { kind: 'delete'; id: string; rect: Rect; text: string }

/** The CSS Custom Highlight API paints ranges without touching the DOM: it is how the answer column is marked. */
interface HighlightApi {
  highlights: Map<string, unknown>
  Highlight: new (...ranges: Range[]) => unknown
}
function highlightApi(): HighlightApi | null {
  const css = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS
  const H = (globalThis as { Highlight?: HighlightApi['Highlight'] }).Highlight
  return css?.highlights && H ? { highlights: css.highlights, Highlight: H } : null
}
const API_NAMES = ['xp-hl', 'xp-note', 'xp-note-active']

function rangeAt(nodes: Text[], start: number, end: number): Range | null {
  const r = document.createRange()
  let acc = 0
  let set = 0
  for (const n of nodes) {
    if (set === 0 && start < acc + n.length) (r.setStart(n, start - acc), (set = 1))
    if (set === 1 && end <= acc + n.length) return (r.setEnd(n, end - acc), r)
    acc += n.length
  }
  return null
}

/**
 * The selection toolbar (Note / Highlight), the "Delete Highlight" popover and the keyboard shortcuts of one passage.
 * Alt+Shift+H highlights, Alt+Shift+N adds a note, Alt+Shift+D removes highlights inside the current selection.
 */
export function AnnotationLayer({ rootRef, partKey, readOnly, api = false }: { rootRef: RefObject<HTMLElement | null>; partKey: string; readOnly: boolean; api?: boolean }) {
  const { t } = useT()
  const ann = useAnnotationsContext()
  const [pop, setPop] = useState<Pop | null>(null)
  const dismissed = useRef<string | null>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const latest = useRef({ ann, partKey, readOnly })
  useEffect(() => {
    latest.current = { ann, partKey, readOnly }
  })
  // In api mode the marks are painted by the browser's highlight registry: without it the area cannot be annotated.
  const enabled = ann !== null && (!api || highlightApi() !== null)

  useEffect(() => {
    const root = rootRef.current
    if (!enabled || !root) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = () => {
      const p = latest.current.readOnly ? null : pick(root)
      if (!p) {
        dismissed.current = null
        setPop((prev) => (prev?.kind === 'create' ? null : prev))
      } else if (dismissed.current !== `${p.start}-${p.end}`) setPop({ kind: 'create', pick: p })
    }
    const soon = () => {
      clearTimeout(timer)
      timer = setTimeout(check, 150)
    }
    const now = () => setTimeout(check, 0)
    const target = (p: Pick): Target => ({ partKey: latest.current.partKey, range: { start: p.start, end: p.end, quote: p.quote }, text: p.text })
    const done = () => {
      window.getSelection()?.removeAllRanges()
      dismissed.current = null
      setPop(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPop((prev) => {
          if (prev?.kind === 'create') dismissed.current = `${prev.pick.start}-${prev.pick.end}`
          return null
        })
        if (popRef.current?.contains(document.activeElement)) root.closest<HTMLElement>('#xp-passage')?.focus()
        return
      }
      if (!e.altKey || !e.shiftKey || latest.current.readOnly) return
      const action = e.code === 'KeyH' ? 'highlight' : e.code === 'KeyN' ? 'note' : e.code === 'KeyD' ? 'remove' : null
      const p = action ? pick(root) : null
      if (!action || !p) return
      e.preventDefault()
      const api = latest.current.ann
      if (action === 'highlight') api?.highlight(target(p))
      else if (action === 'note') api?.addNote(target(p))
      else api?.unhighlight(target(p))
      done()
    }
    const onClick = (e: MouseEvent) => {
      if (api) {
        const sel = window.getSelection()
        if (!sel || sel.rangeCount === 0 || !sel.isCollapsed || !root.contains(sel.anchorNode)) return
        const nodes = textNodes(root)
        const at = offsetOf(nodes, sel.anchorNode as Node, sel.anchorOffset)
        if (at === null) return
        const text = nodes.map((n) => n.data).join('')
        const list = (latest.current.ann?.parts[latest.current.partKey] ?? []).filter((a) => matchesText(a, text) && a.start <= at && at < a.end)
        const note = list.find((a) => a.kind === 'note')
        const hl = list.find((a) => a.kind === 'highlight')
        if (note) {
          setPop(null)
          latest.current.ann?.showNote(note.id)
        } else if (hl && !latest.current.readOnly) setPop({ kind: 'delete', id: hl.id, rect: { top: e.clientY, bottom: e.clientY, left: e.clientX, width: 0 }, text })
        return
      }
      const mark = (e.target as Element).closest?.('mark.xp-mark')
      if (!mark || !root.contains(mark) || window.getSelection()?.toString()) return
      const note = mark.getAttribute('data-xp-note')
      const hl = mark.getAttribute('data-xp-hl')
      if (note) {
        setPop(null)
        latest.current.ann?.showNote(note)
      } else if (hl && !latest.current.readOnly) setPop({ kind: 'delete', id: hl, rect: rectOf(mark), text: '' })
    }
    const onDown = (e: Event) => {
      if (!popRef.current?.contains(e.target as Node)) setPop((prev) => (prev?.kind === 'delete' ? null : prev))
    }
    const onScroll = () => {
      setPop((prev) => (prev?.kind === 'delete' ? null : prev))
      soon()
    }
    document.addEventListener('selectionchange', soon)
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('scroll', onScroll, true)
    root.addEventListener('mouseup', now)
    root.addEventListener('touchend', now)
    root.addEventListener('keyup', now)
    root.addEventListener('click', onClick)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', soon)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('scroll', onScroll, true)
      root.removeEventListener('mouseup', now)
      root.removeEventListener('touchend', now)
      root.removeEventListener('keyup', now)
      root.removeEventListener('click', onClick)
    }
  }, [enabled, rootRef, api])

  // Api mode: paint the annotations of this area (again after every change of the answer column).
  const list = ann?.parts[partKey]
  const active = ann?.active ?? null
  useEffect(() => {
    const root = rootRef.current
    const reg = api ? highlightApi() : null
    if (!reg || !root) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const paint = () => {
      const nodes = textNodes(root)
      const text = nodes.map((n) => n.data).join('')
      const groups: Record<string, Range[]> = { 'xp-hl': [], 'xp-note': [], 'xp-note-active': [] }
      for (const a of list ?? []) {
        const r = matchesText(a, text) ? rangeAt(nodes, a.start, a.end) : null
        if (r) groups[a.kind === 'highlight' ? 'xp-hl' : a.id === active ? 'xp-note-active' : 'xp-note']?.push(r)
      }
      for (const name of API_NAMES) {
        const ranges = groups[name] ?? []
        if (ranges.length > 0) reg.highlights.set(name, new reg.Highlight(...ranges))
        else reg.highlights.delete(name)
      }
    }
    const later = () => {
      clearTimeout(timer)
      timer = setTimeout(paint, 0)
    }
    paint()
    const observer = new MutationObserver(later)
    observer.observe(root, { childList: true, subtree: true, characterData: true })
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      for (const name of API_NAMES) reg.highlights.delete(name)
    }
  }, [api, rootRef, list, active])

  if (!ann || !pop) return null
  const rect = pop.kind === 'create' ? pop.pick.rect : pop.rect
  const below = rect.top < 64
  const half = 100
  const left = Math.min(Math.max(rect.left + rect.width / 2, half), Math.max(half, window.innerWidth - half))
  const close = () => {
    window.getSelection()?.removeAllRanges()
    dismissed.current = null
    setPop(null)
  }
  const target = (p: Pick): Target => ({ partKey, range: { start: p.start, end: p.end, quote: p.quote }, text: p.text })
  const host = rootRef.current?.closest('.xp-layout') ?? document.body
  return createPortal(
    <div
      ref={popRef}
      role="dialog"
      aria-label={pop.kind === 'create' ? t('exam.annotations.toolbar') : t('exam.annotations.deleteHighlight')}
      className={cx('xp-pop', below && 'xp-pop--below')}
      style={{ top: below ? rect.bottom + 10 : rect.top - 10, left }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {pop.kind === 'create' ? (
        <>
          <button type="button" className="xp-pop__btn" aria-keyshortcuts="Alt+Shift+N" title={`${t('exam.annotations.note')} (Alt+Shift+N)`} onClick={() => (ann.addNote(target(pop.pick)), close())}>
            <MessageSquareQuote size={18} aria-hidden="true" />
            <span>{t('exam.annotations.note')}</span>
          </button>
          <button type="button" className="xp-pop__btn" aria-keyshortcuts="Alt+Shift+H" title={`${t('exam.annotations.highlight')} (Alt+Shift+H)`} onClick={() => (ann.highlight(target(pop.pick)), close())}>
            <Highlighter size={18} aria-hidden="true" />
            <span>{t('exam.annotations.highlight')}</span>
          </button>
        </>
      ) : (
        <button type="button" className="xp-pop__btn" onClick={() => (ann.removeHighlight(partKey, pop.id), setPop(null))}>
          <Trash2 size={18} aria-hidden="true" />
          <span>{t('exam.annotations.deleteHighlight')}</span>
        </button>
      )}
    </div>,
    host,
  )
}
