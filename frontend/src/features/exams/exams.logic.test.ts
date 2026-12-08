import { describe, expect, it } from 'vitest'
import type { AdminExamVersion, QuestionType, VersionGroupRef } from '../../api'
import en from '../../i18n/messages/en'
import vi from '../../i18n/messages/vi'
import { enT } from '../../i18n/translate'
import { draftToConfig, configToDraft, validateConfig } from './configFields'
import { elementIdForPath, fromVersion, numberItems, pathCrumbs, toVersionBody, validateVersion, type VersionDraft } from './composerDraft'
import { TYPE_FAMILY, TYPES_BY_SKILL, familyOf } from './families'
import { changeSkill, changeType, emptyGroup, errorAt, newAnswer, toGroupBody, validateGroup, withSelectCount, type GroupDraft } from './groupDraft'

const ALL_TYPES = Object.keys(TYPE_FAMILY) as QuestionType[]

describe('type -> family map', () => {
  it('covers all 22 contract types with exactly eight families', () => {
    expect(ALL_TYPES).toHaveLength(22)
    expect(new Set(Object.values(TYPE_FAMILY)).size).toBe(8)
  })

  it('every type is offered by exactly the skills the contract allows, and none is orphaned', () => {
    const offered = Object.values(TYPES_BY_SKILL).flat()
    expect(new Set(offered)).toEqual(new Set(ALL_TYPES))
    expect(TYPES_BY_SKILL.WRITING.map(familyOf)).toEqual(['writing', 'writing', 'writing'])
    expect(TYPES_BY_SKILL.SPEAKING.map(familyOf)).toEqual(['speaking', 'speaking', 'speaking'])
    // FORM_COMPLETION and MATCHING are Listening only; Reading has no MATCHING.
    expect(TYPES_BY_SKILL.READING).not.toContain('MATCHING')
    expect(TYPES_BY_SKILL.LISTENING).toContain('FORM_COMPLETION')
  })
})

const fill = (d: GroupDraft, patch: Partial<GroupDraft>): GroupDraft => ({ ...d, title: 'T', ...patch })

