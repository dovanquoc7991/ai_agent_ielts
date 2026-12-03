import { describe, expect, it } from 'vitest'
import en from './messages/en'
import vi from './messages/vi'

/** The Vietnamese dictionary is a partial one (English is the fallback); the exam experience must not rely on it. */
function leaves(value: unknown, prefix: string, out: Map<string, string> = new Map()): Map<string, string> {
  if (typeof value === 'string') out.set(prefix, value)
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) leaves(v, `${prefix}.${k}`, out)
  return out
}

describe('exam messages', () => {
  const english = leaves(en.exam, 'exam')
  const vietnamese = leaves((vi as { exam?: unknown }).exam, 'exam')

  it('has a Vietnamese string for every English exam key, and none extra', () => {
    expect([...english.keys()].filter((k) => !vietnamese.has(k))).toEqual([])
    expect([...vietnamese.keys()].filter((k) => !english.has(k))).toEqual([])
  })

  it('uses the same {placeholders} in both languages', () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    for (const [key, text] of english) expect({ key, vars: vars(vietnamese.get(key) ?? '') }).toEqual({ key, vars: vars(text) })
  })
})
