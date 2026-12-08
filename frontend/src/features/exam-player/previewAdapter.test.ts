import { describe, expect, it } from 'vitest'
import { buildContent } from './logic/content'
import { makeContent, makePreview } from './examFixtures'
import { previewKeys, toPreviewAttempt } from './previewAdapter'

describe('toPreviewAttempt (admin preview to student attempt shape)', () => {
  const now = new Date('2026-12-03T10:00:00Z')

  it('is an IN_PROGRESS attempt with no answers, no deadline and the resolved mode configuration', () => {
    const attempt = toPreviewAttempt(makePreview(), now)
    expect(attempt).toMatchObject({ status: 'IN_PROGRESS', mode: 'SKILL_TEST', deadline_at: null, answers: [], last_position: null, server_now: now.toISOString() })
    expect(attempt.config.audio).toEqual({ replay: true, pausable: true })
    expect(attempt.exam).toMatchObject({ id: 'S1', title: 'Listening set', version: 1 })
    // PHP sends an empty configuration as [].
    expect(toPreviewAttempt({ ...makePreview(), config: [] }, now).config).toEqual({})
  })

  it('numbers the questions from the item range, like the numbers a student receives', () => {
    const attempt = toPreviewAttempt(makePreview(), now)
    const numbers = attempt.content?.sections.flatMap((s) => s.parts.flatMap((p) => p.items.flatMap((i) => i.group.questions.map((q) => q.number))))
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    // The same content model as the one built from a real attempt: parts, ranges, flat order.
    const real = buildContent(makeContent())
    const model = buildContent(attempt.content ?? { sections: [] })
    expect(model.parts.map((p) => [p.label, p.first, p.last])).toEqual(real.parts.map((p) => [p.label, p.first, p.last]))
    expect(model.questions.map((q) => [q.id, q.number])).toEqual(real.questions.map((q) => [q.id, q.number]))
  })

  it('leaves a group without a range (Writing, Speaking) unnumbered', () => {
    const preview = makePreview()
    preview.sections[0].parts[0].items[0] = { ...preview.sections[0].parts[0].items[0], number_start: null, number_end: null }
    const first = toPreviewAttempt(preview, now).content?.sections[0].parts[0].items[0].group.questions.map((q) => q.number)
    expect(first).toEqual([null, null])
  })

  it('carries the audio reference without the admin file path, and never a key, explanation or transcript', () => {
    const preview = makePreview(true)
    const passage = preview.sections[0].parts[0].passage
    if (passage) passage.transcript = 'SECRET TRANSCRIPT'
    const attempt = toPreviewAttempt(preview, now)
    const json = JSON.stringify(attempt)
    expect(attempt.content?.sections[0].parts[0].passage?.audio).toEqual({ id: 'AUD1', kind: 'AUDIO', mime_type: 'audio/mpeg', duration_ms: 120_000, width: null, height: null, alt_text: null })
    expect(json).not.toMatch(/key-Q|Why Q|SECRET TRANSCRIPT|admin_file_url|"key"|transcript/)
  })
})

describe('previewKeys', () => {
  it('is empty without keys and maps the question id to its accepted answers and explanation with them', () => {
    expect(previewKeys(makePreview()).size).toBe(0)
    const keys = previewKeys(makePreview(true))
    expect(keys.size).toBe(9)
    expect(keys.get('Q3')).toEqual({ answers: ['key-Q3'], explanation: 'Why Q3' })
  })
})
