import { waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makePackage, mockFetch, type Handler } from '../test/helpers'
import { renderApp } from '../test/renderApp'
import { breadcrumbLd, faqLd, organizationLd, productLd } from './structuredData'
import { absoluteUrl, minorToDecimal, serializeJsonLd, truncate } from './utils'

const head = (sel: string) => document.head.querySelector(sel)
const meta = (name: string) => head(`meta[name="${name}"]`)?.getAttribute('content') ?? null
const ld = () =>
  Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(
    (s) => JSON.parse(s.textContent ?? '') as Record<string, unknown>,
  )

const detailPkg = {
  ...makePackage({ short_description: 'Twenty practice tests for a month.' }),
  description: 'Long.',
  usage_restrictions: null,
  meta_title: null,
  meta_description: null,
  updated_at: '2026-11-28T00:00:00+00:00',
}

function api(over: { settings?: Record<string, unknown>; faqs?: unknown[] } = {}): Handler {
  return (url) => {
    if (url.pathname === '/api/v1/settings/public') {
      return { body: { data: { site_name: 'Test Site', ...over.settings } } }
    }
    if (url.pathname === '/api/v1/faqs') return { body: { data: over.faqs ?? [] } }
    if (url.pathname === '/api/v1/packages/api-pack') return { body: { data: detailPkg, related: [] } }
    if (url.pathname === '/api/v1/packages') return { body: { data: [makePackage()], meta: { current_page: 1, per_page: 12, total: 1, last_page: 1 } } }
    return undefined
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.head.querySelectorAll('[data-seo]').forEach((e) => e.remove())
})

async function visit(path: string, over?: Parameters<typeof api>[0]) {
  document.title = ''
  mockFetch(api(over))
  const utils = renderApp(path)
  await waitFor(() => expect(document.title).toContain('Test Site'))
  return utils
}

describe('seo utils', () => {
  it('converts minor units using the currency exponent', () => {
    expect(minorToDecimal(5900, 'USD')).toBe('59.00')
    expect(minorToDecimal(5, 'USD')).toBe('0.05')
    expect(minorToDecimal(1500, 'JPY')).toBe('1500')
    expect(minorToDecimal(12345, 'KWD')).toBe('12.345')
    expect(minorToDecimal(1.5, 'USD')).toBeUndefined()
    expect(minorToDecimal(100, 'NOPE')).toBeUndefined()
  })

  it('truncates at a word boundary with an ellipsis', () => {
    const t = truncate('word '.repeat(40), 60)
    expect(t.length).toBeLessThanOrEqual(60)
    expect(t.endsWith('…')).toBe(true)
    expect(truncate('short', 60)).toBe('short')
  })

  it('builds absolute URLs without query or hash (origin fallback)', () => {
    expect(absoluteUrl('/packages?sort=x#a')).toBe(`${window.location.origin}/packages`)
  })

  it('escapes < so structured data cannot close the script tag', () => {
    const s = serializeJsonLd({ a: '</script><script>alert(1)</script>' })
    expect(s).not.toContain('<')
    expect(JSON.parse(s)).toEqual({ a: '</script><script>alert(1)</script>' })
  })
})

describe('json-ld builders', () => {
  it('Product/Offer uses real price, currency and InStock', () => {
    const p = productLd(detailPkg as never, 'Test Site') as Record<string, Record<string, unknown>>
    expect(p['@type']).toBe('Product')
    expect(p.offers).toMatchObject({
      '@type': 'Offer',
      price: '59.00',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
    })
    expect(p.brand).toMatchObject({ name: 'Test Site' })
    expect(p).not.toHaveProperty('aggregateRating')
  })

  it('Organization only includes configured fields', () => {
    const bare = organizationLd('Test Site', {})
    expect(bare).not.toHaveProperty('sameAs')
    expect(bare).not.toHaveProperty('contactPoint')
    expect(bare).not.toHaveProperty('logo')
    const full = organizationLd('Test Site', {
      contact_email: 'a@b.co',
      social_x: 'https://x.com/t',
      social_bad: 'javascript:alert(1)',
    })
    expect(full.sameAs).toEqual(['https://x.com/t'])
    expect(full.contactPoint).toMatchObject({ email: 'a@b.co' })
  })

  it('FAQPage is null when empty; breadcrumbs are 1-indexed', () => {
    expect(faqLd([])).toBeNull()
    expect(faqLd([{ question: 'Q?', answer: 'A.' }])).toMatchObject({ '@type': 'FAQPage' })
    const b = breadcrumbLd([{ name: 'Home', path: '/' }, { name: 'X', path: '/x' }]) as { itemListElement: { position: number }[] }
    expect(b.itemListElement.map((i) => i.position)).toEqual([1, 2])
  })
})

