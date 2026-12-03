import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronRight, Contrast as ContrastIcon, HelpCircle, Languages, LogOut, Palette, Send, ZoomIn } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { useT } from '../../i18n/i18nContext'
import { LOCALES } from '../../i18n/types'
import { useTheme, type ThemeMode } from '../../theme/themeContext'
import { CONTRASTS, TEXT_SIZES, type Contrast, type DisplaySettings, type TextSize } from './logic/display'

type View = 'root' | 'contrast' | 'textSize' | 'theme' | 'language'

interface Props {
  open: boolean
  onClose: () => void
  display: DisplaySettings
  onDisplay: (patch: Partial<DisplaySettings>) => void
  /** "Go to submission page": opens the review screen. */
  onSubmission: () => void
  onHelp: () => void
  onExit: () => void
}

interface Choice {
  value: string
  label: string
  /** Small swatch (contrast preview). */
  preview?: string
}

const THEMES: ThemeMode[] = ['light', 'dark', 'system']

/**
 * The Options panel behind the header's menu button: the submission shortcut, contrast and text size (this player
 * only, kept on this device), and the site's theme and language, help and exit. A sub-screen is a native radio group
 * (arrow keys move the choice, the checked one is exposed to assistive technology); its back button returns to the list.
 */
export function OptionsDialog({ open, onClose, display, onDisplay, onSubmission, onHelp, onExit }: Props) {
  const { t, locale, setLocale } = useT()
  const { mode, setMode } = useTheme()
  const [view, setView] = useState<View>('root')
  const panel = useRef<HTMLDivElement>(null)
  const groupName = useId()

  // Each screen puts the focus on its first control.
  useEffect(() => {
    if (!open) return
    const first = panel.current?.querySelector<HTMLElement>('input:checked, button')
    first?.focus()
  }, [open, view])

  // Every closing goes back to the list, so the next opening starts there.
  const close = () => {
    setView('root')
    onClose()
  }
  const chosen = (action: () => void) => {
    close()
    action()
  }

  const screens: Record<Exclude<View, 'root'>, { title: string; choices: Choice[]; value: string; pick: (v: string) => void }> = {
    contrast: {
      title: t('exam.options.contrast'),
      choices: CONTRASTS.map((c) => ({ value: c, label: t(`exam.options.contrasts.${c}`), preview: c })),
      value: display.contrast,
      pick: (v) => onDisplay({ contrast: v as Contrast }),
    },
    textSize: {
      title: t('exam.options.textSize'),
      choices: TEXT_SIZES.map((s) => ({ value: s, label: t(`exam.options.textSizes.${s}`) })),
      value: display.textSize,
      pick: (v) => onDisplay({ textSize: v as TextSize }),
    },
    theme: {
      title: t('exam.options.theme'),
      choices: THEMES.map((m) => ({ value: m, label: t(`theme.menu.${m}`) })),
      value: mode,
      pick: (v) => setMode(v as ThemeMode),
    },
    language: {
      title: t('exam.options.language'),
      choices: LOCALES.map((l) => ({ value: l, label: t(`language.endonym.${l}`) })),
      value: locale,
      pick: (v) => setLocale(v as (typeof LOCALES)[number]),
    },
  }

  const row = (to: Exclude<View, 'root'>, icon: ReactNode) => (
    <li>
      <button type="button" className="xp-opt__row" onClick={() => setView(to)}>
        {icon}
        <span className="xp-opt__label">{screens[to].title}</span>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </li>
  )

  const screen = view === 'root' ? null : screens[view]
  return (
    <Modal open={open} onClose={close} title={screen ? screen.title : t('exam.options.title')} size="md" onBack={screen ? () => setView('root') : undefined}>
      <div ref={panel} className="xp-opt">
        {screen === null ? (
          <>
            <button type="button" className="xp-opt__primary" onClick={() => chosen(onSubmission)}>
              <Send size={20} aria-hidden="true" />
              <span className="xp-opt__label">{t('exam.options.submission')}</span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
            <ul className="xp-opt__list">
              {row('contrast', <ContrastIcon size={20} aria-hidden="true" />)}
              {row('textSize', <ZoomIn size={20} aria-hidden="true" />)}
              {row('theme', <Palette size={20} aria-hidden="true" />)}
              {row('language', <Languages size={20} aria-hidden="true" />)}
            </ul>
            <ul className="xp-opt__list">
              <li>
                <button type="button" className="xp-opt__row" onClick={() => chosen(onHelp)}>
                  <HelpCircle size={20} aria-hidden="true" />
                  <span className="xp-opt__label">{t('exam.header.help')}</span>
                </button>
              </li>
              <li>
                <button type="button" className="xp-opt__row" onClick={() => chosen(onExit)}>
                  <LogOut size={20} aria-hidden="true" />
                  <span className="xp-opt__label">{t('exam.header.exit')}</span>
                </button>
              </li>
            </ul>
          </>
        ) : (
          <>
            <fieldset className="xp-opt__list xp-opt__choices">
              <legend className="visually-hidden">{screen.title}</legend>
              {screen.choices.map((c) => (
                <label key={c.value} className="xp-opt__row xp-opt__choice">
                  <input
                    type="radio"
                    name={groupName}
                    value={c.value}
                    checked={screen.value === c.value}
                    onChange={() => screen.pick(c.value)}
                  />
                  <span className="xp-opt__check" aria-hidden="true">
                    {screen.value === c.value && <Check size={18} />}
                  </span>
                  <span className="xp-opt__label">{c.label}</span>
                  {c.preview && <span className={`xp-opt__swatch xp-opt__swatch--${c.preview}`} aria-hidden="true" />}
                </label>
              ))}
            </fieldset>
          </>
        )}
      </div>
    </Modal>
  )
}
