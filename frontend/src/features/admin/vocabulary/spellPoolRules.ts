import type { SpellPoolKind } from '../../../api'

/** Plain TypeScript (no DOM, no React) for the spelling-item form: client checks that mirror the server's format rules. */

const NAME_RE = /^\p{L}[\p{L}'’ -]*$/u
const POSTCODE_RE = /^[A9]+(?:[ -][A9]+)*$/
const PHONE_RE = /^[0-9#]+(?: [0-9#]+)*$/
const HOST_RE = /^[A-Za-z0-9.-]+$/
const RESERVED_HOSTS = ['example.com', 'example.org', 'example.net']

export type ValueProblem = 'required' | 'format' | 'host'

/** The server also checks that phone formats stay in the fictional ranges and that the value is unique: those answers come back as 422. */
export function checkValue(kind: SpellPoolKind, raw: string): ValueProblem | null {
  const value = raw.trim()
  if (!value) return 'required'
  const re = kind === 'POSTCODE_PATTERN' ? POSTCODE_RE : kind === 'PHONE_FORMAT' ? PHONE_RE : kind === 'EMAIL_DOMAIN' ? HOST_RE : NAME_RE
  if (!re.test(value)) return 'format'
  if (kind === 'EMAIL_DOMAIN') {
    const host = value.toLowerCase()
    if (!RESERVED_HOSTS.some((r) => host === r || host.endsWith(`.${r}`))) return 'host'
  }
  return null
}

/** NAME items need exactly one of first / surname next to at least one accent. */
export const NAME_KINDS = ['first', 'surname'] as const

export interface SpellPoolPreview {
  /** What the learner types or hears, built from the item the way the lab builds a question (samples stand for the random parts). */
  lines: { key: 'spelled' | 'sample' | 'email'; text: string }[]
}

const spell = (s: string) => [...s.replace(/[\s'’-]/g, '').toUpperCase()].join('-')

/** A stand-in for the random part: letters K, M, T... and digits 4, 7, 2... so the shape of the item is visible. */
export function samplePattern(pattern: string): string {
  const letters = 'KMTPRWBN'
  const digits = '47295836'
  let l = 0
  let d = 0
  return [...pattern]
    .map((c) => (c === 'A' ? letters[l++ % letters.length] : c === '9' || c === '#' ? digits[d++ % digits.length] : c))
    .join('')
}

export function previewFor(kind: SpellPoolKind, raw: string): SpellPoolPreview | null {
  const value = raw.trim()
  if (!value || checkValue(kind, value) === 'format') return null
  switch (kind) {
    case 'NAME':
    case 'TOWN':
      return { lines: [{ key: 'spelled', text: spell(value) }] }
    case 'STREET':
      return { lines: [{ key: 'sample', text: `12 ${value}` }, { key: 'spelled', text: spell(value) }] }
    case 'POSTCODE_PATTERN':
      return { lines: [{ key: 'sample', text: samplePattern(value) }] }
    case 'PHONE_FORMAT':
      return { lines: [{ key: 'sample', text: samplePattern(value) }] }
    case 'EMAIL_DOMAIN':
      return { lines: [{ key: 'email', text: `sara.k@${value.toLowerCase()}` }] }
  }
}
