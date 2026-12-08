import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudentGroup } from '../../../api'
import { I18nProvider } from '../../../i18n/I18nProvider'
import { polyfillDialog } from '../../../test/helpers'
import type { AnswerMap } from '../logic/content'
import { MediaGrantContext } from '../mediaContext'
import { AnswerPanel } from './AnswerPanel'

const opts = [
  { label: 'A', text: 'Finance' },
  { label: 'B', text: 'Food' },
  { label: 'C', text: 'Health' },
]
const q = (id: string, position: number, number: number, payload: Record<string, unknown> = {}) => ({ id, position, marks: 1, slot_label: null, payload, number })
const group = (question_type: string, payload: Record<string, unknown>, questions: ReturnType<typeof q>[]) =>
  ({ id: 'G', skill: 'LISTENING', question_type, title: 'Group', instruction: null, scoring_mode: 'ORDERED', payload, passage_id: null, questions }) as unknown as StudentGroup

const people = (reusable: boolean) =>
  group('MATCHING', { options: opts, options_reusable: reusable }, [
    q('Q1', 1, 11, { prompt: 'Mary Brown' }),
    q('Q2', 2, 12, { prompt: 'John Stevens' }),
  ])

/** Mounts one answer panel with real answer state; every change is also reported to `spy`. */
function Harness({ g, initial = {}, readOnly = false, spy }: { g: StudentGroup; initial?: AnswerMap; readOnly?: boolean; spy: (id: string, value: string) => void }) {
  const [answers, setAnswers] = useState<AnswerMap>(initial)
  return (
    <AnswerPanel
      group={g}
      answers={answers}
      readOnly={readOnly}
      onChange={(id, value) => {
        spy(id, value)
        setAnswers((prev) => ({ ...prev, [id]: { value, flagged: false } }))
      }}
      onCommit={() => {}}
    />
  )
}

function mount(g: StudentGroup, extra: { initial?: AnswerMap; readOnly?: boolean } = {}) {
  const spy = vi.fn()
  render(
    <I18nProvider>
      <MediaGrantContext.Provider value={{ audio: vi.fn(), image: async () => ({ url: '/img', expires_at: '', replay_allowed: true, pausable: true }) }}>
        <Harness g={g} spy={spy} {...extra} />
      </MediaGrantContext.Provider>
    </I18nProvider>,
  )
  return spy
}

const chip = (name: string | RegExp) => screen.getByRole('button', { name })
const gap = (n: number) => screen.getByRole('button', { name: new RegExp(`^Question ${n}`) })

beforeEach(() => polyfillDialog())

