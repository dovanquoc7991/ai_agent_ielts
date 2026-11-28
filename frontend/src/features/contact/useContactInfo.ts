import { settingString, settingUrl, usePublicSettings } from '../../api'

const SOCIALS = [
  { key: 'social_facebook', label: 'Facebook' },
  { key: 'social_instagram', label: 'Instagram' },
  { key: 'social_youtube', label: 'YouTube' },
  { key: 'social_x', label: 'X' },
  { key: 'social_linkedin', label: 'LinkedIn' },
  { key: 'social_tiktok', label: 'TikTok' },
] as const

/** Configured contact details only; nothing is invented. */
export function useContactInfo() {
  const query = usePublicSettings()
  const s = query.data
  const email = settingString(s, 'contact_email')
  const phone = settingString(s, 'phone')
  const address = settingString(s, 'address')
  const hours = settingString(s, 'support_hours')
  const socials = SOCIALS.map((x) => ({ label: x.label, url: settingUrl(s, x.key) })).filter((x) => Boolean(x.url)) as Array<{ label: string; url: string }>
  const hasAny = Boolean(email || phone || address || hours || socials.length > 0)
  return { pending: query.isPending, email, phone, address, hours, socials, hasAny }
}

export type ContactInfoData = ReturnType<typeof useContactInfo>

