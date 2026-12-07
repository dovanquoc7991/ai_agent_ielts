import { describe, expect, it } from 'vitest'
import { safeLink } from './safeLink'

describe('safeLink', () => {
  it('keeps in-app paths', () => {
    expect(safeLink('/dashboard/exams/listening-test-1')).toBe('/dashboard/exams/listening-test-1')
    expect(safeLink('/dashboard/schedule?week=2#x')).toBe('/dashboard/schedule?week=2#x')
  })

  it('drops everything else', () => {
    for (const bad of [null, undefined, '', 'dashboard', '//evil.example', '/\\evil.example', 'https://evil.example', 'javascript:alert(1)', ' /dashboard', '/dash board', '/a\nb']) {
      expect(safeLink(bad)).toBeNull()
    }
  })
})