describe('group draft -> API body (one payload shape per family)', () => {
  it('single choice: options live in the question payload, the key in answers', () => {
    const d = fill(emptyGroup('READING'), {})
    d.questions[0] = { ...d.questions[0], prompt: ' Q? ', options: [{ uid: 'a', label: 'A', text: 'one' }, { uid: 'b', label: 'B', text: 'two' }], answers: [newAnswer('B')] }
    const body = toGroupBody(d)
    expect(body.payload).toEqual({})
    expect(body.questions[0]).toMatchObject({ payload: { prompt: 'Q?', options: [{ label: 'A', text: 'one' }, { label: 'B', text: 'two' }] }, answers: [{ value: 'B' }], marks: 1 })
    expect(body.passage_id).toBeNull()
  })

  it('multi choice: group payload carries prompt, options and select_count; one question per answer', () => {
    let d = changeType(emptyGroup('READING'), 'MULTIPLE_CHOICE_MULTI')
    expect(d.questions).toHaveLength(2)
    d = withSelectCount(d, '3')
    expect(d.questions).toHaveLength(3)
    d = { ...d, title: 'T', prompt: 'Pick', questions: d.questions.map((q, i) => ({ ...q, answers: [newAnswer(['A', 'B', 'C'][i])] })) }
    const body = toGroupBody(d)
    expect(body.payload).toMatchObject({ prompt: 'Pick', select_count: 3 })
    expect(body.questions.map((q) => q.answers[0].value)).toEqual(['A', 'B', 'C'])
    expect(body.questions[0].payload).toEqual({})
  })

  it('true/false and yes/no use a statement and a canonical value', () => {
    const d = changeType(emptyGroup('READING'), 'YES_NO_NOT_GIVEN')
    d.questions[0] = { ...d.questions[0], prompt: 'S', answers: [newAnswer('NOT_GIVEN')] }
    expect(toGroupBody(fill(d, {})).questions[0]).toMatchObject({ payload: { statement: 'S' }, answers: [{ value: 'NOT_GIVEN' }] })
  })

  it('matching: options in the group payload with the reuse flag', () => {
    const d = changeType(emptyGroup('LISTENING'), 'MATCHING')
    expect(toGroupBody(fill(d, { optionsReusable: false })).payload).toMatchObject({ options_reusable: false, options: [{ label: 'A' }, { label: 'B' }] })
  })

  it('completion: max_words or a word bank (never both), optional template; answers are alternatives', () => {
    let d = changeType(emptyGroup('READING'), 'SHORT_ANSWER')
    d = fill(d, { maxWords: '2', template: 'The [[1]] ran' })
    d.questions[0] = { ...d.questions[0], answers: [newAnswer('fox', true), newAnswer('the fox')] }
    const body = toGroupBody(d)
    expect(body.payload).toEqual({ max_words: 2, template: 'The [[1]] ran' })
    expect(body.questions[0].answers).toEqual([{ value: 'fox', is_primary: true }, { value: 'the fox' }])
    const bank = fill(d, { wordBank: [{ uid: 'a', label: 'A', text: 'x' }, { uid: 'b', label: 'B', text: 'y' }] })
    expect(toGroupBody(bank).payload).not.toHaveProperty('max_words')
    expect(toGroupBody(bank).payload).toHaveProperty('word_bank')
  })

  it('diagram: image id required in the payload, prompt and marker optional per question', () => {
    let d = changeType(emptyGroup('READING'), 'DIAGRAM_LABEL_COMPLETION')
    d = fill(d, { imageAssetId: 'IMG', maxWords: '1' })
    d.questions[0] = { ...d.questions[0], marker: '7', answers: [newAnswer('valve')] }
    expect(toGroupBody(d)).toMatchObject({ payload: { image_asset_id: 'IMG', max_words: 1 }, questions: [{ payload: { marker: '7' }, answers: [{ value: 'valve' }] }] })
  })

  it('writing and speaking carry no keys; Task 2 never sends an image; Part 2 sends cue-card fields', () => {
    const w = changeType(emptyGroup('WRITING'), 'WRITING_TASK_2')
    w.questions[0] = { ...w.questions[0], prompt: 'Essay' }
    const wb = toGroupBody(fill(w, { imageAssetId: 'IMG' }))
    expect(wb.payload).toEqual({ min_words: 250 })
    expect(wb.questions).toHaveLength(1)
    expect(wb.questions[0].answers).toEqual([])

    const s = changeType(emptyGroup('SPEAKING'), 'SPEAKING_PART_2')
    s.questions[0] = { ...s.questions[0], prompt: 'Describe', bullets: ['who', ' ', 'where'], prepSeconds: '60', responseSeconds: '120' }
    expect(toGroupBody(fill(s, { topic: 'Places' })).questions[0].payload).toEqual({ prompt: 'Describe', response_seconds: 120, bullets: ['who', 'where'], prep_seconds: 60 })
    expect(toGroupBody(fill(s, { topic: 'Places' })).payload).toEqual({ topic: 'Places' })
  })

  it('changing the skill resets the type and drops the passage of Writing and Speaking', () => {
    const d = changeSkill({ ...emptyGroup('READING'), passage: { id: 'P', title: 'p', revision: 1 } }, 'WRITING')
    expect(d.questionType).toBe('WRITING_TASK_1_ACADEMIC')
    expect(d.passage).toBeNull()
    expect(toGroupBody(d).passage_id).toBeNull()
  })
})

