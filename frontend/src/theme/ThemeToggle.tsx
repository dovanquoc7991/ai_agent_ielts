import { Moon, Sun, SunMoon } from 'lucide-react'
import { useT } from '../i18n/i18nContext'
import type { MessageKey } from '../i18n/types'
import { useTheme, type ThemeMode } from './themeContext'
import './theme-toggle.css'

const ICONS: Record<ThemeMode, typeof Sun> = { light: Sun, dark: Moon, system: SunMoon }
/** Each label names the current mode and the next one (ThemeProvider.cycle: Light -> Dark -> Auto -> Light). */
const LABEL_KEYS: Record<ThemeMode, MessageKey> = {
  light: 'theme.cycle.light',
  dark: 'theme.cycle.dark',
  system: 'theme.cycle.system',
}

/**
 * Light / Dark / Auto ("system") theme control: one icon button showing the current mode. Each
 * press moves to the next mode; the accessible name states the current mode and the next one.
 */
export function ThemeToggle() {
  const { mode, cycle } = useTheme()
  const { t } = useT()
  const Icon = ICONS[mode]
  const label = t(LABEL_KEYS[mode])
  return (
    <button type="button" className="theme-btn" aria-label={label} title={label} data-mode={mode} onClick={cycle}>
      {/* Keyed by mode so the new icon remounts and plays the enter transition. */}
      <Icon key={mode} size={18} aria-hidden="true" className="theme-btn__icon" />
    </button>
  )
}
