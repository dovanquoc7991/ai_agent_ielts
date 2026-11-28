import { settingString, settingUrl, usePublicSettings } from '../api'

/** Neutral working name used only until Admin sets `site_name` (docs/DECISIONS.md #1). */
export const DEFAULT_SITE_NAME = 'IELTS Practice'

/** Brand info derived from public settings, with safe fallbacks. */
export function useSiteInfo() {
  const query = usePublicSettings()
  const settings = query.data
  return {
    settings,
    siteName: settingString(settings, 'site_name') ?? DEFAULT_SITE_NAME,
    tagline: settingString(settings, 'site_tagline'),
    // The contract exposes `logo_path`; only an absolute http(s) URL is rendered as an image.
    logoUrl: settingUrl(settings, 'logo_path'),
  }
}
