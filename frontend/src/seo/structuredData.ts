import type { ApiPackage, ApiPackageDetail, PublicSettings } from '../api'
import { settingString, settingUrl } from '../api'
import { typeLabel } from '../components/ui/packageFormat'
import { absoluteUrl, minorToDecimal } from './utils'

export type JsonLdObject = Record<string, unknown>

export function organizationLd(siteName: string, settings: PublicSettings | undefined): JsonLdObject {
  const logo = settingUrl(settings, 'logo_path')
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

export function itemListLd(items: ApiPackage[]): JsonLdObject | null {
  if (items.length === 0) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: items.slice(0, 12).map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: absoluteUrl(`/packages/${p.slug}`),
      name: p.name,
    })),
  }
}

/** Package detail responses only contain ACTIVE packages, so a loaded package is InStock. */
export function productLd(pkg: ApiPackageDetail, siteName: string | undefined): JsonLdObject {
  const url = absoluteUrl(`/packages/${pkg.slug}`)
  const price = minorToDecimal(pkg.price.amount, pkg.price.currency)
  const description = pkg.short_description?.trim() || pkg.description?.trim()
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: pkg.name,
    ...(description ? { description } : {}),
    sku: pkg.slug,
    url,
    category: typeLabel(pkg.type),
    ...(siteName ? { brand: { '@type': 'Organization', name: siteName } } : {}),
    ...(price
      ? {
          offers: {
            '@type': 'Offer',
            price,
            priceCurrency: pkg.price.currency,
            availability: 'https://schema.org/InStock',
            url,
          },
        }
      : {}),
  }
}

export function webPageLd(type: 'WebPage' | 'AboutPage' | 'ContactPage', name: string, path: string): JsonLdObject {
  return { '@context': 'https://schema.org', '@type': type, name, url: absoluteUrl(path) }
}
