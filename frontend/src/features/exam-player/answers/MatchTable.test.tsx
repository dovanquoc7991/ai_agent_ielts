import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { StudentGroup } from '../../../api'
import { I18nProvider } from '../../../i18n/I18nProvider'
import type { AnswerMap } from '../logic/content'
import { AnswerPanel } from './AnswerPanel'

const q = (id: string, position: number, number: number, prompt: string) => ({ id, position, marks: 1, slot_label: null, payload: { prompt }, number })
const options = [
  { label: 'A', text: 'Elizabeth Blackburn' },
  { label: 'B', text: 'Dr Michael Fossil' },
  { label: 'C', text: 'Dr Elissa Appel' },
  { label: 'D', text: 'Dr Christian Werner' },
]
const table = (display?: string) =>
  ({
    id: 'G',
    skill: 'READING',
    question_type: 'MATCHING_FEATURES',
    title: 'Researchers',
    instruction: null,
    scoring_mode: 'ORDERED',
    payload: { options, options_reusable: true, options_heading: 'List of Researchers', ...(display ? { display } : {}) },
    passage_id: 'P',
    questions: [
      q('Q21', 1, 21, 'Consuming too much food is associated with cell ageing.'),
      q('Q22', 2, 22, 'Telomeres and telomerase have a defensive function.'),
      q('Q23', 3, 23, 'An anti-ageing medication will be available in the near future.'),
    ],
  }) as unknown as StudentGroup

function mount(g: StudentGroup, readOnly = false, initial: AnswerMap = {}) {
  const spy = vi.fn()
  function Harness() {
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
  render(
    <I18nProvider>
      <Harness />
    </I18nProvider>,
  )
  return spy
}

describe('matching as a table (display TABLE)', () => {
  it('renders the option list with names and 3 rows x 4 radios', () => {
    mount(table('TABLE'))
    const list = screen.getByRole('table', { name: 'List of Researchers' })
    expect(within(list).getByText('Dr Elissa Appel')).toBeInTheDocument()
    expect(screen.getAllByRole('radio')).toHaveLength(12)
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(expect.arrayContaining(['A', 'B', 'C', 'D']))
    expect(screen.getByText('Telomeres and telomerase have a defensive function.')).toBeInTheDocument()
  })

  it('records the answer with the option label and announces it', async () => {
    const user = userEvent.setup()
    const spy = mount(table('TABLE'))
    await user.click(screen.getByRole('radio', { name: 'Question 22, A. Elizabeth Blackburn' }))
    expect(spy).toHaveBeenLastCalledWith('Q22', 'A')
    expect(screen.getByRole('radio', { name: 'Question 22, A. Elizabeth Blackburn' })).toBeChecked()
    expect(screen.getByRole('status')).toHaveTextContent('Question 22: A. Elizabeth Blackburn selected.')
  })

  it('works with the keyboard (Tab into a row, arrow keys between options)', async () => {
    const user = userEvent.setup()
    const spy = mount(table('TABLE'))
    await user.tab()
    expect(screen.getByRole('radio', { name: 'Question 21, A. Elizabeth Blackburn' })).toHaveFocus()
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(spy).toHaveBeenLastCalledWith('Q21', 'C')
  })

  it('is read only in review and keeps the existing answer', () => {
    mount(table('TABLE'), true, { Q23: { value: 'B', flagged: false } })
    expect(screen.getByRole('radio', { name: 'Question 23, B. Dr Michael Fossil' })).toBeChecked()
    expect(screen.getAllByRole('radio').every((r) => (r as HTMLInputElement).disabled)).toBe(true)
  })

  it('other matching groups keep the chip board, now with letter and name on the chips', () => {
    mount(table())
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'A. Elizabeth Blackburn' })).toHaveTextContent('A Elizabeth Blackburn')
  })
})
