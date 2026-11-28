import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ScoreChip } from './Badge'

describe('ScoreChip (Sprint 2 BUG-1)', () => {
  it('exposes "Unlimited tests" as text, not via aria-label on a role-less span', () => {
    const { container } = render(<ScoreChip value="unlimited" />)
    const chip = container.querySelector('.score-chip') as HTMLElement
    expect(chip).not.toHaveAttribute('aria-label')
    expect(chip).not.toHaveAttribute('aria-labelledby')
    const hidden = chip.querySelector('.visually-hidden')
    expect(hidden).toHaveTextContent('Unlimited tests')
    // visible "Unlimited" is hidden from AT so it is not announced twice
    expect(chip.querySelector('[aria-hidden="true"]:not(svg)')).toHaveTextContent('Unlimited')
  })

  it('renders numeric values with plural label', () => {
    const { container } = render(<ScoreChip value={5} />)
    expect(container.textContent).toBe('5 tests')
  })

  it('has no aria-label on any role-less span/div', () => {
    const { container } = render(<ScoreChip value="unlimited" />)
    expect(container.querySelectorAll('span[aria-label]:not([role]), div[aria-label]:not([role])')).toHaveLength(0)
  })
})

describe('Switch layout (Sprint 2 BUG-2 regression)', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/components/ui/fields.css'), 'utf8')
  it('lets the switch label shrink and wrap instead of overflowing', () => {
    const label = /\.switch__label\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(label).toMatch(/min-width:\s*0/)
    expect(label).toMatch(/flex-wrap:\s*wrap/)
    expect(label).toMatch(/overflow-wrap:\s*anywhere/)
    expect(/\.switch\s*\{([^}]*)\}/.exec(css)?.[1]).toMatch(/min-width:\s*0/)
  })
})
