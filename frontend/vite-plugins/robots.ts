import type { Plugin } from 'vite'

export interface RobotsOptions {
  /** Public origin of the site (VITE_SITE_URL). */
  siteUrl?: string
  /** Backend origin (VITE_API_URL); the backend serves GET /sitemap.xml. */
  apiUrl?: string
}

const DISALLOWED = ['/dashboard', '/dev', '/login', '/register', '/status']
const DEV_DEFAULT_API = 'http://localhost:8000'

const trim = (v?: string) => (v ?? '').trim().replace(/\/+$/, '')

/** Builds robots.txt. The sitemap lives on the backend origin, or on the site origin in proxy mode. */
export function buildRobotsTxt({ siteUrl, apiUrl }: RobotsOptions): string {
  const origin = trim(apiUrl) || trim(siteUrl) || DEV_DEFAULT_API
  return [
    'User-agent: *',
    'Allow: /',
    ...DISALLOWED.map((p) => `Disallow: ${p}`),
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n')
}

/** Serves robots.txt in dev and emits it into dist/ at build time from VITE_SITE_URL / VITE_API_URL. */
export function robotsPlugin(options: RobotsOptions): Plugin {
  const body = buildRobotsTxt(options)
  return {
    name: 'seo-robots-txt',
    configureServer(server) {
      server.middlewares.use('/robots.txt', (_req, res) => {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.end(body)
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: body })
    },
  }
}
