import type { AttemptConfig, ExamPreview, StudentAttempt, StudentContent, StudentExam, StudentExamDetail } from '../../api'

/** API-shaped fixtures for the student exam tests (Sprint 8 contract). */

export const NOW = '2026-12-03T10:00:00+00:00'
export const DEADLINE = '2026-12-03T10:30:00+00:00'

export const PART_TEST_CONFIG: AttemptConfig = {
  timer: { scope: 'part', seconds: null, enforced: true },
  navigation: { order: 'free', return_to_previous_section: true },
  feedback: { mode: 'after_submit', explanations: true },
  audio: { replay: false, pausable: false },
  review: { flagging: true, highlight: true, notes: true },
  retry: { allowed: true },
  autosave: { interval_ms: 500, grace_seconds: 10 },
}

export const PRACTICE_CONFIG: AttemptConfig = {
  timer: { scope: 'none', seconds: null, enforced: false },
  navigation: { order: 'free', return_to_previous_section: true },
  feedback: { mode: 'immediate', explanations: true },
  audio: { replay: true, pausable: true },
  review: { flagging: true, highlight: true, notes: true },
  retry: { allowed: true },
  autosave: { interval_ms: 500, grace_seconds: 10 },
}

const q = (id: string, position: number, number: number, payload: Record<string, unknown> | unknown[] = []) => ({
  id,
  position,
  marks: 1,
  slot_label: null,
  payload,
  number,
})
const opts = [
  { label: 'A', text: 'Library' },
  { label: 'B', text: 'Cafe' },
  { label: 'C', text: 'Gym' },
]
const group = (id: string, question_type: string, payload: Record<string, unknown> | unknown[], questions: ReturnType<typeof q>[], title = `Group ${id}`) => ({
  id,
  skill: 'LISTENING' as const,
  question_type,
  title,
  instruction: `Instruction ${id}`,
  scoring_mode: 'ORDERED' as const,
  payload,
  passage_id: null,
  questions,
})

/** Two parts, one audio each; every Listening answer family appears once. Numbers 1-9. */
export function makeContent(): StudentContent {
  return {
    sections: [
      {
        title: 'Listening',
        skill: 'LISTENING',
        position: 1,
        parts: [
          {
            label: 'Part 1',
            position: 1,
            instruction: 'You will hear a conversation.',
            passage: {
              id: 'PASS1',
              skill: 'LISTENING',
              title: 'Part 1 audio',
              body: null,
              audio: { id: 'AUD1', kind: 'AUDIO', mime_type: 'audio/mpeg', duration_ms: 120_000, width: null, height: null, alt_text: null },
            },
            items: [
              {
                position: 1,
                number_start: 1,
                number_end: 2,
                group: group('G1', 'MULTIPLE_CHOICE_SINGLE', [], [
                  q('Q1', 1, 1, { prompt: 'Where do they meet?', options: opts }),
                  q('Q2', 2, 2, { prompt: 'When do they meet?', options: opts }),
                ]),
              },
              {
                position: 2,
                number_start: 3,
                number_end: 4,
                group: group('G2', 'MULTIPLE_CHOICE_MULTI', { prompt: 'Which TWO things are mentioned?', options: opts, select_count: 2 }, [q('Q3', 1, 3), q('Q4', 2, 4)]),
              },
              {
                position: 3,
                number_start: 5,
                number_end: 5,
                group: group('G3', 'MATCHING', { options: opts, options_reusable: true }, [q('Q5', 1, 5, { prompt: 'The quiet room' })]),
              },
              {
                position: 4,
                number_start: 6,
                number_end: 7,
                group: group('G4', 'FORM_COMPLETION', { max_words: 2, template: 'Name: [[1]]\nPhone: [[2]]' }, [q('Q6', 1, 6, { prompt: 'name' }), q('Q7', 2, 7, { prompt: 'phone' })]),
              },
              {
                position: 5,
                number_start: 8,
                number_end: 8,
                group: group('G5', 'PLAN_MAP_DIAGRAM_LABELLING', { image_asset_id: 'IMG1', options: opts }, [q('Q8', 1, 8, { marker: 'Building 1' })]),
              },
            ],
          },
          {
            label: 'Part 2',
            position: 2,
            instruction: null,
            passage: {
              id: 'PASS2',
              skill: 'LISTENING',
              title: 'Part 2 audio',
              body: null,
              audio: { id: 'AUD2', kind: 'AUDIO', mime_type: 'audio/mpeg', duration_ms: 90_000, width: null, height: null, alt_text: null },
            },
            items: [
              {
                position: 1,
                number_start: 9,
                number_end: 9,
                group: group('G6', 'SHORT_ANSWER', { max_words: 3 }, [q('Q9', 1, 9, { prompt: 'What is the speaker studying?' })]),
              },
            ],
          },
        ],
      },
    ],
  } as unknown as StudentContent
}

