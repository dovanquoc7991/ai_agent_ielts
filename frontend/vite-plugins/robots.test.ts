import { describe, expect, it } from 'vitest'
import { buildRobotsTxt } from './robots.ts'

describe('buildRobotsTxt', () => {
  it('disallows private routes and points to the backend sitemap', () => {
    const txt = buildRobotsTxt({ apiUrl: 'https://api.example.com/', siteUrl: 'https://example.com' })
    for (const p of ['/dashboard', '/dev', '/login', '/register', '/status']) {
      expect(txt).toContain(`Disallow: ${p}\n`)
    }
    expect(txt).toContain('Allow: /')
    expect(txt).toContain('Sitemap: https://api.example.com/sitemap.xml')
  })
  it('falls back to the site origin (proxy mode) then to the dev default', () => {
    expect(buildRobotsTxt({ apiUrl: '', siteUrl: 'https://example.com' })).toContain(
      'Sitemap: https://example.com/sitemap.xml',
    )
    expect(buildRobotsTxt({})).toContain('Sitemap: http://localhost:8000/sitemap.xml')
  })
})
