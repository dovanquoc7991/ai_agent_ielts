import { useContext, useEffect, useRef } from 'react'
import { updateMe, type User } from '../api'
import { AuthContext } from '../features/auth/authContext'
import { useLocaleSync } from './i18nContext'
import { normalizeLocale } from './translate'
import type { Locale } from './types'

/**
 * Connects the UI language to the signed-in account: applies users.locale when the visitor has
 * no explicit choice on this device, and saves explicit choices with PATCH /api/v1/me (including,
 * once per sign-in, a choice made before signing in that differs from the account). Renders
 * nothing; mount it inside AuthProvider.
 */
export function LocaleSync() {
  const auth = useContext(AuthContext)
  const sync = useLocaleSync()
  const user = auth?.status === 'authenticated' ? auth.user : null
  const userId = user?.id ?? null
  const accountLocale = user?.locale ?? null
  const setUser = auth?.setUser
  const currentId = useRef<number | null>(userId)
  const reconciledFor = useRef<number | null>(null)

  useEffect(() => {
    currentId.current = userId
    if (userId === null) reconciledFor.current = null
  }, [userId])

  useEffect(() => {
    sync?.applyAccountLocale(accountLocale)
  }, [sync, accountLocale])

  useEffect(() => {
    if (!sync || userId === null || !setUser) return
    const save = (locale: Locale) => saveLocale(locale, userId, currentId, setUser)
    sync.setPersist(save)
    // An explicit choice on this device wins over the account (ADR-010): save it to the account
    // once per sign-in when they differ.
    if (reconciledFor.current !== userId) {
      reconciledFor.current = userId
      const stored = sync.explicitLocale()
      if (stored && stored !== normalizeLocale(accountLocale)) save(stored)
    }
    return () => sync.setPersist(null)
  }, [sync, userId, accountLocale, setUser])

  return null
}

function saveLocale(
  locale: Locale,
  userId: number,
  currentId: { readonly current: number | null },
  setUser: (user: User) => void,
) {
  updateMe({ locale })
    .then((res) => {
      // Ignore a reply that arrives after logout or an account switch.
      if (currentId.current === userId) setUser(res.data)
    })
    // Best effort by design (ADR-010): the local choice already applies, so a failed save
    // must not block the UI or raise a toast.
    .catch(() => {})
}
