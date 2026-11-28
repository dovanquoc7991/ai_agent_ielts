import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ThemeContext, type ResolvedTheme, type ThemeMode } from './themeContext'

const STORAGE_KEY = 'theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'
const REDUCED_QUERY = '(prefers-reduced-motion: reduce)'
const TRANSITION_MS = 250
const MODES: ThemeMode[] = ['light', 'dark', 'system']

const isMode = (v: unknown): v is ThemeMode => v === 'light' || v === 'dark' || v === 'system'

function systemPrefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches
}

function resolveMode(mode: ThemeMode): ResolvedTheme {
  if (mode === 'system') return systemPrefersDark() ? 'dark' : 'light'
  return mode
}

function readInitialMode(): ThemeMode {
  const attr = document.documentElement.dataset.themeMode
  if (isMode(attr)) return attr
  try {
    const s = localStorage.getItem(STORAGE_KEY)
    if (isMode(s)) return s
  } catch {
    /* storage unavailable */
  }
  return 'system'
}

function applyToDocument(mode: ThemeMode, resolved: ResolvedTheme) {
  const root = document.documentElement
  root.setAttribute('data-theme', resolved)
  root.setAttribute('data-theme-mode', mode)
  root.style.colorScheme = resolved
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', resolved === 'dark' ? '#0A0E24' : '#FFFFFF')
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readInitialMode)
  const [resolved, setResolved] = useState<ResolvedTheme>(() => {
    const attr = document.documentElement.dataset.theme
    return attr === 'dark' || attr === 'light' ? attr : resolveMode(readInitialMode())
  })
  const timer = useRef<number | undefined>(undefined)
  const memory = useRef<ThemeMode | null>(null)

  const setMode = useCallback((next: ThemeMode) => {
    const reduced =
      typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_QUERY).matches
    const root = document.documentElement
    const nextResolved = resolveMode(next)
    if (!reduced) {
      root.classList.add('theme-transition')
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(
        () => root.classList.remove('theme-transition'),
        TRANSITION_MS,
      )
    }
    applyToDocument(next, nextResolved)
    memory.current = next
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* in-memory fallback only */
    }
    setModeState(next)
    setResolved(nextResolved)
  }, [])

  const cycle = useCallback(() => {
    setMode(MODES[(MODES.indexOf(mode) + 1) % MODES.length])
  }, [mode, setMode])

  // Follow the OS while in system mode.
  useEffect(() => {
    if (mode !== 'system' || typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(DARK_QUERY)
    const onChange = () => {
      const r = resolveMode('system')
      applyToDocument('system', r)
      setResolved(r)
    }
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [mode])

  // Sync other tabs.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !isMode(e.newValue)) return
      const r = resolveMode(e.newValue)
      applyToDocument(e.newValue, r)
      setModeState(e.newValue)
      setResolved(r)
    }
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.clearTimeout(timer.current)
    }
  }, [])

  const value = useMemo(
    () => ({ mode, resolved, setMode, cycle }),
    [mode, resolved, setMode, cycle],
  )
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
