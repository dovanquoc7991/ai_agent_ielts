import type { MediaKind } from '../../api'
import { Button } from '../../components/ui/Button'
import { Select } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { useMediaOptions } from './useMediaOptions'

interface Props {
  id: string
  label: string
  kinds: MediaKind[]
  value: string
  onChange: (id: string) => void
  error?: string
  hint?: string
  required?: boolean
  disabled?: boolean
}

/** Picks one READY media asset from the bank (the 50 most recent; the saved choice is always listed). */
export function MediaSelect({ id, label, kinds, value, onChange, error, hint, required, disabled }: Props) {
  const { t } = useT()
  const { items, isPending, isError } = useMediaOptions(kinds)
  const options = items.map((m) => ({ value: m.id, label: `${m.original_name} (${m.id.slice(-6)})` }))
  if (value !== '' && !options.some((o) => o.value === value)) options.unshift({ value, label: value })
  return (
    <div className="ex-pick">
      <Select
        id={id}
        label={label}
        required={required}
        disabled={disabled}
        fieldClassName="ex-pick__field"
        placeholder={t('bank.media.choose')}
        hint={isError ? t('bank.media.loadFailed') : !isPending && options.length === 0 ? t('bank.media.noneReady') : hint}
        error={error}
        value={value}
        options={options}
        onChange={(e) => onChange(e.target.value)}
      />
      {!required && value !== '' && !disabled && (
        <Button variant="ghost" size="sm" onClick={() => onChange('')}>
          {t('bank.media.clear')}
        </Button>
      )}
    </div>
  )
}