describe('matching: pick up a chip and place it (no pointer drag)', () => {
  it('places a picked-up chip into a gap, shows it there and returns it with Delete (one click only picks it up)', async () => {
    const user = userEvent.setup()
    const spy = mount(people(true))
    expect(gap(11)).toHaveAccessibleName('Question 11, empty')
    await user.click(chip('B. Food'))
    expect(chip('B. Food')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Picked up: B. Food.')
    await user.click(gap(11))
    expect(spy).toHaveBeenLastCalledWith('Q1', 'B')
    expect(gap(11)).toHaveAccessibleName('Question 11: B. Food. Press Enter to pick it up, drag it out, or press Delete to return it to the list.')
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    // A click on a filled gap never removes the answer: it picks the chip up.
    spy.mockClear()
    await user.click(gap(11))
    expect(spy).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Picked up: B. Food.')
    await user.keyboard('{Escape}')
    gap(11).focus()
    await user.keyboard('{Delete}')
    expect(spy).toHaveBeenLastCalledWith('Q1', '')
    expect(gap(11)).toHaveAccessibleName('Question 11, empty')
    expect(screen.getByRole('status')).toHaveTextContent('Question 11 cleared: B. Food is back in the list.')
  })

  it('works from the keyboard and Escape puts the chip down', async () => {
    const user = userEvent.setup()
    const spy = mount(people(true))
    chip('A. Finance').focus()
    await user.keyboard('{Enter}')
    expect(chip('A. Finance')).toHaveAttribute('aria-pressed', 'true')
    await user.keyboard('{Escape}')
    expect(chip('A. Finance')).toHaveAttribute('aria-pressed', 'false')
    gap(12).focus()
    await user.keyboard('{Enter}')
    expect(spy).not.toHaveBeenCalled()
    chip('C. Health').focus()
    await user.keyboard('{Enter}')
    gap(12).focus()
    await user.keyboard('{Enter}')
    expect(spy).toHaveBeenCalledWith('Q2', 'C')
  })

  it('a chip that may be used once leaves a blank slot in the list; returning it from its gap makes it available again', async () => {
    const user = userEvent.setup()
    const spy = mount(people(false))
    await user.click(chip('A. Finance'))
    await user.click(gap(11))
    // The placed chip is not offered (the slot stays, empty and hidden from assistive technology).
    expect(screen.queryByRole('button', { name: /^A. Finance/ })).toBeNull()
    expect(document.querySelector('.xp-chip--blank')).not.toBeNull()
    expect(gap(11)).toHaveAccessibleName('Question 11: A. Finance. Press Enter to pick it up, drag it out, or press Delete to return it to the list.')
    spy.mockClear()
    await user.click(gap(11))
    await user.click(screen.getByRole('list', { name: 'Options' }))
    expect(spy.mock.calls).toEqual([['Q1', '']])
    await user.click(chip('A. Finance'))
    await user.click(gap(12))
    expect(spy.mock.calls).toEqual([['Q1', ''], ['Q2', 'A']])
    expect(gap(11)).toHaveAccessibleName('Question 11, empty')
    expect(gap(12)).toHaveAccessibleName('Question 12: A. Finance. Press Enter to pick it up, drag it out, or press Delete to return it to the list.')
  })

  it('a filled gap can be dragged out (removes the answer), onto another gap (moves it) or onto a filled gap (swaps)', () => {
    const spy = mount(people(false))
    const dt = { setData: vi.fn(), getData: () => '', effectAllowed: '', types: ['text/plain'] }
    const slot = (n: number) => gap(n).parentElement as HTMLElement
    const place = (label: string, n: number) => {
      fireEvent.dragStart(chip(label).closest('li') as HTMLElement, { dataTransfer: dt })
      fireEvent.drop(slot(n), { dataTransfer: dt })
    }
    place('A. Finance', 11)
    place('B. Food', 12)
    expect(slot(11)).toHaveAttribute('draggable', 'true')
    spy.mockClear()
    // Onto the other filled gap: swap.
    fireEvent.dragStart(slot(11), { dataTransfer: dt })
    fireEvent.drop(slot(12), { dataTransfer: dt })
    fireEvent.dragEnd(slot(11), { dataTransfer: dt })
    expect(gap(11)).toHaveAccessibleName(/^Question 11: B. Food/)
    expect(gap(12)).toHaveAccessibleName(/^Question 12: A. Finance/)
    // Dropped anywhere that is not a gap: removed.
    spy.mockClear()
    fireEvent.dragStart(slot(12), { dataTransfer: dt })
    fireEvent.dragEnd(slot(12), { dataTransfer: dt })
    expect(spy).toHaveBeenLastCalledWith('Q2', '')
    expect(gap(12)).toHaveAccessibleName('Question 12, empty')
    expect(chip('A. Finance')).toBeInTheDocument()
  })

  it('moves a picked-up filled gap to an empty gap from the keyboard', async () => {
    const user = userEvent.setup()
    mount(people(false))
    await user.click(chip('A. Finance'))
    await user.click(gap(11))
    gap(11).focus()
    await user.keyboard('{Enter}')
    gap(12).focus()
    await user.keyboard('{Enter}')
    expect(gap(11)).toHaveAccessibleName('Question 11, empty')
    expect(gap(12)).toHaveAccessibleName(/^Question 12: A. Finance/)
  })

  it('a reusable chip stays in every gap it was placed in', async () => {
    const user = userEvent.setup()
    const spy = mount(people(true))
    await user.click(chip('A. Finance'))
    await user.click(gap(11))
    await user.click(chip('A. Finance'))
    await user.click(gap(12))
    expect(spy.mock.calls).toEqual([['Q1', 'A'], ['Q2', 'A']])
    expect(chip('A. Finance')).not.toHaveTextContent('placed in')
  })

  it('accepts a chip dragged into a gap and highlights the gap while it is over it', () => {
    const spy = mount(people(true))
    const dataTransfer = { setData: vi.fn(), getData: () => '', effectAllowed: '' }
    const item = chip('C. Health').closest('li')!
    expect(item).toHaveAttribute('draggable', 'true')
    fireEvent.dragStart(item, { dataTransfer })
    const slot = gap(12).parentElement!
    fireEvent.dragOver(slot, { dataTransfer })
    expect(gap(12)).toHaveClass('is-over')
    fireEvent.drop(slot, { dataTransfer })
    expect(spy).toHaveBeenCalledWith('Q2', 'C')
    expect(gap(12)).not.toHaveClass('is-over')
  })

  it('ignores a drop when nothing is being dragged, and is fully disabled when read only', () => {
    const spy = mount(people(true), { readOnly: true })
    const slot = gap(11).parentElement!
    fireEvent.drop(slot, { dataTransfer: { getData: () => '' } })
    expect(spy).not.toHaveBeenCalled()
    expect(chip('A. Finance')).toBeDisabled()
    expect(gap(11)).toBeDisabled()
  })

  it('opens a help dialog that explains drag and keyboard use', async () => {
    const user = userEvent.setup()
    mount(people(true))
    await user.click(screen.getByRole('button', { name: 'Help' }))
    const dialog = await screen.findByRole('dialog', { name: 'Moving an option into a gap' })
    expect(within(dialog).getByText(/press Enter on an option to pick it up/)).toBeInTheDocument()
    expect(within(dialog).getByText(/drag an option into a gap/)).toBeInTheDocument()
  })

  it('puts the gaps over the image when every question has a position, and lists them otherwise', async () => {
    const withAt = group('PLAN_MAP_DIAGRAM_LABELLING', { image_asset_id: 'IMG', options: opts }, [
      q('Q1', 1, 16, { marker: 'Staff room', x: 20, y: 30 }),
      q('Q2', 2, 17, { marker: 'Art room', x: 70.5, y: 80 }),
    ])
    mount(withAt)
    const first = await screen.findByRole('button', { name: /^Question 16/ })
    expect(first.parentElement).toHaveClass('xp-dropslot--overlay')
    expect(first.parentElement).toHaveStyle({ left: '20%', top: '30%' })
    expect(screen.queryByText('Staff room')).toBeNull()
  })

  it('lists the markers next to the image when the data has no positions', async () => {
    mount(group('PLAN_MAP_DIAGRAM_LABELLING', { image_asset_id: 'IMG', options: opts }, [q('Q1', 1, 16, { marker: 'Staff room' })]))
    await screen.findByRole('img')
    expect(screen.getByText('Staff room')).toBeInTheDocument()
    expect(gap(16).parentElement).not.toHaveClass('xp-dropslot--overlay')
  })
})

describe('completion: inline gaps in the template', () => {
  const notes = (template: string) =>
    group('NOTE_TABLE_FLOWCHART_COMPLETION', { max_words: 1, template }, [q('Q1', 1, 33), q('Q2', 2, 34)])

  it('shows the bold question number as the placeholder and puts the gap inside the sentence', async () => {
    const user = userEvent.setup()
    const spy = mount(notes('Enjoyment of a [[1]].\nGood [[2]] results'))
    const first = screen.getByLabelText('Question 33')
    expect(first).toHaveAttribute('placeholder', '33')
    expect(first.closest('p')).toHaveTextContent('Enjoyment of a')
    await user.type(first, 'k')
    expect(spy).toHaveBeenLastCalledWith('Q1', 'k')
  })

  it('turns "- " lines of a plain-text template into a bullet list', () => {
    mount(notes('Recommendations\n- Ask students about [[1]]\n- Train them as [[2]]'))
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]).getByLabelText('Question 33')).toBeInTheDocument()
    expect(screen.getByText('Recommendations')).toBeInTheDocument()
  })

  it('renders a template with markup as a document: headings, a table with spans and the gaps in its cells', () => {
    mount(
      notes(
        '<h3>Research findings</h3><table><tr><th colspan="2">Social</th></tr><tr><td>Positive experiences at [[1]]</td><td>Good <b>[[2]]</b></td></tr></table><script>alert(1)</script>',
      ),
    )
    expect(screen.getByRole('heading', { level: 3, name: 'Research findings' })).toBeInTheDocument()
    const table = screen.getByRole('table')
    expect(within(table).getByRole('columnheader', { name: 'Social' })).toHaveAttribute('colspan', '2')
    expect(within(table).getByLabelText('Question 33').closest('td')).toHaveTextContent('Positive experiences at')
    expect(within(table).getByLabelText('Question 34')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Table' })).toHaveAttribute('tabindex', '0')
    expect(document.querySelector('script')).toBeNull()
  })

  it('keeps a clean list of fields when the group has no template', () => {
    mount(group('SHORT_ANSWER', { max_words: 2 }, [q('Q1', 1, 5, { prompt: 'Name of the course' })]))
    expect(screen.getByLabelText('Name of the course')).toBeInTheDocument()
  })
})
