import { describe, expect, it } from 'vitest'
import { defaultLanding, getSafeNext, resolveLanding, withNext } from './redirect'

describe('getSafeNext', () => {
  it('accepts same-origin paths and keeps the query string', () => {
    expect(getSafeNext('/dashboard')).toBe('/dashboard')
    expect(getSafeNext('/dashboard/orders?page=2&status=paid')).toBe('/dashboard/orders?page=2&status=paid')
    expect(getSafeNext('/packages/api-pack')).toBe('/packages/api-pack')
  })

  it.each([
    ['protocol-relative', '//evil.com'],
    ['backslash host', '/\\evil.com'],
    ['encoded backslash', '/%5Cevil.com'],
    ['absolute https', 'https://evil.com'],
    ['absolute with path', 'https://evil.com/dashboard'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['data scheme', 'data:text/html,hi'],
    ['encoded protocol-relative', '%2F%2Fevil.com'],
    ['encoded slashes after slash', '/%2F%2Fevil.com'],
    ['embedded scheme', '/redirect?to=https://evil.com'],
    ['control character', '/dash\nboard'],
    ['whitespace in path', '/dash board'],
    ['tab', '/dash\tboard'],
    ['no leading slash', 'dashboard'],
    ['empty', ''],
    ['relative dots', '../evil'],
  ])('rejects %s', (_label, value) => {
    expect(getSafeNext(value)).toBeNull()
  })

  it('rejects very long values', () => {
    expect(getSafeNext(`/${'a'.repeat(600)}`)).toBeNull()
    expect(getSafeNext(`/${'a'.repeat(511)}`)).not.toBeNull()
  })

  it('rejects null and undefined', () => {
    expect(getSafeNext(null)).toBeNull()
    expect(getSafeNext(undefined)).toBeNull()
  })

  it('rejects auth routes to avoid redirect loops', () => {
    for (const p of ['/login', '/register', '/forgot-password', '/reset-password?token=x', '/verify-email', '/verify-email/confirm', '/login/']) {
      expect(getSafeNext(p)).toBeNull()
    }
  })

  it('accepts /admin only for admins', () => {
    expect(getSafeNext('/admin/users')).toBeNull()
    expect(getSafeNext('/admin/users', { isAdmin: false })).toBeNull()
    expect(getSafeNext('/admin/users', { isAdmin: true })).toBe('/admin/users')
    expect(getSafeNext('/administrator')).toBe('/administrator')
  })
})

describe('landing helpers', () => {
  it('falls back to the role default', () => {
    expect(defaultLanding({ role: 'CUSTOMER' })).toBe('/dashboard')
    // /admin ships in Sprint 5; admins land on /dashboard until then.
    expect(defaultLanding({ role: 'ADMIN' })).toBe('/dashboard')
    expect(resolveLanding('//evil.com', { role: 'CUSTOMER' })).toBe('/dashboard')
    expect(resolveLanding('/dashboard/payments', { role: 'CUSTOMER' })).toBe('/dashboard/payments')
  })

  it('builds next links', () => {
    expect(withNext('/login', '/dashboard/orders?page=2')).toBe('/login?next=%2Fdashboard%2Forders%3Fpage%3D2')
    expect(withNext('/login', null)).toBe('/login')
  })
})
