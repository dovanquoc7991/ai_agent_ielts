import { describe, expect, it } from 'vitest'
import type { StudentQuestion } from '../../../api'
import type { PartView } from './content'
import { headingSlots, paragraphLetter } from './paragraphs'

const q = (id: string, payload: unknown) => ({ id, position: 1, marks: 1, slot_label: null, payload, number: 1 }) as unknown as StudentQuestion
const part = (type: string, questions: StudentQuestion[]) => ({ items: [{ group: { question_type: type, questions } }] }) as unknown as PartView

describe('paragraphLetter', () => {
  it('prefers payload.paragraph and falls back to the prompt', () => {
    expect(paragraphLetter(q('1', { paragraph: 'c', prompt: 'Paragraph B' }))).toBe('C')
    expect(paragraphLetter(q('1', { prompt: 'Paragraph B' }))).toBe('B')
    expect(paragraphLetter(q('1', { prompt: 'paragraph d: tides' }))).toBe('D')
  })
  it('is null when nothing names a paragraph', () => {
    expect(paragraphLetter(q('1', { prompt: 'The second paragraph' }))).toBeNull()
    expect(paragraphLetter(q('1', { paragraph: 'AB' }))).toBeNull()
    expect(paragraphLetter(q('1', []))).toBeNull()
  })
})

describe('headingSlots', () => {
  it('maps letters to question ids for matching headings only, the first question wins a letter', () => {
    expect([...headingSlots(part('MATCHING_HEADINGS', [q('a', { prompt: 'Paragraph A' }), q('b', { paragraph: 'A' }), q('c', { prompt: 'x' })]))]).toEqual([['A', 'a']])
    expect(headingSlots(part('MATCHING_INFORMATION', [q('a', { prompt: 'Paragraph A' })])).size).toBe(0)
  })
})
