import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { settingUrl } from '../api'
import { useSiteInfo } from '../layouts/siteInfo'
import { release, setCanonical, setMeta } from './head'
import { JsonLd } from './JsonLd'
import type { JsonLdObject } from './structuredData'
import { MAX_DESCRIPTION, MAX_TITLE, absoluteUrl, truncate } from './utils'

export interface SeoProps {
  /** Page part of the title; becomes "{title} | {site}". */
  title?: string
  /** Complete title (used as is, e.g. seo_title or a package meta_title). Wins over `title`. */
  absoluteTitle?: string
  description?: string
  /** Path for the canonical URL; defaults to the current pathname. `false` emits no canonical. */
  canonicalPath?: string | false
  noindex?: boolean
  ogType?: 'website' | 'article'
  jsonLd?: (JsonLdObject | null | undefined)[]
}

/**
 * Writes title, description, canonical, robots, Open Graph and Twitter tags to <head> and
 * renders JSON-LD. Mount exactly one per route.
 */
export function Seo({
  title,
  absoluteTitle,
  description,
  canonicalPath,
  noindex = false,
  ogType = 'website',
  jsonLd,
}: SeoProps) {
  const { siteName, settings } = useSiteInfo()
  const { pathname } = useLocation()
  const fullTitle = truncate(absoluteTitle ?? (title ? `${title} | ${siteName}` : siteName), MAX_TITLE)
  const desc = description ? truncate(description, MAX_DESCRIPTION) : undefined
  const canonical = canonicalPath === false ? undefined : absoluteUrl(canonicalPath ?? pathname)
  const image = settingUrl(settings, 'og_image')

  useEffect(() => {
    const owner = Symbol('seo')
    document.title = fullTitle
    setMeta('name', 'description', desc, owner)
    setMeta('name', 'robots', noindex ? 'noindex,follow' : undefined, owner)
    setCanonical(canonical, owner)
    setMeta('property', 'og:title', fullTitle, owner)
    setMeta('property', 'og:description', desc, owner)
    setMeta('property', 'og:type', ogType, owner)
    setMeta('property', 'og:url', canonical, owner)
    setMeta('property', 'og:site_name', siteName, owner)
    setMeta('property', 'og:image', image, owner)
    setMeta('name', 'twitter:card', image ? 'summary_large_image' : 'summary', owner)
    setMeta('name', 'twitter:title', fullTitle, owner)
    setMeta('name', 'twitter:description', desc, owner)
    setMeta('name', 'twitter:image', image, owner)
    return () => release(owner)
  }, [fullTitle, desc, canonical, noindex, ogType, siteName, image])

  return (
    <>
      {jsonLd?.map((d, i) => (
        <JsonLd key={i} data={d} />
      ))}
    </>
  )
}
