import { useEffect, useState } from 'react'
import { useAuth } from '../auth/authContext'
import { DESKTOP_PREF_PREFIX, desktopPermission, readDesktopPref, writeDesktopPref } from './desktop'

/** Every mounted switch (bell panel, Settings page): one changing the preference tells the others (and itself). */
const listeners = new Set<(userId: number, on: boolean) => void>()

/**
 * The desktop-notifications switch shared by the bell panel and the Settings page. Off before permission (turning on
 * asks the browser), the user's own switch once granted (the page cannot revoke the browser permission), unusable while
 * the browser blocks it. Permission can change in the browser's settings: it is read again whenever `active` turns true
 * and on window focus. The preference follows the other switches in this tab and changes made in other tabs.
 */
export function useDesktopToggle(active = true) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [permission, setPermission] = useState(desktopPermission)
  const [pref, setPref] = useState(() => (userId !== null ? readDesktopPref(userId) : true))

  useEffect(() => {
    if (userId === null) return
    // The value is passed on, not read back: it still applies (until reload) where storage is unavailable.
    const onChange = (id: number, value: boolean) => {
      if (id === userId) setPref(value)
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === `${DESKTOP_PREF_PREFIX}${userId}`) setPref(readDesktopPref(userId))
    }
    listeners.add(onChange)
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(onChange)
      window.removeEventListener('storage', onStorage)
    }
  }, [userId])

  useEffect(() => {
    if (!active) return
    const refresh = () => setPermission(desktopPermission())
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [active])

  const on = permission === 'granted' && pref
  const save = (id: number, value: boolean) => {
    writeDesktopPref(id, value)
    listeners.forEach((notify) => notify(id, value))
  }
  const toggle = async () => {
    if (!user) return
    if (permission === 'granted') {
      save(user.id, !on)
      return
    }
    const result = await Notification.requestPermission()
    setPermission(result)
    if (result === 'granted') save(user.id, true)
  }

  return { permission, on, blocked: permission === 'denied', available: permission !== 'unsupported' && user !== null, toggle }
}
