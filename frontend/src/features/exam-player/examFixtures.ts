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

export const UNTIMED_CONFIG: AttemptConfig = {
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
    access: { allowed: true, reason: null },
    active_attempt_id: null,
    thumbnail_url: null,
    first_published_at: null,
    is_new: false,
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
    mode: 'SKILL_TEST',
    exam: { id: 'S1', title: 'Listening set', kind: 'SKILL_TEST', skill: 'LISTENING', module: 'BOTH', version: 1, version_status: 'DRAFT', allowed_modes: ['SKILL_TEST', 'PART_TEST'] },
    config: UNTIMED_CONFIG as never,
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

/* ---------- Reading (Sprint 9) ---------- */

const rgroup = (id: string, question_type: string, payload: Record<string, unknown> | unknown[], questions: ReturnType<typeof q>[], passageId: string) => ({
  ...group(id, question_type, payload, questions, `Reading group ${id}`),
  skill: 'READING' as const,
  passage_id: passageId,
})
const headings = [
  { label: 'i', text: 'The first settlers' },
  { label: 'ii', text: 'A change of climate' },
  { label: 'iii', text: 'Lessons for today' },
]
const longBody = (n: number) => Array.from({ length: 24 }, (_, i) => `<p>${i < 4 ? `<strong>${'ABCD'[i]}</strong> ` : ''}Paragraph ${n}-${i + 1}. ${'The old harbour town grew slowly around its market. '.repeat(8)}</p>`).join('')

/** Two Reading passages (parts), every answer family once; numbers 1-13. Part 1 has 1-8, part 2 has 9-13. */
export function makeReadingContent(): StudentContent {
  const passage = (id: string, n: number, title: string) => ({ id, skill: 'READING' as const, title, body: longBody(n), audio: null })
  return {
    sections: [
      {
        title: 'Reading',
        skill: 'READING',
        position: 1,
        parts: [
          {
            label: 'Part 1',
            position: 1,
            instruction: null,
            passage: passage('RP1', 1, 'The Harbour Town'),
            items: [
              {
                position: 1,
                number_start: 1,
                number_end: 2,
                group: rgroup('RG1', 'TRUE_FALSE_NOT_GIVEN', {}, [q('RQ1', 1, 1, { statement: 'The town began as a market.' }), q('RQ2', 2, 2, { statement: 'The harbour never froze.' })], 'RP1'),
              },
              {
                position: 2,
                number_start: 3,
                number_end: 3,
                group: rgroup('RG2', 'YES_NO_NOT_GIVEN', {}, [q('RQ3', 1, 3, { statement: 'The writer admires the settlers.' })], 'RP1'),
              },
              {
                position: 3,
                number_start: 4,
                number_end: 5,
                group: rgroup('RG3', 'MATCHING_HEADINGS', { options: headings, options_reusable: false, items_heading: 'Paragraphs', options_heading: 'List of Headings' }, [q('RQ4', 1, 4, { prompt: 'Paragraph A' }), q('RQ5', 2, 5, { prompt: 'Paragraph B' })], 'RP1'),
              },
              {
                position: 4,
                number_start: 6,
                number_end: 6,
                group: rgroup('RG4', 'MULTIPLE_CHOICE_SINGLE', {}, [q('RQ6', 1, 6, { prompt: 'What is the main idea?', options: opts })], 'RP1'),
              },
              {
                position: 5,
                number_start: 7,
                number_end: 8,
                group: rgroup(
                  'RG5',
                  'SUMMARY_COMPLETION',
                  { template: 'The town traded in [[1]] and later in [[2]].', word_bank: [{ label: 'A', text: 'salt' }, { label: 'B', text: 'wool' }, { label: 'C', text: 'tin' }] },
                  [q('RQ7', 1, 7), q('RQ8', 2, 8)],
                  'RP1',
                ),
              },
            ],
          },
          {
            label: 'Part 2',
            position: 2,
            instruction: null,
            passage: passage('RP2', 2, 'Tides and Trade'),
            items: [
              {
                position: 1,
                number_start: 9,
                number_end: 9,
                group: rgroup('RG6', 'SHORT_ANSWER', { max_words: 2 }, [q('RQ9', 1, 9, { prompt: 'What did ships carry out?' })], 'RP2'),
              },
              {
                position: 2,
                number_start: 10,
                number_end: 10,
                group: rgroup('RG7', 'MATCHING_INFORMATION', { options: [{ label: 'A', text: 'Paragraph A' }, { label: 'B', text: 'Paragraph B' }], items_heading: 'Information' }, [q('RQ10', 1, 10, { prompt: 'a reference to tides' })], 'RP2'),
              },
              {
                position: 3,
                number_start: 11,
                number_end: 12,
                group: rgroup('RG8', 'MULTIPLE_CHOICE_MULTI', { prompt: 'Which TWO things are mentioned?', options: opts, select_count: 2 }, [q('RQ11', 1, 11), q('RQ12', 2, 12)], 'RP2'),
              },
              {
                position: 4,
                number_start: 13,
                number_end: 13,
                group: rgroup('RG9', 'SENTENCE_COMPLETION', { max_words: 1 }, [q('RQ13', 1, 13, { prompt: 'The harbour wall was built of ____.' })], 'RP2'),
              },
            ],
          },
        ],
      },
    ],
  } as unknown as StudentContent
}

export function makeReadingAttempt(over: Partial<StudentAttempt> = {}): StudentAttempt {
  return makeAttempt({
    id: 'RATT1',
    exam: { id: 'REX1', slug: 'reading-test-1', title: 'Reading Test 1', kind: 'PART_TEST', skill: 'READING', module: 'ACADEMIC', version: 1 },
    content: makeReadingContent(),
    ...over,
  })
}

export function makeReadingDetail(over: Partial<StudentExamDetail> = {}): StudentExamDetail {
  return makeExamDetail({
    id: 'REX1',
    slug: 'reading-test-1',
    title: 'Reading Test 1',
    skill: 'READING',
    question_count: 13,
    sections: [
      {
        title: 'Reading',
        skill: 'READING',
        position: 1,
        parts: [
          { label: 'Part 1', position: 1, instruction: null, question_count: 8 },
          { label: 'Part 2', position: 2, instruction: null, question_count: 5 },
        ],
      },
    ],
    ...over,
  })
}

/** The admin preview of the Reading exam (no `number`, no keys). */
export function makeReadingPreview(): ExamPreview {
  const base = makePreview()
  return {
    ...base,
    exam: { ...base.exam, title: 'Reading set', skill: 'READING' },
    sections: makeReadingContent().sections.map((section) => ({
      ...section,
      config: [],
      parts: section.parts.map((part) => ({
        ...part,
        items: part.items.map((item) => ({ ...item, group: { ...item.group, questions: item.group.questions.map(({ number: _n, ...rest }) => rest) } })),
      })),
    })),
  } as unknown as ExamPreview
}

const writingGroup = (id: string, type: 'WRITING_TASK_1_ACADEMIC' | 'WRITING_TASK_2', questionId: string, prompt: string, payload: Record<string, unknown>) => ({
  ...group(id, type, payload, [{ ...q(questionId, 1, 1, { prompt }), number: null as unknown as number }], `Writing ${type === 'WRITING_TASK_2' ? 'Task 2' : 'Task 1'}`),
  skill: 'WRITING' as const,
  question_type: type,
})

/** A Writing attempt: Task 1 (with an image) and Task 2, one question each, no numbers. */
export function makeWritingAttempt(over: Partial<StudentAttempt> = {}): StudentAttempt {
  return makeAttempt({
    id: 'WATT1',
    mode: 'SKILL_TEST',
    exam: { id: 'WEX1', slug: 'writing-test-1', title: 'Writing Test 1', kind: 'SKILL_TEST', skill: 'WRITING', module: 'ACADEMIC', version: 1 },
    deadline_at: null,
    content: {
      sections: [
        {
          title: 'Writing',
          skill: 'WRITING',
          position: 1,
          parts: [
            {
              label: 'Writing',
              position: 1,
              instruction: null,
              passage: null,
              items: [
                { position: 1, number_start: null, number_end: null, group: writingGroup('WG1', 'WRITING_TASK_1_ACADEMIC', 'WQ1', 'Summarise the chart below.', { min_words: 150, image_asset_id: 'WIMG1' }) },
                { position: 2, number_start: null, number_end: null, group: writingGroup('WG2', 'WRITING_TASK_2', 'WQ2', 'Write about the following topic:\n\n**Both views should be discussed.**\n\n**Give your opinion.**\n\nGive reasons for your answer.', { min_words: 250, suggested_minutes: 45 }) },
              ],
            },
          ],
        },
      ],
    },
    ...over,
  })
}

const speakingGroup = (id: string, part: 1 | 2 | 3, questions: { id: string; prompt: string; bullets?: string[] }[], timing: { prep_seconds: number; response_seconds: number }) => ({
  ...group(
    id,
    `SPEAKING_PART_${part}` as 'WRITING_TASK_2',
    { topic: part === 2 ? 'A place' : 'Hometown' },
    questions.map((x, i) => ({
      ...q(x.id, i + 1, i + 1, { prompt: x.prompt, bullets: x.bullets ?? [] }),
      number: null as unknown as number,
      timing: { part, ...timing, max_duration_ms: (timing.response_seconds + 10) * 1000 },
    })),
    `Speaking Part ${part}`,
  ),
  skill: 'SPEAKING' as const,
  question_type: `SPEAKING_PART_${part}` as 'WRITING_TASK_2',
})

/** A Speaking attempt: Part 1 (two questions), Part 2 (cue card), Part 3 (one question), no numbers. */
export function makeSpeakingAttempt(over: Partial<StudentAttempt> = {}): StudentAttempt {
  return makeAttempt({
    id: 'SATT1',
    mode: 'SKILL_TEST',
    exam: { id: 'SEX1', slug: 'speaking-test-1', title: 'Speaking Test 1', kind: 'SKILL_TEST', skill: 'SPEAKING', module: 'ACADEMIC', version: 1 },
    deadline_at: null,
    content: {
      sections: [
        {
          title: 'Speaking',
          skill: 'SPEAKING',
          position: 1,
          parts: [
            {
              label: 'Speaking',
              position: 1,
              instruction: null,
              passage: null,
              items: [
                { position: 1, number_start: null, number_end: null, group: speakingGroup('SG1', 1, [{ id: 'SQ1', prompt: 'Where do you live?' }, { id: 'SQ2', prompt: 'Do you like it?' }], { prep_seconds: 0, response_seconds: 60 }) },
                { position: 2, number_start: null, number_end: null, group: speakingGroup('SG2', 2, [{ id: 'SQ3', prompt: 'Describe a place you visited.', bullets: ['where it is', 'why you went'] }], { prep_seconds: 60, response_seconds: 120 }) },
                { position: 3, number_start: null, number_end: null, group: speakingGroup('SG3', 3, [{ id: 'SQ4', prompt: 'Why do people travel?' }], { prep_seconds: 0, response_seconds: 90 }) },
              ],
            },
          ],
        },
      ],
    },
    ...over,
  })
}
