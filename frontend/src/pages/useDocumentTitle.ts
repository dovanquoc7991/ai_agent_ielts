import { useEffect } from 'react'
import { useSiteInfo } from '../layouts/siteInfo'

/** Sets `document.title` to "{title} | {site name}" (or just the site name). */
export function useDocumentTitle(title?: string) {
  const { siteName } = useSiteInfo()
  useEffect(() => {
    document.title = title ? `${title} | ${siteName}` : siteName
  }, [title, siteName])
}
