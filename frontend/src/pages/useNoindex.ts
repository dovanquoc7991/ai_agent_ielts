import { useEffect } from 'react'

/**
 * Adds `<meta name="robots" content="noindex,follow">` while `active`. Minimal stand-in for the
 * Seo component (S2-4), which will own all head tags.
 */
export function useNoindex(active: boolean) {
  useEffect(() => {
    if (!active) return
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex,follow'
    meta.dataset.pageRobots = 'true'
    document.head.appendChild(meta)
    return () => {
      meta.remove()
    }
  }, [active])
}
