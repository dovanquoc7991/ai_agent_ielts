/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(join(process.cwd(), 'src/features/exam-player/exam-player.css'), 'utf8').replaceAll('\r\n', '\n')

/** The body of the first rule whose selector is exactly `selector`. */
const rule = (selector: string) => {
  const start = css.indexOf(`\n${selector} {`)
  if (start < 0) throw new Error('no rule for ' + selector)
  return css.slice(start, css.indexOf('}', start))
}

// jsdom cannot measure layout, so this pins the CSS that keeps the footer on the bottom edge (real-browser check: the
// layout's scrollTop stays 0 and scrollHeight equals clientHeight after moving between questions and parts).
describe('exam player layout contract', () => {
  it('cannot be scrolled by focus() or scrollIntoView: the root clips and panes contain their hidden text', () => {
    expect(rule('.xp-layout')).toMatch(/overflow:\s*clip/)
    expect(rule('.xp-layout')).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/)
    expect(rule('.xp-layout')).toMatch(/grid-template-rows:\s*auto minmax\(0, 1fr\) auto/)
    expect(rule('.xp-pane')).toMatch(/position:\s*relative/)
  })

  it('keeps the footer content-height: it never stretches or gets a fixed extra height', () => {
    const footer = rule('.xp-footer')
    expect(footer).not.toMatch(/(^|[^-])height:\s*(?!auto)/)
    expect(footer).not.toMatch(/flex-grow|flex:\s*1/)
  })
})
