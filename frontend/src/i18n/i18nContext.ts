import { createContext, useContext } from 'react'
import { createFormatters, type Formatters } from './translate'
import type { Locale } from './types'

export interface I18nContextValue extends Formatters {
  locale: Locale
  /** An explicit choice: saved locally, synced across tabs and (signed in) to the account. */
  setLocale: (locale: Locale) => void
}

/** Wiring used by LocaleSync to connect the account (see I18nProvider). */
export interface LocaleSyncValue {
  /** Applies the account locale unless the visitor made an explicit choice on this device. */
  applyAccountLocale: (raw: string | null) => void
  /** The explicit choice saved on this device, or null. */
  explicitLocale: () => Locale | null
  /** Registers the callback that saves an explicit choice to the account (null to clear). */
  setPersist: (persist: ((locale: Locale) => void) | null) => void
}

/**
 * Outside a provider (isolated component tests) everything renders in English and the locale
 * cannot change.
 */
export const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  setLocale: () => {},
  ...createFormatters('en'),
})

export const LocaleSyncContext = createContext<LocaleSyncValue | null>(null)

export function useT(): I18nContextValue {
  return useContext(I18nContext)
}

export function useLocaleSync(): LocaleSyncValue | null {
  return useContext(LocaleSyncContext)
}
