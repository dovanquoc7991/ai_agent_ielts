import { Select, TextField } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { CONFIG_FIELDS, CONFIG_GROUPS, CONFIG_OPTION_KEY, type ConfigDraft, type ConfigField } from './configFields'

interface Props {
  idPrefix: string
  value: ConfigDraft
  onChange: (next: ConfigDraft) => void
  errors: Record<string, string>
  disabled: boolean
}

const DEFAULT = 'default'

/** Per-key overrides (empty = the server default). Used for each allowed mode and for each section. */
export function ConfigEditor({ idPrefix, value, onChange, errors, disabled }: Props) {
  const { t } = useT()
  const set = (id: string, v: string) => onChange({ ...value, [id]: v })
  const control = (f: ConfigField) => {
    const id = `${idPrefix}-${f.id}`
    if (f.kind === 'int') {
      return (
        <TextField
          key={f.id}
          id={id}
          label={t(f.label)}
          inputMode="numeric"
          placeholder={t('exams.config.default')}
          disabled={disabled}
          value={value[f.id] ?? ''}
          error={errors[f.id]}
          onChange={(e) => set(f.id, e.target.value)}
        />
      )
    }
    const options =
      f.kind === 'bool'
        ? [
            { value: 'true', label: t('exams.config.yes') },
            { value: 'false', label: t('exams.config.no') },
          ]
        : f.options.map((o) => ({ value: o, label: t(CONFIG_OPTION_KEY[o]) }))
    return (
      <Select
        key={f.id}
        id={id}
        label={t(f.label)}
        disabled={disabled}
        placeholder={t('exams.config.default')}
        value={value[f.id] || DEFAULT}
        options={[{ value: DEFAULT, label: t('exams.config.useDefault') }, ...options]}
        onChange={(e) => set(f.id, e.target.value === DEFAULT ? '' : e.target.value)}
      />
    )
  }
  return (
    <div className="stack">
      {CONFIG_GROUPS.map((g) => (
        <fieldset key={g.id} className="adm-fieldset" disabled={disabled}>
          <legend>{t(g.label)}</legend>
          <div className="adm-grid2">{CONFIG_FIELDS.filter((f) => f.group === g.id).map(control)}</div>
        </fieldset>
      ))}
    </div>
  )
}
