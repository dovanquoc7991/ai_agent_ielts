import { formatMoney as formatMinorUnits } from '../components/ui/money'
import en from './messages/en'
import vi from './messages/vi'
import type { Locale, MessageKey, Translate, TranslateVars } from './types'

/** Platform-independent core: no DOM, storage or React here. */

const DICTIONARIES: Record<Locale, unknown> = { en, vi }

function lookup(dict: unknown, key: string): string | undefined {
  let node: unknown = dict
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined
    node = (node as Record<string, unknown>)[part]
  }
  return typeof node === 'string' ? node : undefined
}

/** Replaces {name} placeholders. Unknown placeholders are left as they are. */
export function interpolate(text: string, vars?: TranslateVars): string {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  )
}

/** Looks the key up in the locale, then in English; the key itself is the last resort. */
export function translate(locale: Locale, key: MessageKey, vars?: TranslateVars): string {
  const text = lookup(DICTIONARIES[locale], key) ?? lookup(en, key) ?? key
  return interpolate(text, vars)
}

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'vi'
}

/** "vi", "vi-VN", "EN-us" -> a supported locale; anything else -> null. */
export function normalizeLocale(raw: unknown): Locale | null {
  if (typeof raw !== 'string') return null
  const lang = raw.trim().toLowerCase().split(/[-_]/)[0]
  return isLocale(lang) ? lang : null
}

/** English translator for code that is not localized yet or runs outside React. */
export const enT: Translate = (key, vars) => translate('en', key, vars)

export interface Formatters {
  t: Translate
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string
  /** Integer minor units (e.g. cents) in the given currency. */
  formatMoney: (minor: number, currency: string) => string
  formatDate: (value: string | number | Date, options?: Intl.DateTimeFormatOptions) => string
}

export function createFormatters(locale: Locale): Formatters {
  return {
    t: (key, vars) => translate(locale, key, vars),
    formatNumber: (value, options) => new Intl.NumberFormat(locale, options).format(value),
    formatMoney: (minor, currency) => formatMinorUnits(minor, currency, locale),
    formatDate: (value, options = { dateStyle: 'medium' }) => {
      const d = value instanceof Date ? value : new Date(value)
      return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat(locale, options).format(d)
    },
  }
}
