import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudentGroup } from '../../../api'
import { I18nProvider } from '../../../i18n/I18nProvider'
import { polyfillDialog } from '../../../test/helpers'
import type { AnswerMap } from '../logic/content'
import { AnswerPanel } from './AnswerPanel'

const q = (id: string, position: number, number: number, payload: Record<string, unknown> = {}) => ({ id, position, marks: 1, slot_label: null, payload, number })
const group = (question_type: string, payload: Record<string, unknown>, questions: ReturnType<typeof q>[]) =>
  ({ id: 'G', skill: 'READING', question_type, title: 'Group', instruction: null, scoring_mode: 'ORDERED', payload, passage_id: 'P', questions }) as unknown as StudentGroup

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
      <Harness g={g} spy={spy} {...extra} />
    </I18nProvider>,
  )
  return spy
}

beforeEach(() => polyfillDialog())

describe('Reading: True / False / Not Given and Yes / No / Not Given', () => {
  const tfng = () => group('TRUE_FALSE_NOT_GIVEN', {}, [q('Q1', 1, 1, { statement: 'The town began as a market.' }), q('Q2', 2, 2, { statement: 'The harbour never froze.' })])

  it('shows the statement with three native radios per question and stores TRUE / FALSE / NOT_GIVEN', async () => {
    const user = userEvent.setup()
    const spy = mount(tfng())
    const first = screen.getByRole('group', { name: 'The town began as a market.' })
    expect(within(first).getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual(['TRUE', 'FALSE', 'NOT GIVEN'])
    await user.click(within(first).getByRole('radio', { name: 'NOT GIVEN' }))
    expect(spy).toHaveBeenLastCalledWith('Q1', 'NOT_GIVEN')
    expect(within(first).getByRole('radio', { name: 'NOT GIVEN' })).toBeChecked()
    await user.click(within(screen.getByRole('group', { name: 'The harbour never froze.' })).getByRole('radio', { name: 'FALSE' }))
    expect(spy).toHaveBeenLastCalledWith('Q2', 'FALSE')
    // Changing the answer replaces it.
    await user.click(within(first).getByRole('radio', { name: 'TRUE' }))
    expect(spy).toHaveBeenLastCalledWith('Q1', 'TRUE')
    expect(within(first).getByRole('radio', { name: 'NOT GIVEN' })).not.toBeChecked()
  })

  it('is keyboard operable: arrows move the choice inside the radio group', async () => {
    const user = userEvent.setup()
    const spy = mount(tfng())
    const first = screen.getByRole('group', { name: 'The town began as a market.' })
    await user.click(within(first).getByRole('radio', { name: 'TRUE' }))
    await user.keyboard('{ArrowDown}')
    expect(spy).toHaveBeenLastCalledWith('Q1', 'FALSE')
  })

  it('uses YES / NO / NOT_GIVEN for the writer\'s-views type, labels the question number and keeps a restored answer', () => {
    mount(group('YES_NO_NOT_GIVEN', {}, [q('Q3', 1, 3, { statement: 'The writer admires the settlers.' })]), { initial: { Q3: { value: 'NO', flagged: false } } })
    const set = screen.getByRole('group', { name: 'The writer admires the settlers.' })
    expect(within(set).getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual(['YES', 'NO', 'NOT GIVEN'])
    expect(within(set).getByRole('radio', { name: 'NO' })).toBeChecked()
    expect(screen.getByRole('heading', { level: 3, name: 'Question 3' })).toBeInTheDocument()
  })

  it('is disabled when read only', () => {
    mount(tfng(), { readOnly: true })
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled()
  })
})

describe('Reading: matching', () => {
  const headings = [
    { label: 'i', text: 'The first settlers' },
    { label: 'ii', text: 'A change of climate' },
    { label: 'iii', text: 'Lessons for today' },
  ]

  it('matching headings: column headings, one gap per paragraph, headings as chips used once', async () => {
    const user = userEvent.setup()
    const spy = mount(
      group('MATCHING_HEADINGS', { options: headings, options_reusable: false, items_heading: 'Paragraphs', options_heading: 'List of Headings' }, [
        q('Q4', 1, 4, { prompt: 'Paragraph A' }),
        q('Q5', 2, 5, { prompt: 'Paragraph B' }),
      ]),
    )
    expect(screen.getByRole('heading', { name: 'Paragraphs' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'List of Headings' })).toBeInTheDocument()
    expect(screen.getByText('Paragraph A')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ii. A change of climate' }))
    await user.click(screen.getByRole('button', { name: /^Question 4/ }))
    expect(spy).toHaveBeenLastCalledWith('Q4', 'ii')
    // Used once: the chip leaves a blank slot and cannot fill the second gap.
    expect(screen.queryByRole('button', { name: /^ii\. A change/ })).toBeNull()
  })

  it('matching information: paragraph letters reusable across statements', async () => {
    const user = userEvent.setup()
    const spy = mount(
      group('MATCHING_INFORMATION', { options: [{ label: 'A', text: 'Paragraph A' }, { label: 'B', text: 'Paragraph B' }] }, [
        q('Q1', 1, 10, { prompt: 'a reference to tides' }),
        q('Q2', 2, 11, { prompt: 'a mention of salt' }),
      ]),
    )
    await user.click(screen.getByRole('button', { name: 'A. Paragraph A' }))
    await user.click(screen.getByRole('button', { name: /^Question 10/ }))
    await user.click(screen.getByRole('button', { name: 'A. Paragraph A' }))
    await user.click(screen.getByRole('button', { name: /^Question 11/ }))
    expect(spy.mock.calls).toEqual([['Q1', 'A'], ['Q2', 'A']])
  })

  it('matching features and sentence endings use the same board (endings stack the gap under the stem)', async () => {
    const user = userEvent.setup()
    const spy = mount(group('MATCHING_SENTENCE_ENDINGS', { options: [{ label: 'A', text: 'were farmers.' }, { label: 'B', text: 'built boats.' }] }, [q('Q1', 1, 13, { prompt: 'The early settlers' })]))
    expect(screen.getByText('The early settlers').closest('.xp-match')).toHaveClass('xp-match--stacked')
    await user.click(screen.getByRole('button', { name: 'B. built boats.' }))
    await user.click(screen.getByRole('button', { name: /^Question 13/ }))
    expect(spy).toHaveBeenLastCalledWith('Q1', 'B')
  })
})

describe('Reading: completion and choice', () => {
  it('summary with a word bank: chips fill the gaps inside the text', async () => {
    const user = userEvent.setup()
    const spy = mount(
      group('SUMMARY_COMPLETION', { template: 'The town traded in [[1]] and later in [[2]].', word_bank: [{ label: 'A', text: 'salt' }, { label: 'B', text: 'wool' }] }, [q('Q7', 1, 7), q('Q8', 2, 8)]),
    )
    await user.click(screen.getByRole('button', { name: 'B. wool' }))
    await user.click(screen.getByRole('button', { name: /^Question 7/ }))
    expect(spy).toHaveBeenLastCalledWith('Q7', 'B')
  })

  it('summary without a word bank: typed gaps inside the template', async () => {
    const user = userEvent.setup()
    const spy = mount(group('SUMMARY_COMPLETION', { max_words: 2, template: 'The town traded in [[1]].' }, [q('Q7', 1, 7)]))
    await user.type(screen.getByLabelText('Question 7'), 'salt')
    expect(spy).toHaveBeenLastCalledWith('Q7', 'salt')
  })

  it('note / table / flow-chart completion keeps the table markup with the gaps in the cells', () => {
    mount(group('NOTE_TABLE_FLOWCHART_COMPLETION', { max_words: 1, template: '<table><tr><th>Year</th><th>Event</th></tr><tr><td>1820</td><td>[[1]]</td></tr></table>' }, [q('Q1', 1, 20)]))
    expect(within(screen.getByRole('table')).getByLabelText('Question 20')).toBeInTheDocument()
  })

  it('sentence completion and short answer without a template: one labelled field per question', async () => {
    const user = userEvent.setup()
    const spy = mount(group('SHORT_ANSWER', { max_words: 2 }, [q('Q9', 1, 9, { prompt: 'What did ships carry out?' })]))
    await user.type(screen.getByLabelText('What did ships carry out?'), 'tin')
    expect(spy).toHaveBeenLastCalledWith('Q9', 'tin')
  })

  it('sentence completion with a blank in the prompt shows the inline gap, numbered by its placeholder', async () => {
    const user = userEvent.setup()
    const spy = mount(group('SENTENCE_COMPLETION', { max_words: 2 }, [q('Q8', 1, 8, { prompt: 'The town was founded by ______ in 1800.' })]))
    const gap = screen.getByRole('textbox', { name: 'Question 8' })
    expect(gap).toHaveClass('xp-gap')
    expect(gap).toHaveAttribute('placeholder', '8')
    expect(screen.getByText(/The town was founded by/)).toBeInTheDocument()
    await user.type(gap, 'sailors')
    expect(spy).toHaveBeenLastCalledWith('Q8', 'sailors')
  })

  it('diagram label completion types the word into a gap per label when there is no option list', async () => {
    const user = userEvent.setup()
    const spy = mount(group('DIAGRAM_LABEL_COMPLETION', { max_words: 1 }, [q('Q1', 1, 30, { prompt: 'Label 1' })]))
    await user.type(screen.getByLabelText('Label 1'), 'x')
    expect(spy).toHaveBeenLastCalledWith('Q1', 'x')
  })

  it('single choice and choose-TWO work in Reading', async () => {
    const user = userEvent.setup()
    const opts = [{ label: 'A', text: 'Library' }, { label: 'B', text: 'Cafe' }, { label: 'C', text: 'Gym' }]
    const spy = mount(group('MULTIPLE_CHOICE_MULTI', { prompt: 'Which TWO?', options: opts, select_count: 2 }, [q('Q1', 1, 11), q('Q2', 2, 12)]))
    await user.click(screen.getByRole('checkbox', { name: 'A. Library' }))
    await user.click(screen.getByRole('checkbox', { name: 'C. Gym' }))
    expect(spy.mock.calls).toEqual([['Q1', 'A'], ['Q2', 'C']])
    expect(screen.getByRole('checkbox', { name: 'B. Cafe' })).toBeDisabled()
  })
})
