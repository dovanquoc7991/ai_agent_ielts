/**
 * Highlights and notes the candidate makes on a passage. DOM-free: an annotation is a character range of the part's
 * passage text (see `annotatableText` in SafeHtml) plus the quoted text as a check. Kept on this device only (localStorage,
 * per attempt), never sent to the server and never part of an answer save.
 */
export type AnnotationKind = 'highlight' | 'note'

export interface Annotation {
  id: string
  kind: AnnotationKind
  /** Character range [start, end) in the passage text. */
  start: number
  end: number
  /** The text the range covered when it was made: a range whose text no longer matches is not drawn. */
  quote: string
  /** The candidate's note (notes only). */
  text: string
}

export type AnnotationsByPart = Record<string, Annotation[]>
export interface Picked {
  start: number
  end: number
  quote: string
}

export const norm = (s: string) => s.replace(/\s+/g, ' ').trim()

/** True when the range still points at the text it was made for. */
export const matchesText = (a: Pick<Annotation, 'start' | 'end' | 'quote'>, text: string) =>
  a.start >= 0 && a.end > a.start && a.end <= text.length && norm(text.slice(a.start, a.end)) === norm(a.quote)

const byStart = (a: Annotation, b: Annotation) => a.start - b.start || a.end - b.end

/** Adds a highlight; highlights that overlap or touch it become one run. */
export function addHighlight(list: Annotation[], range: Picked, text: string, id: string): Annotation[] {
  const touching = list.filter((a) => a.kind === 'highlight' && a.start <= range.end && a.end >= range.start)
  const start = Math.min(range.start, ...touching.map((a) => a.start))
  const end = Math.max(range.end, ...touching.map((a) => a.end))
  const rest = list.filter((a) => !touching.includes(a))
  return [...rest, { id, kind: 'highlight' as const, start, end, quote: text.slice(start, end), text: '' }].sort(byStart)
}

/** Removes the highlighted text inside [start, end): a highlight partly covered keeps its uncovered side(s). */
export function subtractHighlights(list: Annotation[], start: number, end: number, text: string, newId: () => string): Annotation[] {
  const out: Annotation[] = []
  for (const a of list) {
    if (a.kind !== 'highlight' || a.end <= start || a.start >= end) {
      out.push(a)
      continue
    }
    const keep = (s: number, e: number, id: string) => {
      if (e > s && norm(text.slice(s, e)) !== '') out.push({ ...a, id, start: s, end: e, quote: text.slice(s, e) })
    }
    keep(a.start, Math.min(start, a.end), a.id)
    keep(Math.max(end, a.start), a.end, newId())
  }
  return out.sort(byStart)
}

export const STORAGE_PREFIX = 'ielts.exam.annotations.'
/** A saved set older than this is dropped the next time any attempt of this device opens. */
export const MAX_AGE_DAYS = 14

const store = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

const isAnnotation = (v: unknown): v is Annotation => {
  const o = v as Record<string, unknown> | null
  return (
    typeof o === 'object' &&
    o !== null &&
    typeof o.id === 'string' &&
    (o.kind === 'highlight' || o.kind === 'note') &&
    Number.isInteger(o.start) &&
    Number.isInteger(o.end) &&
    typeof o.quote === 'string' &&
    typeof o.text === 'string'
  )
}

export function readAnnotations(attemptId: string): AnnotationsByPart {
  try {
    const raw = store()?.getItem(STORAGE_PREFIX + attemptId)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    const parts = (parsed as { parts?: unknown } | null)?.parts
    if (typeof parts !== 'object' || parts === null) return {}
    const out: AnnotationsByPart = {}
    for (const [key, list] of Object.entries(parts)) if (Array.isArray(list)) out[key] = list.filter(isAnnotation)
    return out
  } catch {
    return {}
  }
}

export function writeAnnotations(attemptId: string, parts: AnnotationsByPart, now = Date.now()) {
  try {
    const s = store()
    if (!s) return
    const any = Object.values(parts).some((l) => l.length > 0)
    if (any) s.setItem(STORAGE_PREFIX + attemptId, JSON.stringify({ v: 1, savedAt: now, parts }))
    else s.removeItem(STORAGE_PREFIX + attemptId)
  } catch {
    /* storage full or blocked: the annotations simply stay in memory */
  }
}

export function clearAnnotations(attemptId: string) {
  try {
    store()?.removeItem(STORAGE_PREFIX + attemptId)
  } catch {
    /* ignore */
  }
}

/** Drops the saved sets of other attempts that are unreadable or older than MAX_AGE_DAYS. */
export function purgeStale(now = Date.now()) {
  try {
    const s = store()
    if (!s) return
    const limit = MAX_AGE_DAYS * 86_400_000
    for (const key of Object.keys(s).filter((k) => k.startsWith(STORAGE_PREFIX))) {
      let saved = 0
      try {
        saved = Number((JSON.parse(s.getItem(key) ?? 'null') as { savedAt?: unknown } | null)?.savedAt)
      } catch {
        saved = 0
      }
      if (!Number.isFinite(saved) || now - saved > limit) s.removeItem(key)
    }
  } catch {
    /* ignore */
  }
}
