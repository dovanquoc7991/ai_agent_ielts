import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { I18nContext, LocaleSyncContext, type LocaleSyncValue } from './i18nContext'
import { createFormatters, isLocale, normalizeLocale } from './translate'
import type { Locale } from './types'

const STORAGE_KEY = 'locale'

function readStored(): Locale | null {
  try {
    const s = localStorage.getItem(STORAGE_KEY)
    return isLocale(s) ? s : null
  } catch {
    return null
  }
}

function browserLocale(): Locale {
  const lang = typeof navigator === 'undefined' ? '' : (navigator.language ?? '')
  return lang.toLowerCase().startsWith('vi') ? 'vi' : 'en'
}

/**
 * UI language. Resolution: explicit choice (localStorage) -> account locale (applied by
 * LocaleSync once /me is known) -> browser language starting with "vi" -> English.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => readStored() ?? browserLocale())
  const persist = useRef<((locale: Locale) => void) | null>(null)

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  const setLocale = useCallback((next: Locale) => {
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* storage unavailable: the choice lasts for this page only */
    }
    setLocaleState(next)
    persist.current?.(next)
  }, [])

  // Sync other tabs. Only the tab that made the change saves it to the account.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && isLocale(e.newValue)) setLocaleState(e.newValue)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const sync = useMemo<LocaleSyncValue>(
    () => ({
      applyAccountLocale: (raw) => {
        if (readStored()) return
        const account = normalizeLocale(raw)
        if (account) setLocaleState(account)
      },
      explicitLocale: readStored,
      setPersist: (fn) => {
        persist.current = fn
      },
    }),
    [],
  )

  const value = useMemo(() => ({ locale, setLocale, ...createFormatters(locale) }), [locale, setLocale])
  return (
    <I18nContext.Provider value={value}>
      <LocaleSyncContext.Provider value={sync}>{children}</LocaleSyncContext.Provider>
    </I18nContext.Provider>
  )
}
