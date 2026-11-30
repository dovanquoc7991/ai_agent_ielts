import { api } from './client'
import { SOCIAL_PROVIDERS, type SocialProvider } from './auth'
import type { PublicSettings, PublicSettingsResponse } from './types'

export async function getPublicSettings(signal?: AbortSignal): Promise<PublicSettings> {
  const res = await api.get<PublicSettingsResponse>('/api/v1/settings/public', { signal })
  return res.data ?? {}
}

/** Returns a trimmed non-empty string setting, else undefined ("not configured"). */
export function settingString(settings: PublicSettings | undefined, key: string): string | undefined {
  const v = settings?.[key]
  if (typeof v !== 'string') return undefined
  const t = v.trim()
  return t === '' ? undefined : t
}

/** Returns an http(s) URL setting, else undefined. Guards against javascript: URLs. */
export function settingUrl(settings: PublicSettings | undefined, key: string): string | undefined {
  const v = settingString(settings, key)
  if (!v) return undefined
  try {
    const u = new URL(v)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : undefined
  } catch {
    return undefined
  }
}

/** Sign-in providers the server has configured (`social_providers`); unknown values are dropped. */
export function socialProviders(settings: PublicSettings | undefined): SocialProvider[] {
  const v = settings?.social_providers
  if (!Array.isArray(v)) return []
  return SOCIAL_PROVIDERS.filter((p) => v.includes(p))
}
