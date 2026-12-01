import { settingString, settingUrl, usePublicSettings } from '../api'

/** Neutral working name used only until Admin sets `site_name` (docs/DECISIONS.md #1). */
export const DEFAULT_SITE_NAME = 'IELTS Practice'

/**
 * The site logo shown by every layout (public header, dashboard, auth). Replace the file at
 * `public/brand/logo.svg` to change it; an admin-uploaded logo (`logo_url`) takes precedence.
 */
export const DEFAULT_LOGO_SRC = `${import.meta.env.BASE_URL}brand/logo.svg`

/** Brand info derived from public settings, with safe fallbacks. */
export function useSiteInfo() {
  const query = usePublicSettings()
  const settings = query.data
  return {
    settings,
    siteName: settingString(settings, 'site_name') ?? DEFAULT_SITE_NAME,
    tagline: settingString(settings, 'site_tagline'),
    // `logo_path` is a relative storage path; the API adds the absolute `logo_url`.
    // Only an absolute http(s) URL is rendered as an image.
    // The uploaded logo when set, else the bundled default.
    logoSrc: settingUrl(settings, 'logo_url') ?? DEFAULT_LOGO_SRC,
  }
}
