import type { PublicSettings } from '../api'
import { settingString, settingUrl } from '../api'
import { absoluteUrl } from './utils'

export type JsonLdObject = Record<string, unknown>

export function organizationLd(siteName: string, settings: PublicSettings | undefined): JsonLdObject {
  const logo = settingUrl(settings, 'logo_url')
  const email = settingString(settings, 'contact_email')
  const sameAs = Object.keys(settings ?? {})
    .filter((k) => k.startsWith('social_'))
    .map((k) => settingUrl(settings, k))
    .filter((u): u is string => !!u)
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: siteName,
    url: absoluteUrl('/'),
    ...(logo ? { logo } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    ...(email ? { contactPoint: { '@type': 'ContactPoint', email, contactType: 'customer support' } } : {}),
  }
}

export function websiteLd(siteName: string): JsonLdObject {
  return { '@context': 'https://schema.org', '@type': 'WebSite', name: siteName, url: absoluteUrl('/') }
}

export function faqLd(items: { question: string; answer: string }[]): JsonLdObject | null {
  if (items.length === 0) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((f) => ({
      '@type': 'Question',
      name: f.question.trim(),
      acceptedAnswer: { '@type': 'Answer', text: f.answer.trim() },
    })),
  }
}

export function breadcrumbLd(crumbs: { name: string; path: string }[]): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: absoluteUrl(c.path),
    })),
  }
}

export function webPageLd(type: 'WebPage' | 'AboutPage' | 'ContactPage', name: string, path: string): JsonLdObject {
  return { '@context': 'https://schema.org', '@type': type, name, url: absoluteUrl(path) }
}
