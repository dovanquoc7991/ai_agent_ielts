import { describe, expect, it } from 'vitest'
import { activeFilterCount, parseFilters, serializeFilters, toApiParams } from './filters'
import { deriveOptions, patchForTests, testsChoices, validityChoices } from './options'

const parse = (qs: string) => parseFilters(new URLSearchParams(qs))
const canon = (qs: string) => serializeFilters(parse(qs)).toString()

describe('parseFilters / serializeFilters', () => {
  it('omits defaults and keeps a stable param order', () => {
    expect(canon('page=1&sort=display_order')).toBe('')
    expect(canon('sort=price_asc&featured=1&tests_max=9&tests_min=3&unlimited=0&type=MONTHLY&q=abc&page=2')).toBe(
      'q=abc&type=MONTHLY&unlimited=0&tests_min=3&tests_max=9&featured=1&sort=price_asc&page=2',
    )
  })

  it('drops invalid values silently', () => {
    expect(canon('type=nope&sort=cheap&page=0&featured=yes&unlimited=maybe&tests_min=-1&tests_max=abc')).toBe('')
    expect(canon('page=2.5')).toBe('')
    expect(canon('per_page=50&utm=1')).toBe('')
  })

  it('keeps validity only as a valid pair', () => {
    expect(canon('validity_unit=MONTH&validity_value=3')).toBe('validity_unit=MONTH&validity_value=3')
    expect(canon('validity_unit=MONTH')).toBe('')
    expect(canon('validity_value=3')).toBe('')
    expect(canon('validity_unit=WEEK&validity_value=3')).toBe('')
    expect(canon('validity_unit=DAY&validity_value=0')).toBe('')
    expect(canon('validity_unit=DAY&validity_value=70000')).toBe('')
  })

  it('unlimited=1 drops the tests range; swapped range is fixed; q is trimmed and capped', () => {
    expect(canon('unlimited=1&tests_min=3&tests_max=9')).toBe('unlimited=1')
    expect(canon('tests_min=9&tests_max=3')).toBe('tests_min=3&tests_max=9')
    expect(parse('q=%20%20hello%20').q).toBe('hello')
    expect(parse(`q=${'x'.repeat(150)}`).q).toHaveLength(100)
  })

  it('builds API params with a fixed per_page and never sends defaults', () => {
    expect(toApiParams(parse(''))).toEqual({ per_page: 12 })
    expect(toApiParams(parse('type=HYBRID&unlimited=1&featured=1&sort=newest&page=3&q=a'))).toEqual({
      per_page: 12,
      q: 'a',
      type: 'HYBRID',
      unlimited: true,
      featured: true,
      sort: 'newest',
      page: 3,
    })
  })

  it('counts active filter groups (not search or sort)', () => {
    expect(activeFilterCount(parse('q=a&sort=newest'))).toBe(0)
    expect(activeFilterCount(parse('type=MONTHLY&validity_unit=DAY&validity_value=7&tests_min=5&tests_max=5&featured=1'))).toBe(4)
  })
})

describe('derived options', () => {
  const pkgs = [
    { validity: { value: 3, unit: 'MONTH' }, unlimited_tests: false, tests_total: 20 },
    { validity: { value: 1, unit: 'YEAR' }, unlimited_tests: true, tests_total: null },
    { validity: { value: 1, unit: 'MONTH' }, unlimited_tests: false, tests_total: 5 },
    { validity: null, unlimited_tests: false, tests_total: 20 },
  ] as never[]

  it('derives sorted, de-duplicated validity and test options without inventing values', () => {
    const o = deriveOptions(pkgs)
    expect(o.validity.map((v) => v.label)).toEqual(['1 month', '3 months', '1 year'])
    expect(o.tests.map((t) => t.label)).toEqual(['5 tests', '20 tests'])
    expect(o.hasUnlimited).toBe(true)
  })

  it('keeps a URL-selected value that is missing from the derived set', () => {
    const o = deriveOptions(pkgs)
    expect(validityChoices(o, parse('validity_unit=DAY&validity_value=7')).map((c) => c.label)).toContain('7 days')
    expect(testsChoices(o, parse('tests_min=8&tests_max=8')).map((c) => c.label)).toContain('8 tests')
    expect(testsChoices(o, parse('tests_min=2&tests_max=9')).map((c) => c.label)).toContain('2 to 9 tests')
  })

  it('maps the tests control to params', () => {
    const f = parse('')
    expect(patchForTests('unlimited', f)).toMatchObject({ unlimited: true })
    expect(patchForTests('20', f)).toMatchObject({ testsMin: 20, testsMax: 20 })
    expect(patchForTests('', f)).toMatchObject({ unlimited: undefined, testsMin: undefined })
  })
})