describe('group validation (what the API validates, client side)', () => {
  const ok = (d: GroupDraft) => validateGroup(fill(d, {}), enT)

  it('rejects invalid option counts, labels and answers', () => {
    const d = emptyGroup('READING')
    d.questions[0] = {
      ...d.questions[0],
      options: [{ uid: 'a', label: 'A', text: '' }, { uid: 'b', label: 'a', text: '' }, { uid: 'c', label: 'TOOLONG', text: '' }],
      answers: [newAnswer('Z')],
    }
    const errors = ok(d)
    expect(errors['questions.0.payload.options.1.label']).toBe('Each label can be used once.')
    expect(errors['questions.0.payload.options.2.label']).toBe('Use 1 to 4 letters or digits.')
    expect(errors['questions.0.answers']).toBe('The answer must be one of the options.')
    d.questions[0] = { ...d.questions[0], options: [{ uid: 'a', label: 'A', text: '' }] }
    expect(ok(d)['questions.0.payload.options']).toBe('Use 2 to 8 options.')
  })

  it('enforces the word limit and template placeholders for completion', () => {
    let d = changeType(emptyGroup('READING'), 'SENTENCE_COMPLETION')
    d = fill(d, { maxWords: '2', template: 'a [[1]] b [[1]]' })
    d.questions[0] = { ...d.questions[0], answers: [newAnswer('three whole words')] }
    const errors = ok(d)
    expect(errors['questions.0.answers']).toBe('Answers can have at most 2 word(s).')
    expect(errors['payload.template']).toBe('Gap [[1]] is used more than once.')
    expect(ok({ ...d, template: 'a [[5]]' })['payload.template']).toBe('Gap [[5]] does not match a question in this group.')
    expect(ok({ ...d, maxWords: '11' })['payload.max_words']).toBe('Enter a whole number from 1 to 10.')
  })

  it('multi choice needs select_count answers and distinct options', () => {
    let d = changeType(emptyGroup('READING'), 'MULTIPLE_CHOICE_MULTI')
    d = fill(d, { selectCount: '2' })
    d.questions = d.questions.map((q) => ({ ...q, answers: [newAnswer('A')] }))
    expect(ok(d)['questions.1.answers']).toBe('Each answer must use a different option.')
    const four = [...d.options, { uid: 'd', label: 'D', text: '' }]
    expect(ok({ ...d, options: four, selectCount: '3' }).questions).toBe('This type needs exactly 3 answers.')
    expect(ok({ ...d, selectCount: '9' })['payload.select_count']).toBe('Choose a number from 2 to 2.')
  })

  it('requires complete keys only for READY groups, and exactly one writing question', () => {
    const d = fill(emptyGroup('READING'), {})
    expect(ok(d)['questions.0.answers']).toBeUndefined()
    expect(ok({ ...d, status: 'READY' })['questions.0.answers']).toBe('Choose the correct answer.')
    const w = changeType(emptyGroup('WRITING'), 'WRITING_TASK_1_GENERAL')
    expect(ok({ ...w, questions: [...w.questions, ...w.questions] }).questions).toBe('This type has exactly one question.')
    expect(ok({ ...w, minWords: '0' })['payload.min_words']).toBe('Enter a whole number from 1 to 2000.')
  })

  it('looks errors up by exact or nested path (server errors use nested paths)', () => {
    expect(errorAt({ 'questions.1.answers.0.value': 'bad' }, 'questions.1.answers')).toBe('bad')
    expect(errorAt({ 'questions.10.answers': 'bad' }, 'questions.1.answers')).toBeUndefined()
  })
})

describe('configuration keys', () => {
  it('only sends overridden keys and validates numeric ranges', () => {
    expect(draftToConfig({})).toBeUndefined()
    expect(draftToConfig({ 'timer.scope': 'section', 'timer.seconds': '1800', 'audio.replay': 'false', 'review.notes': '' })).toEqual({
      timer: { scope: 'section', seconds: 1800 },
      audio: { replay: false },
    })
    expect(configToDraft({ timer: { scope: 'part' }, retry: { allowed: true } })).toEqual({ 'timer.scope': 'part', 'retry.allowed': 'true' })
    expect(validateConfig({ 'timer.seconds': '99999', 'entitlement.cost': '101' }, enT)).toEqual({
      'timer.seconds': 'Enter a whole number from 1 to 21600.',
      'entitlement.cost': 'Enter a whole number from 0 to 100.',
    })
  })
})

const ref = (id: string, skill: VersionGroupRef['skill'], questions: number): VersionGroupRef => ({
  id,
  title: id,
  skill,
  question_type: 'SHORT_ANSWER',
  revision: 1,
  status: 'READY',
  is_frozen: false,
  questions_count: questions,
})

const draftOf = (over: Partial<VersionDraft> = {}): VersionDraft => ({
  allowedModes: ['SKILL_TEST'],
  modeConfig: {},
  notes: '',
  sections: [
    {
      uid: 's',
      skill: 'READING',
      title: 'Reading',
      config: {},
      parts: [
        {
          uid: 'p1',
          label: 'Part 1',
          instruction: '',
          passage: null,
          items: [{ uid: 'i1', group: ref('G1', 'READING', 3) }, { uid: 'i2', group: ref('G2', 'READING', 2) }],
        },
        { uid: 'p2', label: 'Part 2', instruction: '', passage: null, items: [{ uid: 'i3', group: ref('G3', 'READING', 4) }] },
      ],
    },
  ],
  ...over,
})

