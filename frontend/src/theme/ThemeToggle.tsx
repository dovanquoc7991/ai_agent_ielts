import { useRef, useState, type KeyboardEvent } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme, type ThemeMode } from './themeContext'
import './theme-toggle.css'

const OPTIONS: Array<{ mode: ThemeMode; label: string; Icon: typeof Sun }> = [
  { mode: 'light', label: 'Light', Icon: Sun },
  { mode: 'dark', label: 'Dark', Icon: Moon },
  { mode: 'system', label: 'System', Icon: Monitor },
]

export interface ThemeToggleProps {
  /** "segmented": radiogroup of three (desktop). "cycle": single button (mobile). */
  variant?: 'segmented' | 'cycle'
}

export function ThemeToggle({ variant = 'segmented' }: ThemeToggleProps) {
  const { mode, setMode, cycle } = useTheme()
  const [announce, setAnnounce] = useState('')
  const refs = useRef<Array<HTMLButtonElement | null>>([])

  const choose = (m: ThemeMode) => {
    setMode(m)
    setAnnounce(`Theme set to ${OPTIONS.find((o) => o.mode === m)?.label.toLowerCase()}`)
  }

  if (variant === 'cycle') {
    const idx = OPTIONS.findIndex((o) => o.mode === mode)
    const current = OPTIONS[idx]
    const next = OPTIONS[(idx + 1) % OPTIONS.length]
    return (
      <>
        <button
          type="button"
          className="theme-cycle"
          aria-label={`Theme: ${current.label}. Switch to ${next.label}.`}
          onClick={() => {
            cycle()
            setAnnounce(`Theme set to ${next.label.toLowerCase()}`)
          }}
        >
          <current.Icon size={20} aria-hidden="true" />
        </button>
        <span className="visually-hidden" role="status" aria-live="polite">
          {announce}
        </span>
      </>
    )
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = OPTIONS.findIndex((o) => o.mode === mode)
    let n = -1
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % OPTIONS.length
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i - 1 + OPTIONS.length) % OPTIONS.length
    if (n < 0) return
    e.preventDefault()
    choose(OPTIONS[n].mode)
    refs.current[n]?.focus()
  }

  return (
    <>
      <div className="theme-seg" role="radiogroup" aria-label="Theme" onKeyDown={onKeyDown}>
        {OPTIONS.map(({ mode: m, label, Icon }, i) => (
          <button
            key={m}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={mode === m}
            aria-label={label}
            tabIndex={mode === m ? 0 : -1}
            className="theme-seg__btn"
            onClick={() => choose(m)}
          >
            <Icon size={18} aria-hidden="true" />
          </button>
        ))}
      </div>
      <span className="visually-hidden" role="status" aria-live="polite">
        {announce}
      </span>
    </>
  )
}
