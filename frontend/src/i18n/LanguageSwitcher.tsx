import { ChevronDown } from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Menu, MenuItem } from '../components/ui/Menu'
import { cx } from '../components/ui/cx'
import { Flag } from './Flag'
import { useT } from './i18nContext'
import { LOCALES } from './types'
import './language-switcher.css'

/** Current language flag + "EN"/"VI" + a chevron (flips while open) opening a menu of languages, each named in its own language. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, setLocale, t } = useT()
  return (
    <Menu
      placement="bottom-end"
      trigger={
        <Button
          variant="ghost"
          size="sm"
          className={cx('langsw', className)}
          aria-label={t('language.switcherLabel', {
            code: t(`language.code.${locale}`),
            language: t(`language.endonym.${locale}`),
          })}
          leftIcon={<Flag locale={locale} />}
          rightIcon={<ChevronDown size={14} className="langsw__chevron" aria-hidden="true" />}
        >
          <span className="langsw__code">{t(`language.code.${locale}`)}</span>
        </Button>
      }
    >
      {LOCALES.map((l) => (
        <MenuItem key={l} checked={locale === l} icon={<Flag locale={l} />} onSelect={() => setLocale(l)}>
          <span lang={l}>{t(`language.endonym.${l}`)}</span>
        </MenuItem>
      ))}
    </Menu>
  )
}
