import { useId, type ReactNode } from 'react'
import { Card } from '../../components/ui/Card'
import { cx } from '../../components/ui/cx'

export interface SegmentedOption<V> {
  value: V
  label: string
}

/**
 * A row of mutually exclusive choices. Native radio inputs inside a `radiogroup`: Tab enters the group on the selected
 * option, the arrow keys move and select (the browser's radio behaviour), and the group is named by `labelledBy`.
 */
export function Segmented<V extends string | number>({
  labelledBy,
  describedBy,
  options,
  value,
  onChange,
  disabled,
}: {
  labelledBy: string
  describedBy?: string
  options: readonly SegmentedOption<V>[]
  value: V | undefined
  onChange: (value: V) => void
  disabled?: boolean
}) {
  const name = useId()
  return (
    <div className="segmented" role="radiogroup" aria-labelledby={labelledBy} aria-describedby={describedBy}>
      {options.map((o) => (
        <label key={String(o.value)} className={cx('segmented__option', o.value === value && 'is-selected')}>
          <input
            type="radio"
            className="visually-hidden"
            name={name}
            value={String(o.value)}
            checked={o.value === value}
            disabled={disabled}
            onChange={() => onChange(o.value)}
          />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  )
}

/** Choices that switch on and off independently, drawn like `Segmented`: native checkboxes in a named group. */
export function ToggleGroup<V extends string>({
  labelledBy,
  describedBy,
  options,
  values,
  onChange,
}: {
  labelledBy: string
  describedBy?: string
  options: readonly SegmentedOption<V>[]
  values: readonly V[]
  onChange: (values: V[]) => void
}) {
  return (
    <div className="segmented" role="group" aria-labelledby={labelledBy} aria-describedby={describedBy}>
      {options.map((o) => (
        <label key={o.value} className={cx('segmented__option', values.includes(o.value) && 'is-selected')}>
          <input
            type="checkbox"
            className="visually-hidden"
            checked={values.includes(o.value)}
            onChange={(e) => onChange(options.map((x) => x.value).filter((v) => (v === o.value ? e.target.checked : values.includes(v))))}
          />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  )
}

/**
 * One setting: label and description on the left, the control on the right (below it on narrow screens). The control
 * names itself with `${id}-label` and `${id}-desc`.
 */
export function SettingRow({ id, label, description, children }: { id: string; label: string; description?: ReactNode; children: ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-row__text">
        <span id={`${id}-label`} className="settings-row__label">
          {label}
        </span>
        {description && (
          <div id={`${id}-desc`} className="settings-row__desc">
            {description}
          </div>
        )}
      </div>
      <div className="settings-row__control">{children}</div>
    </div>
  )
}

/** A section of the Settings page: its title and description above a card of rows. The id is a deep-link target. */
export function SettingsSection({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <section id={id} className="settings-section" aria-labelledby={`${id}-title`}>
      <div className="settings-section__head">
        <h2 id={`${id}-title`}>{title}</h2>
        <p>{description}</p>
      </div>
      <Card padding="none" className="settings-card">
        {children}
      </Card>
    </section>
  )
}
