import { describe, expect, it } from 'vitest'
import { ApiError } from '../../api'
import { customWordBody, ipaText, meaningLines, saveFailure, validateCustomWord, wordBankParams } from './vocabLogic'

describe('meaningLines', () => {
  const word = { definition_en: 'to give up', meaning_vi: 'từ bỏ' }
  it('puts the line in the UI language first and follows show_vi', () => {
    expect(meaningLines(word, { showVi: true, locale: 'en' }).map((l) => l.lang)).toEqual(['en', 'vi'])
    expect(meaningLines(word, { showVi: true, locale: 'vi' }).map((l) => l.lang)).toEqual(['vi', 'en'])
    expect(meaningLines(word, { showVi: false, locale: 'vi' }).map((l) => l.lang)).toEqual(['en'])
  })
  it('skips missing text', () => {
    expect(meaningLines({ definition_en: null, meaning_vi: 'từ bỏ' }, { showVi: true, locale: 'en' })).toEqual([{ lang: 'vi', text: 'từ bỏ' }])
  })
})

describe('ipaText', () => {
  it('prefers the accent and falls back to the other one', () => {
    expect(ipaText({ ipa_uk: '/uk/', ipa_us: '/us/' }, 'en-US')).toBe('/us/')
    expect(ipaText({ ipa_uk: '/uk/', ipa_us: '/us/' }, 'en-AU')).toBe('/uk/')
    expect(ipaText({ ipa_uk: null, ipa_us: '/us/' }, 'en-GB')).toBe('/us/')
    expect(ipaText({ ipa_uk: null, ipa_us: null }, 'en-GB')).toBeNull()
  })
})

describe('wordBankParams', () => {
  it('drops empty filters and trims the search', () => {
    const values: Record<string, string> = { q: '  abate ', topic: '', cefr: 'B2' }
    expect(wordBankParams((k) => values[k] ?? '', 2)).toEqual({ q: 'abate', topic: undefined, cefr: 'B2', pos: undefined, page: 2, per_page: 20 })
  })
})

describe('saveFailure', () => {
  it('reads the existing id of an already_saved conflict', () => {
    const error = new ApiError({ message: 'dup', code: 'conflict', status: 409, reason: 'already_saved', data: { id: 'U1' } })
    expect(saveFailure(error)).toEqual({ kind: 'already_saved', id: 'U1' })
  })
  it('maps 422 to the first message per field and anything else to other', () => {
    const error = new ApiError({ message: 'bad', code: 'validation_failed', status: 422, errors: { term: ['Too long', 'x'] } })
    expect(saveFailure(error)).toEqual({ kind: 'fields', errors: { term: 'Too long' } })
    expect(saveFailure(new Error('boom'))).toEqual({ kind: 'other' })
  })
})

describe('custom word form', () => {
  it('validates the required fields and the server limits', () => {
    expect(validateCustomWord({ term: '', pos: '', meaning: '', example: '', note: '' })).toMatchObject({
      term: { key: 'vocabulary.myWords.form.termRequired' },
      meaning: { key: 'vocabulary.myWords.form.meaningRequired' },
    })
    expect(validateCustomWord({ term: 'a', pos: 'noun2', meaning: 'm', example: '', note: '' }).pos).toBeDefined()
    expect(validateCustomWord({ term: 'a', pos: 'phrasal verb', meaning: 'm', example: '', note: '' })).toEqual({})
  })
  it('leaves empty optional fields out of the body', () => {
    expect(customWordBody({ term: ' break even ', pos: '', meaning: ' m ', example: '', note: 'n' })).toEqual({ term: 'break even', meaning: 'm', note: 'n' })
  })
})
