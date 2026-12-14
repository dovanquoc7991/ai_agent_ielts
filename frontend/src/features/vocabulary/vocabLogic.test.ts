import { describe, expect, it } from 'vitest'
import { ApiError } from '../../api'
import { ipaText, meaningLines, saveFailure, userWordMeaning } from './vocabLogic'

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

describe('userWordMeaning', () => {
  const bank = { kind: 'bank', meaning: 'giảm nhẹ', word: { definition_en: 'to make less harmful', meaning_vi: 'giảm nhẹ' } } as never
  const custom = { kind: 'custom', meaning: 'my own note', word: null } as never
  it('shows only the English definition in the en UI and the Vietnamese meaning in the vi UI for bank words', () => {
    expect(userWordMeaning(bank, 'en')).toBe('to make less harmful')
    expect(userWordMeaning(bank, 'vi')).toBe('giảm nhẹ')
  })
  it('shows what the learner typed for custom words in both languages', () => {
    expect(userWordMeaning(custom, 'en')).toBe('my own note')
    expect(userWordMeaning(custom, 'vi')).toBe('my own note')
  })
})
