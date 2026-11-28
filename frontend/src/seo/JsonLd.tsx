import type { JsonLdObject } from './structuredData'
import { serializeJsonLd } from './utils'

/** Renders structured data. The payload is escaped so it can never close the script tag. */
export function JsonLd({ data }: { data: JsonLdObject | null | undefined }) {
  if (!data) return null
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />
}
