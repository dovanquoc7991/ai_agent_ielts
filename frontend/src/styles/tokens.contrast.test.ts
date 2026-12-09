/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const tokensCss = readFileSync(join(process.cwd(), 'src/styles/tokens.css'), 'utf8').replaceAll('\r\n', '\n')

// Port of docs/design/scripts/contrast.mjs: reads the real tokens.css (WCAG 2.2).
type TokenMap = Record<string, string>

function parseBlock(re: RegExp): TokenMap {
  const m = re.exec(tokensCss)
  if (!m) throw new Error(`block not found: ${re}`)
  const out: TokenMap = {}
  for (const decl of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    out[decl[1]] = decl[2].trim()
  }
  return out
}

const lightRaw = parseBlock(/^:root\s*\{([^}]*)\}/m)
const darkRaw: TokenMap = {
  ...lightRaw,
  ...parseBlock(/^:root\[data-theme='dark'\],\s*\[data-theme='dark'\]\s*\{([^}]*)\}/m),
}

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const lin = (c: number) => {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
const lum = (h: string) => {
  const [r, g, b] = hex(h).map(lin)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
const mix = (fg: string, bg: string, a: number) =>
  '#' +
  hex(fg)
    .map((c, i) =>
      Math.round(c * a + hex(bg)[i] * (1 - a))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')

function resolve(value: string, map: TokenMap): string {
  const v = value.trim()
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase()
  const ref = /^var\((--[\w-]+)\)$/.exec(v)
  if (ref) return resolve(map[ref[1]], map)
  const cm = /^color-mix\(in srgb,\s*(.+?)\s+(\d+)%,\s*(.+)\)$/.exec(v)
  if (cm) return mix(resolve(cm[1], map), resolve(cm[3], map), Number(cm[2]) / 100)
  throw new Error(`cannot resolve color: ${v}`)
}

function theme(map: TokenMap): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(map)) {
    try {
      out[k.slice(2)] = resolve(v, map)
    } catch {
      /* non-color token */
    }
  }
  return out
}

type Pair = [string, string, string, number]
const pairs = (t: Record<string, string>, dark: boolean): Pair[] => {
  const p: Pair[] = []
  const add = (name: string, fg: string, bg: string, min: number) => p.push([name, t[fg], t[bg], min])
  for (const fg of ['text', 'text-muted', 'text-faint'])
    for (const bg of ['bg', 'bg-subtle', 'surface']) add(`${fg}/${bg}`, fg, bg, 4.5)
  add('primary/bg', 'primary', 'bg', 4.5)
  add('primary/surface', 'primary', 'surface', 4.5)
  add('on-primary/primary', 'on-primary', 'primary', 4.5)
  add('on-primary/primary-hover', 'on-primary', 'primary-hover', 4.5)
  add('on-accent/accent', 'on-accent', 'accent', 4.5)
  add('on-accent/accent-hover', 'on-accent', 'accent-hover', 4.5)
  add('accent-text/accent-soft', 'accent-text', 'accent-soft', 4.5)
  add('primary/accent-soft', 'primary', 'accent-soft', 4.5)
  add('accent/bg', 'accent', 'bg', 4.5)
  for (const bg of ['bg', 'surface', 'bg-subtle']) add(`border-strong/${bg}`, 'border-strong', bg, 3)
  add('focus-ring/bg', 'focus-ring', 'bg', 3)
  add('focus-ring/surface', 'focus-ring', 'surface', 3)
  for (const k of ['success', 'warning', 'error', 'info']) {
    add(`${k}/bg`, k, 'bg', 4.5)
    add(`${k}/surface`, k, 'surface', 4.5)
    add(`${k}/${k}-soft`, k, `${k}-soft`, 4.5)
    add(`text/${k}-soft`, 'text', `${k}-soft`, 4.5)
  }
  add('text-muted/neutral-soft', 'text-muted', 'neutral-soft', 4.5)
  // "How it works" step cards: numeral and title in --step-*-fg, body text in --text-muted.
  for (const k of ['step-a', 'step-b']) {
    add(`${k}-fg/${k}-bg`, `${k}-fg`, `${k}-bg`, 4.5)
    add(`text/${k}-bg`, 'text', `${k}-bg`, 4.5)
    add(`text-muted/${k}-bg`, 'text-muted', `${k}-bg`, 4.5)
  }
  add('on-error/error', 'on-error', 'error', 4.5)
  // Dark public header: tabs, active pill and the light focus ring (the header uses --header-fg as its ring).
  add('header-fg/header-bg', 'header-fg', 'header-bg', 4.5)
  add('header-fg-muted/header-bg', 'header-fg-muted', 'header-bg', 4.5)
  add('header-fg/header-active-bg', 'header-fg', 'header-active-bg', 4.5)
  add('header-active-bg/header-bg', 'header-active-bg', 'header-bg', 3)
  if (dark) {
    add('text-muted/surface-raised', 'text-muted', 'surface-raised', 4.5)
    add('text/surface-raised', 'text', 'surface-raised', 4.5)
    add('text-faint/surface-raised', 'text-faint', 'surface-raised', 4.5)
    add('border-strong/surface-raised', 'border-strong', 'surface-raised', 3)
  }
  return p
}

describe.each([
  ['light', theme(lightRaw), false],
  ['dark', theme(darkRaw), true],
] as const)('contrast (%s)', (_name, t, dark) => {
  it.each(pairs(t, dark))('%s meets minimum', (name, fg, bg, min) => {
    expect(fg, `${name} fg`).toBeTruthy()
    expect(bg, `${name} bg`).toBeTruthy()
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min)
  })
})

// Vocabulary hue families (scoped tokens in features/vocabulary/vocabulary.css): each hue is text/icon colour on its own tint.
const vocabCss = readFileSync(join(process.cwd(), 'src/features/vocabulary/vocabulary.css'), 'utf8').replaceAll('\r\n', '\n')
const rose = [...vocabCss.matchAll(/--hue-rose:\s*(#[0-9a-f]{6})/gi)].map((m) => m[1].toLowerCase())

describe.each([
  ['light', theme(lightRaw), rose[0], 0.09],
  ['dark', theme(darkRaw), rose[1], 0.15],
] as const)('vocabulary hues (%s)', (_name, t, roseHex, tint) => {
  const hues: Record<string, string> = { violet: t['accent-text'], teal: t['step-b-fg'], amber: t['warning'], rose: roseHex, sky: t['info'] }
  it.each(Object.entries(hues))('%s is readable on its tint, and body text on the hero gradient peak', (_hue, fg) => {
    expect(fg).toBeTruthy()
    expect(ratio(fg, mix(fg, t['surface'], tint))).toBeGreaterThanOrEqual(4.5)
    expect(ratio(fg, mix(fg, t['surface'], 0.14))).toBeGreaterThanOrEqual(4.5) // answer key caps use a 14% tint
    expect(ratio(t['text'], mix(fg, t['surface'], 0.16))).toBeGreaterThanOrEqual(4.5)
    expect(ratio(t['text-muted'], mix(fg, t['surface'], tint))).toBeGreaterThanOrEqual(4.5)
  })
})

describe('gradient', () => {
  it('white text passes on the aurora stops used for text', () => {
    expect(ratio('#ffffff', '#3a32c8')).toBeGreaterThanOrEqual(4.5)
    expect(ratio('#ffffff', '#7c4dff')).toBeGreaterThanOrEqual(3)
  })
})
