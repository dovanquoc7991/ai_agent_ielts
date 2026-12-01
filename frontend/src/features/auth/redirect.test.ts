import { describe, expect, it } from 'vitest'
import { defaultLanding, getSafeNext, resolveLanding, withNext } from './redirect'
import { authHref, homeAuthHref, parseAuthKind, withAuthDialogParams, withoutAuthParams } from './authDialogUrl'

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
    expect(defaultLanding({ role: 'ADMIN' })).toBe('/admin')
    expect(resolveLanding('//evil.com', { role: 'CUSTOMER' })).toBe('/dashboard')
    expect(resolveLanding('/dashboard/payments', { role: 'CUSTOMER' })).toBe('/dashboard/payments')
  })

  it('builds next links', () => {
    expect(withNext('/login', '/dashboard/orders?page=2')).toBe('/login?next=%2Fdashboard%2Forders%3Fpage%3D2')
    expect(withNext('/login', null)).toBe('/login')
  })
})

describe('getSafeNext and the auth dialog', () => {
  it.each([
    ['?auth=login', '/?auth=login'],
    ['?auth=register on another page', '/packages?auth=register'],
    ['auth among other params', '/packages?type=MONTHLY&auth=forgot'],
    ['an empty auth value', '/about?auth='],
    ['the old /login page', '/login?next=%2Fdashboard'],
    ['the old /register page', '/register'],
    ['the old /forgot-password page', '/forgot-password'],
  ])('rejects a next that would open the auth dialog again (%s)', (_label, value) => {
    expect(getSafeNext(value)).toBeNull()
    expect(resolveLanding(value, { role: 'CUSTOMER' })).toBe('/dashboard')
  })

  it('keeps an unrelated query parameter that only contains "auth" in its name or value', () => {
    expect(getSafeNext('/packages?author=x')).toBe('/packages?author=x')
    expect(getSafeNext('/packages?q=auth')).toBe('/packages?q=auth')
  })
})

describe('auth dialog URLs', () => {
  const at = (pathname: string, search = '') => ({ pathname, search })

  it('authHref adds ?auth over the current page and keeps its other parameters', () => {
    expect(authHref(at('/about'), 'login')).toBe('/about?auth=login')
    expect(authHref(at('/packages', '?type=MONTHLY'), 'register')).toBe('/packages?type=MONTHLY&auth=register')
  })

  it('authHref sets, keeps or clears next', () => {
    expect(authHref(at('/'), 'login', '/checkout?package=a')).toBe('/?auth=login&next=%2Fcheckout%3Fpackage%3Da')
    // Switching steps keeps the existing next.
    expect(authHref(at('/', '?auth=login&next=%2Fpackages'), 'forgot')).toBe('/?auth=forgot&next=%2Fpackages')
    // An explicit empty next removes it.
    expect(authHref(at('/', '?auth=login&next=%2Fpackages'), 'register', null)).toBe('/?auth=register')
  })

  it('authHref drops a stale social_error and notice when switching steps', () => {
    expect(authHref(at('/', '?auth=login&social_error=failed&notice=required'), 'register')).toBe('/?auth=register')
  })

  it('homeAuthHref targets the home page', () => {
    expect(homeAuthHref('login', '/dashboard')).toBe('/?auth=login&next=%2Fdashboard')
    expect(homeAuthHref('forgot')).toBe('/?auth=forgot')
  })

  it('withoutAuthParams (closing the dialog, or the page as next) removes only the dialog parameters', () => {
    const loc = at('/packages', '?type=MONTHLY&auth=login&next=%2Fx&social_error=failed&notice=required')
    expect(withoutAuthParams(loc)).toBe('/packages?type=MONTHLY')
    expect(withoutAuthParams(at('/about', '?auth=login'))).toBe('/about')
  })

  it('parseAuthKind accepts only login, register and forgot', () => {
    expect(parseAuthKind('login')).toBe('login')
    expect(parseAuthKind('register')).toBe('register')
    expect(parseAuthKind('forgot')).toBe('forgot')
    expect(parseAuthKind('reset')).toBeNull()
    expect(parseAuthKind('')).toBeNull()
    expect(parseAuthKind(null)).toBeNull()
  })

  it('withAuthDialogParams carries the dialog parameters onto a rewritten query', () => {
    const to = withAuthDialogParams(new URLSearchParams('type=YEARLY'), new URLSearchParams('auth=login&next=%2Fx&q=old'))
    expect(to.toString()).toBe('type=YEARLY&auth=login&next=%2Fx')
  })
})