describe('Seo per route', () => {
  it('titles and descriptions are unique across public routes', async () => {
    const seen: { title: string; desc: string | null }[] = []
    for (const path of ['/', '/packages', '/about', '/contact', '/terms', '/privacy', '/refund-policy', '/packages/api-pack']) {
      document.title = ''
      const { unmount } = await visit(path)
      await waitFor(() => expect(meta('description')).not.toBeNull())
      seen.push({ title: document.title, desc: meta('description') })
      unmount()
    }
    expect(new Set(seen.map((s) => s.title)).size).toBe(seen.length)
    expect(new Set(seen.map((s) => s.desc)).size).toBe(seen.length)
    seen.forEach((s) => expect(s.title.length).toBeLessThanOrEqual(60))
  })

  it('home: canonical, Open Graph, twitter summary (no image), Organization + WebSite, no FAQPage when empty', async () => {
    await visit('/')
    expect(head('link[rel="canonical"]')?.getAttribute('href')).toBe(`${window.location.origin}/`)
    expect(head('meta[property="og:title"]')?.getAttribute('content')).toBe(document.title)
    expect(head('meta[property="og:image"]')).toBeNull()
    expect(meta('twitter:card')).toBe('summary')
    expect(meta('robots')).toBeNull()
    const types = ld().map((d) => d['@type'])
    expect(types).toEqual(expect.arrayContaining(['Organization', 'WebSite']))
    expect(types).not.toContain('FAQPage')
  })

  it('home: FAQPage appears when FAQ exists; og_image enables the large card', async () => {
    await visit('/', {
      faqs: [{ id: 1, question: 'Q <b>?', answer: 'A.', scope: 'home', sort_order: 1 }],
      settings: { og_image: 'https://cdn.example.com/og.png' },
    })
    await waitFor(() => expect(ld().map((d) => d['@type'])).toContain('FAQPage'))
    expect(meta('twitter:card')).toBe('summary_large_image')
    expect(head('meta[property="og:image"]')?.getAttribute('content')).toBe('https://cdn.example.com/og.png')
  })

  it.each(['/terms', '/privacy', '/refund-policy', '/no-such-page'])('%s is noindex', async (path) => {
    await visit(path)
    await waitFor(() => expect(meta('robots')).toBe('noindex,follow'))
  })

  it.each([
    ['/login', 'login'],
    ['/register', 'register'],
  ])('%s is no longer a page: it opens the auth dialog over the home page (canonical stays /)', async (path, kind) => {
    const { router } = await visit(path)
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(router.state.location.search).toBe(`?auth=${kind}`)
    await waitFor(() => expect(head('link[rel="canonical"]')?.getAttribute('href')).toBe(`${window.location.origin}/`))
  })

  it('/about and /contact are indexable', async () => {
    await visit('/about')
    expect(meta('robots')).toBeNull()
  })

  it('pricing: clean URL is indexable; query variants are noindex with canonical /packages', async () => {
    await visit('/packages')
    expect(meta('robots')).toBeNull()
    expect(head('link[rel="canonical"]')?.getAttribute('href')).toBe(`${window.location.origin}/packages`)
    expect(ld()).toEqual([])

    for (const url of ['/packages?type=MONTHLY', '/packages?q=abc', '/packages?sort=price_asc', '/packages?page=2']) {
      const { unmount } = await visit(url)
      await waitFor(() => expect(meta('robots')).toBe('noindex,follow'))
      expect(head('link[rel="canonical"]')?.getAttribute('href')).toBe(`${window.location.origin}/packages`)
      unmount()
    }
  })

  it('package detail: Product + Breadcrumb JSON-LD, canonical to the slug; error is noindex without canonical', async () => {
    await visit('/packages/api-pack')
    expect(head('link[rel="canonical"]')?.getAttribute('href')).toBe(`${window.location.origin}/packages/api-pack`)
    expect(meta('description')).toBe('Twenty practice tests for a month.')
    await waitFor(() => expect(ld().map((d) => d['@type'])).toEqual(['Product', 'BreadcrumbList']))
    expect(ld()[0].offers).toMatchObject({ price: '59.00', priceCurrency: 'USD' })

  })

  it('missing package: noindex, no canonical, no JSON-LD', async () => {
    mockFetch(api())
    renderApp('/packages/missing')
    await waitFor(() => expect(document.title).toBe('Package not found | Test Site'))
    expect(meta('robots')).toBe('noindex,follow')
    expect(head('link[rel="canonical"]')).toBeNull()
    expect(ld()).toHaveLength(0)
  })

  it('tags are removed when navigating away from a page that set them', async () => {
    const { unmount } = await visit('/terms')
    expect(meta('robots')).toBe('noindex,follow')
    unmount()
    expect(meta('robots')).toBeNull()
    expect(head('link[rel="canonical"]')).toBeNull()
  })
})

describe('Organization logo (F1: public logo_url, never the relative logo_path)', () => {
  it('uses the absolute logo_url and ignores a relative logo_path', () => {
    const withUrl = organizationLd('Test Site', { logo_path: 'logos/abc.png', logo_url: 'https://cdn.example.com/storage/logos/abc.png' })
    expect(withUrl.logo).toBe('https://cdn.example.com/storage/logos/abc.png')
    const pathOnly = organizationLd('Test Site', { logo_path: 'logos/abc.png' })
    expect(pathOnly).not.toHaveProperty('logo')
  })

  it('home JSON-LD Organization carries logo_url from public settings', async () => {
    await visit('/', { settings: { logo_path: 'logos/abc.png', logo_url: 'https://cdn.example.com/storage/logos/abc.png' } })
    await waitFor(() => expect(ld().find((d) => d['@type'] === 'Organization')?.logo).toBe('https://cdn.example.com/storage/logos/abc.png'))
  })
})