export function makeAttempt(over: Partial<StudentAttempt> = {}): StudentAttempt {
  return {
    id: 'ATT1',
    mode: 'PART_TEST',
    status: 'IN_PROGRESS',
    result_status: 'PENDING',
    exam: { id: 'EX1', slug: 'listening-test-1', title: 'Listening Test 1', kind: 'PART_TEST', skill: 'LISTENING', module: 'ACADEMIC', version: 1 },
    config: PART_TEST_CONFIG,
    started_at: NOW,
    deadline_at: DEADLINE,
    submitted_at: null,
    expired_at: null,
    server_now: NOW,
    last_position: null,
    answers: [],
    content: makeContent(),
    ...over,
  }
}

export function makeExam(over: Partial<StudentExam> = {}): StudentExam {
  return {
    id: 'EX1',
    slug: 'listening-test-1',
    title: 'Listening Test 1',
    kind: 'PART_TEST',
    skill: 'LISTENING',
    module: 'ACADEMIC',
    version: 1,
    question_count: 9,
    access: { allowed: true, feature_key: 'listening', cost: 1 },
    active_attempt_id: null,
    ...over,
  }
}

export function makeExamDetail(over: Partial<StudentExamDetail> = {}): StudentExamDetail {
  return {
    ...makeExam(),
    config: PART_TEST_CONFIG,
    time_limit_seconds: 1800,
    sections: [
      {
        title: 'Listening',
        skill: 'LISTENING',
        position: 1,
        parts: [
          { label: 'Part 1', position: 1, instruction: 'You will hear a conversation.', question_count: 8 },
          { label: 'Part 2', position: 2, instruction: null, question_count: 1 },
        ],
      },
    ],
    ...over,
  }
}

export const saveOk = (ids: { question_id: string; client_seq: number }[]) => ({
  data: {
    server_now: NOW,
    deadline_at: DEADLINE,
    status: 'IN_PROGRESS',
    results: ids.map((i) => ({ question_id: i.question_id, applied: true, client_seq: i.client_seq })),
  },
})

/** The admin preview (`GET .../preview`) of the same exam: no `number` on the questions, a `key` on each when asked for. */
export function makePreview(withKeys = false): ExamPreview {
  const strip = <T extends { questions: { id: string; number?: number | null }[] }>(g: T): T => ({
    ...g,
    questions: g.questions.map(({ number: _number, ...rest }) => ({
      ...rest,
      ...(withKeys ? { key: { answers: [{ value: `key-${rest.id}`, is_primary: true }], explanation: { en: `Why ${rest.id}`, vi: '' } } } : {}),
    })),
  })
  return {
    is_preview: true,
    mode: 'PRACTICE',
    exam: { id: 'S1', title: 'Listening set', kind: 'PRACTICE', skill: 'LISTENING', module: 'BOTH', version: 1, version_status: 'DRAFT', allowed_modes: ['PRACTICE', 'PART_TEST'] },
    config: PRACTICE_CONFIG as never,
    sections: makeContent().sections.map((section) => ({
      ...section,
      config: [],
      parts: section.parts.map((part) => ({
        ...part,
        passage: part.passage && { ...part.passage, audio: part.passage.audio && { ...part.passage.audio, admin_file_url: `/api/v1/admin/media/${part.passage.audio.id}/file` } },
        items: part.items.map((item) => ({ ...item, group: strip(item.group) })),
      })),
    })),
  } as unknown as ExamPreview
}