describe('composer draft', () => {
  it('numbers questions consecutively per section and skips Writing/Speaking', () => {
    const d = draftOf()
    const n = numberItems(d.sections[0])
    expect([n.get('i1'), n.get('i2'), n.get('i3')]).toEqual([{ start: 1, end: 3 }, { start: 4, end: 5 }, { start: 6, end: 9 }])
    expect(numberItems({ ...d.sections[0], skill: 'WRITING' }).get('i1')).toBeNull()
  })

  it('builds the PATCH body from references only (ids, no copies) and only for allowed modes', () => {
    const d = draftOf({ allowedModes: ['SKILL_TEST'], modeConfig: { SKILL_TEST: { 'timer.scope': 'none' }, FULL_MOCK: { 'timer.scope': 'attempt' } } })
    const body = toVersionBody(d)
    expect(body.config).toEqual({ SKILL_TEST: { timer: { scope: 'none' } } })
    expect(body.sections?.[0].parts[0].items).toEqual([{ question_group_id: 'G1' }, { question_group_id: 'G2' }])
    expect(body.sections?.[0].parts[0].passage_id).toBeNull()
  })

  it('validates skill mismatch, duplicates and labels with API-style paths', () => {
    const d = draftOf()
    d.sections[0].parts[0].items[1] = { uid: 'i2', group: ref('G1', 'READING', 2) }
    d.sections[0].parts[1].items[0] = { uid: 'i3', group: ref('G9', 'LISTENING', 4) }
    d.sections[0].parts[1].label = ' '
    d.sections[0].title = ''
    const errors = validateVersion(d, enT)
    expect(errors['sections.0.parts.0.items.1.question_group_id']).toBe('A question group can be used once per section.')
    expect(errors['sections.0.parts.1.items.0.question_group_id']).toBe('This question group belongs to a different skill than the section.')
    expect(errors['sections.0.parts.1.label']).toBeTruthy()
    expect(errors['sections.0.title']).toBe('Enter a section title.')
    expect(validateVersion(draftOf({ allowedModes: [] }), enT).allowed_modes).toBe('Choose at least one mode.')
  })

  it('maps API paths to element ids and breadcrumbs for the "go to" links', () => {
    expect(elementIdForPath('sections.1.parts.0.items.2')).toBe('ex-item-1-0-2')
    expect(elementIdForPath('sections.1.parts.0.items.2.question_group_id')).toBe('ex-item-1-0-2')
    expect(elementIdForPath('sections.0.parts.3')).toBe('ex-part-0-3')
    expect(elementIdForPath('sections.2.title')).toBe('ex-section-2')
    expect(elementIdForPath('allowed_modes')).toBe('ex-modes')
    expect(elementIdForPath('version')).toBe('ex-version-top')
    expect(pathCrumbs('sections.1.parts.0.items.2')).toEqual({ section: 2, part: 1, item: 3 })
    expect(pathCrumbs('config.SKILL_TEST')).toEqual({})
  })

  it('loads a server version (PHP may send empty config as an array)', () => {
    const v: AdminExamVersion = {
      version: 1,
      status: 'DRAFT',
      immutable: false,
      allowed_modes: ['SKILL_TEST'],
      config: [],
      notes: null,
      published_at: null,
      content_hash: null,
      sections: [],
      created_at: '',
      updated_at: '',
    }
    expect(fromVersion(v)).toMatchObject({ allowedModes: ['SKILL_TEST'], notes: '', sections: [] })
  })
})

describe('translations', () => {
  const keys = (o: unknown, prefix = ''): string[] =>
    typeof o === 'object' && o !== null
      ? Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`)))
      : []

  it.each(['bank', 'exams'] as const)('Vietnamese has every English key of "%s" (and no extras)', (ns) => {
    const english = keys(en[ns]).sort()
    const vietnamese = keys(vi[ns]).sort()
    expect(vietnamese).toEqual(english)
  })

  it('keeps the {placeholders} of every English string in the Vietnamese string', () => {
    const flat = (o: unknown, prefix = ''): [string, string][] =>
      typeof o === 'object' && o !== null
        ? Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[`${prefix}${k}`, v] as [string, string]] : flat(v, `${prefix}${k}.`)))
        : []
    const viMap = new Map([...flat(vi.bank, 'bank.'), ...flat(vi.exams, 'exams.')])
    const names = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort()
    for (const [key, text] of [...flat(en.bank, 'bank.'), ...flat(en.exams, 'exams.')]) {
      expect(names(viMap.get(key) ?? ''), key).toEqual(names(text))
    }
  })
})
