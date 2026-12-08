import { settingString, settingUrl, usePublicSettings } from '../api'

/** Neutral working name used only until Admin sets `site_name` (docs/DECISIONS.md #1). */
export const DEFAULT_SITE_NAME = 'IELTS Practice'

const BRAND = `${import.meta.env.BASE_URL}brand/`

/**
 * The bundled site logo shown by every layout (public header, dashboard, auth, exam header): the full
 * logo for light and dark themes, and the square mark for the collapsed sidebar. Replace the files in
 * `public/brand/` to change it; an admin-uploaded logo (`logo_url`) takes precedence over all three.
 */
export const DEFAULT_LOGO = {
  light: `${BRAND}ttr-logo-full.png`,
  dark: `${BRAND}ttr-logo-full-dark.png`,
  mark: `${BRAND}ttr-logo-mark.png`,
} as const

/** The light full logo: the default wherever the theme does not apply (exam header). */
export const DEFAULT_LOGO_SRC = DEFAULT_LOGO.light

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
    uploadedLogoSrc: settingUrl(settings, 'logo_url'),
    logoSrc: settingUrl(settings, 'logo_url') ?? DEFAULT_LOGO_SRC,
  }
}
