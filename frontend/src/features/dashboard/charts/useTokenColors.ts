import { useContext } from 'react'
import { ThemeContext } from '../../../theme/themeContext'

/**
 * Resolves design tokens ("primary" -> the value of --primary) for Recharts, whose SVG attributes do
 * not reliably accept var(). Reading the theme context re-renders on a theme change; ThemeProvider
 * updates <html data-theme> before that state change, so the values read here are current.
 * Falls back to var(--name) where no value can be read (tests).
 */
export function useTokenColors<T extends string>(names: readonly T[]): Record<T, string> {
  useContext(ThemeContext)
  const style = getComputedStyle(document.documentElement)
  const out = {} as Record<T, string>
  for (const name of names) out[name] = style.getPropertyValue(`--${name}`).trim() || `var(--${name})`
  return out
}
