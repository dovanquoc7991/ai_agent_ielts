import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ExamPreview, ExamSkill, PreviewGroup, QuestionType } from '../../api'
import { TYPE_FAMILY, type QuestionFamily } from './families'
import { PreviewView } from './PreviewView'

// Diagram types fetch their image through the authorized endpoint; that is covered in exams.pages.test.tsx.
vi.mock('./AuthorizedMedia', () => ({ AuthorizedMedia: () => <div data-testid="media" /> }))

const TYPES = Object.keys(TYPE_FAMILY) as QuestionType[]
const SKILL_OF: Record<QuestionFamily, ExamSkill> = {
  singleChoice: 'READING',
  multiChoice: 'READING',
  trueFalse: 'READING',
  matching: 'READING',
  completion: 'READING',
  diagram: 'READING',
  writing: 'WRITING',
  speaking: 'SPEAKING',
}

const options = [
  { label: 'A', text: 'Alpha text' },
  { label: 'B', text: 'Beta text' },
  { label: 'C', text: 'Gamma text' },
]

/** Smallest student-safe payloads per family (API_CONTRACT "Payload rules"). */
function groupFor(type: QuestionType): PreviewGroup {
  const family = TYPE_FAMILY[type]
  const q = (n: number, payload: Record<string, unknown>) => ({ id: `Q${n}`, position: n, marks: 1, slot_label: null, payload })
  const base = { id: `G-${type}`, skill: SKILL_OF[family], question_type: type, title: `Group ${type}`, instruction: `Instruction ${type}`, scoring_mode: 'ORDERED' as const, passage_id: null }
  switch (family) {
    case 'singleChoice':
      return { ...base, payload: [], questions: [q(1, { prompt: `Prompt1 ${type}`, options: options.slice(0, 2) }), q(2, { prompt: `Prompt2 ${type}`, options: options.slice(0, 2) })] }
    case 'multiChoice':
      // PHP sends the empty question payloads as []; the prompt and options live on the group.
      return { ...base, scoring_mode: 'UNORDERED_SET', payload: { prompt: `GroupPrompt ${type}`, options, select_count: 2 }, questions: [{ ...q(1, {}), payload: [] }, { ...q(2, {}), payload: [] }] }
    case 'trueFalse':
      return { ...base, payload: [], questions: [q(1, { statement: `Statement1 ${type}` }), q(2, { statement: `Statement2 ${type}` })] }
    case 'matching':
      return { ...base, payload: { options, options_reusable: false }, questions: [q(1, { prompt: `Prompt1 ${type}` }), q(2, { prompt: `Prompt2 ${type}` })] }
    case 'completion':
      return { ...base, payload: { max_words: 2, template: 'Fill [[1]] and [[2]]' }, questions: [q(1, { prompt: `Prompt1 ${type}` }), q(2, { prompt: `Prompt2 ${type}` })] }
    case 'diagram':
      return { ...base, payload: { image_asset_id: 'M1', max_words: 1 }, questions: [q(1, { prompt: `Prompt1 ${type}`, marker: 'X1' }), q(2, { marker: 'X2' })] }
    case 'writing':
      return { ...base, payload: { min_words: 150 }, questions: [q(1, { prompt: `Prompt1 ${type}` })] }
    case 'speaking':
      return {
        ...base,
        payload: { topic: `Topic ${type}` },
        questions: [q(1, { prompt: `Prompt1 ${type}`, response_seconds: 30, ...(type === 'SPEAKING_PART_2' ? { bullets: ['who', 'when'], prep_seconds: 60 } : {}) })],
      }
  }
}

function previewOf(type: QuestionType, numbered: boolean): ExamPreview {
  const group = groupFor(type)
  const skill = group.skill
  return {
    is_preview: true,
    mode: 'SKILL_TEST',
    exam: { id: 'S1', title: 'Set', kind: 'SKILL_TEST', skill, module: 'ACADEMIC', version: 1, version_status: 'DRAFT', allowed_modes: ['SKILL_TEST'] },
    config: [],
    sections: [
      {
        skill,
        title: `Section ${type}`,
        position: 1,
        config: [],
        parts: [
          {
            label: 'Part 1',
            position: 1,
            instruction: null,
            passage: null,
            // Writing and Speaking groups are not numbered by the API (number_start is null).
            items: [{ position: 1, number_start: numbered ? 5 : null, number_end: numbered ? 4 + group.questions.length : null, group }],
          },
        ],
      },
    ],
  } as ExamPreview
}

describe('PreviewView renders every question type', () => {
  it('covers all 22 contract types', () => {
    expect(TYPES).toHaveLength(22)
  })

  it.each(TYPES)('%s: shows the group, the prompts and the question numbers', (type) => {
    const family = TYPE_FAMILY[type]
    const numbered = family !== 'writing' && family !== 'speaking'
    const view = render(<PreviewView preview={previewOf(type, numbered)} showKeys={false} />)
    const article = screen.getByRole('article', { name: `Group ${type}` })

    expect(within(article).getByText(`Instruction ${type}`)).toBeInTheDocument()
    const prompt = family === 'trueFalse' ? 'Statement1' : 'Prompt1'
    if (family === 'multiChoice') {
      expect(within(article).getByText(`GroupPrompt ${type}`)).toBeInTheDocument()
      expect(within(article).getByText('Alpha text', { exact: false })).toBeInTheDocument()
    } else if (family === 'diagram') {
      expect(within(article).getByText(`Prompt1 ${type}`)).toBeInTheDocument()
      expect(within(article).getByTestId('media')).toBeInTheDocument()
      expect(within(article).getByText(/X2/)).toBeInTheDocument()
    } else {
      expect(within(article).getByText(`${prompt} ${type}`)).toBeInTheDocument()
    }
    if (family === 'completion') {
      // The template renders as markup with each marker as a numbered gap box (not as plain text).
      expect(Array.from(article.querySelectorAll('.ex-tpl .ex-gap')).map((g) => g.textContent)).toEqual(['1', '2'])
      expect(article.querySelector('.ex-tpl')?.textContent).toBe('Fill 1 and 2')
    }
    if (family === 'matching') expect(within(article).getByText('Alpha text', { exact: false })).toBeInTheDocument()
    if (family === 'speaking' && type === 'SPEAKING_PART_2') expect(within(article).getByText('who')).toBeInTheDocument()

    const nums = Array.from(view.container.querySelectorAll('.ex-pq__num')).map((n) => n.textContent)
    if (numbered) expect(nums).toEqual(['5', '6'])
    else expect(nums).toEqual([])
    expect(article.querySelectorAll('li.ex-pq')).toHaveLength(groupFor(type).questions.length)
  })
})
