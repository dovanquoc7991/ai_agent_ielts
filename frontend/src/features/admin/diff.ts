export interface DiffEntry {
  key: string
  before: string | null
  after: string | null
}

const show = (v: unknown): string | null => {
  if (v === undefined) return null
  if (typeof v === 'string') return v
  return JSON.stringify(v)
}

/** Changed top-level keys only. Values are stringified; the server already redacted secrets. */
export function diffEntries(before: Record<string, unknown> | null | undefined, after: Record<string, unknown> | null | undefined): DiffEntry[] {
  const b = before ?? {}
  const a = after ?? {}
  const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)]))
  const out: DiffEntry[] = []
  for (const key of keys) {
    if (JSON.stringify(b[key]) === JSON.stringify(a[key])) continue
    out.push({ key, before: show(b[key]), after: show(a[key]) })
  }
  return out
}
