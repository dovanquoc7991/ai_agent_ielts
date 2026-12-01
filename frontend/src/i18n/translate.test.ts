import { describe, expect, it, vi } from 'vitest'
import { createFormatters, enT, interpolate, isLocale, normalizeLocale, translate } from './translate'

// A deliberately partial Vietnamese dictionary: only nav.home is translated.
vi.mock('./messages/vi', () => ({ default: { nav: { home: 'Trang chủ' } } }))

describe('translate', () => {
  it('uses the locale dictionary when the key exists', () => {
    expect(translate('vi', 'nav.home')).toBe('Trang chủ')
    expect(translate('en', 'nav.home')).toBe('Home')
  })

  it('falls back to English for a key missing in vi', () => {
    expect(translate('vi', 'nav.contact')).toBe('Contact')
    expect(translate('vi', 'validation.emailRequired')).toBe('Enter your email address.')
  })

  it('falls back to English and still interpolates', () => {
    expect(translate('vi', 'language.switcherLabel', { code: 'EN', language: 'English' })).toBe('EN – Language: English')
  })

  it('returns the key itself when no dictionary has it', () => {
    expect(translate('vi', 'nope.missing' as never)).toBe('nope.missing')
  })

  it('enT and createFormatters translate through the same lookup', () => {
    expect(enT('nav.login')).toBe('Sign In')
    expect(createFormatters('vi').t('nav.home')).toBe('Trang chủ')
    expect(createFormatters('vi').t('nav.login')).toBe('Sign In')
  })
})

describe('interpolate', () => {
  it('replaces {var} placeholders, including repeated ones and numbers', () => {
    expect(interpolate('Hi {name}, {name}!', { name: 'Ann' })).toBe('Hi Ann, Ann!')
    expect(interpolate('{count} seconds', { count: 5 })).toBe('5 seconds')
    expect(translate('en', 'footer.copyright', { year: 2026, siteName: 'Test Site' })).toBe(
      '© 2026 Test Site. All rights reserved.',
    )
  })

  it('leaves unknown placeholders and text without vars unchanged', () => {
    expect(interpolate('Hi {name} {other}', { name: 'Ann' })).toBe('Hi Ann {other}')
    expect(interpolate('Hi {name}')).toBe('Hi {name}')
  })

  it('does not resolve inherited object properties as variables', () => {
    expect(interpolate('{toString}', {})).toBe('{toString}')
  })
})

describe('normalizeLocale / isLocale', () => {
  it.each([
    ['en-US', 'en'],
    ['EN-us', 'en'],
    ['VI', 'vi'],
    ['vi-VN', 'vi'],
    ['vi_VN', 'vi'],
    [' vi ', 'vi'],
    ['en', 'en'],
  ])('%j -> %j', (raw, expected) => {
    expect(normalizeLocale(raw)).toBe(expected)
  })

  it.each([['fr'], ['fr-FR'], [''], [null], [undefined], [42]])('unsupported %j -> null', (raw) => {
    expect(normalizeLocale(raw)).toBeNull()
  })

  it('unknown values resolve to English when combined with the default', () => {
    expect(normalizeLocale('de-DE') ?? 'en').toBe('en')
  })

  it('isLocale accepts only the exact supported codes', () => {
    expect(isLocale('en')).toBe(true)
    expect(isLocale('vi')).toBe(true)
    expect(isLocale('VI')).toBe(false)
    expect(isLocale('en-US')).toBe(false)
  })
})
