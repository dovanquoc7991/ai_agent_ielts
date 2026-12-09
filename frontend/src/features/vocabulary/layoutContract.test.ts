/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(join(process.cwd(), 'src/features/vocabulary/vocabulary.css'), 'utf8').replaceAll('\r\n', '\n')

/** The bodies of every rule whose selector is exactly `selector`, joined (jsdom cannot lay out, so the contract is pinned in CSS). */
const rule = (selector: string) => {
  let out = ''
  for (let at = css.indexOf(`
${selector} {`); at >= 0; at = css.indexOf(`
${selector} {`, at + 1)) out += css.slice(at, css.indexOf('}', at))
  if (!out) throw new Error('no rule for ' + selector)
  return out
}

describe('vocabulary mobile layout contract', () => {
  it('never scrolls the page sideways and clears the home indicator', () => {
    expect(rule('.vocab-page')).toMatch(/overflow-x:\s*clip/)
    expect(rule('.vocab-page')).toMatch(/padding-bottom:\s*env\(safe-area-inset-bottom\)/)
  })

  it('keeps the primary action in a sticky bottom dock with a safe-area inset', () => {
    const dock = rule('.vocab-dock')
    expect(dock).toMatch(/position:\s*sticky/)
    expect(dock).toMatch(/bottom:\s*0/)
    expect(dock).toMatch(/env\(safe-area-inset-bottom\)/)
  })

  it('uses dvh (not vh) for the flashcard height and lets a long answer scroll inside the face', () => {
    expect(rule('.vocab-review__card')).toMatch(/60dvh/)
    const face = rule('.vocab-review__face')
    expect(face).toMatch(/dvh/)
    expect(face).toMatch(/overflow-y:\s*auto/)
    expect(face).toMatch(/touch-action:\s*pan-y/)
  })

  it('keeps touch targets at 48px or more', () => {
    expect(rule('.vocab-page')).toMatch(/--tap:\s*48px/)
    expect(css).toMatch(/\.vocab-page \.btn--sm, \.vocab-page \.btn--md \{ --btn-h: var\(--tap\); \}/)
    expect(rule('.game-option, .game-tile')).toMatch(/min-height:\s*56px/)
    expect(rule('.vocab-page .vocab-rate')).toMatch(/min-height:\s*64px/)
    expect(rule('.vocab-nav__link, .vocab-page .tabs__tab')).toMatch(/min-height:\s*44px/)
  })

  it('shows the pair board in two columns on a phone and rates in a 2x2 grid', () => {
    expect(rule('.game-match')).toMatch(/repeat\(2, minmax\(0, 1fr\)\)/)
    expect(rule('.vocab-review__ratings')).toMatch(/repeat\(2, minmax\(0, 1fr\)\)/)
  })

  it('puts every keyframe animation behind prefers-reduced-motion: no-preference', () => {
    const outside = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}\n/g, '')
    expect(outside).not.toMatch(/animation:/)
  })
})
