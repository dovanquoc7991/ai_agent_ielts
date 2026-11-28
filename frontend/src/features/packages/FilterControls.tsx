import { useId } from 'react'
import { X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { FormField, RadioGroup, Switch } from '../../components/ui/fields'
import { TYPE_FILTER_LABELS, formatDuration } from '../../components/ui/packageFormat'
import type { ChipKey } from './chips'
import { PACKAGE_TYPES, type PackageFilters } from './filters'
import {
  currentTests,
  currentValidity,
  patchForTests,
  patchForValidity,
  testsChoices,
  validityChoices,
  type FilterOptions,
  type SelectChoice,
} from './options'

export type FilterVariant = 'aside' | 'row' | 'sheet'

export interface FilterPanelProps {
  filters: PackageFilters
  options: FilterOptions
  onChange: (partial: Partial<PackageFilters>) => void
  variant: FilterVariant
  onClear?: () => void
  showClear?: boolean
}

/** Native select with a visible label (no disabled placeholder, so "Any ..." can be re-selected). */
function FilterSelect({
  label,
  value,
  choices,
  anyLabel,
  disabled,
  hint,
  onChange,
}: {
  label: string
  value: string
  choices: SelectChoice[]
  anyLabel?: string
  disabled?: boolean
  hint?: string
  onChange: (value: string) => void
}) {
  return (
    <FormField label={label} hint={hint}>
      {(aria) => (
        <>
          <select
            className="field__input field__select"
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            {...aria}
          >
            {anyLabel && <option value="">{anyLabel}</option>}
            {choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <span className="field__chevron" aria-hidden="true" />
        </>
      )}
    </FormField>
  )
}

const TYPE_CHOICES: SelectChoice[] = PACKAGE_TYPES.map((t) => ({ value: t, label: TYPE_FILTER_LABELS[t] }))

export function FilterPanel({ filters, options, onChange, variant, onClear, showClear }: FilterPanelProps) {
  const uid = useId()
  const pending = options.status === 'pending'
  const hideDerived = options.status === 'error'
  const validityValue = currentValidity(filters)
  const testsValue = currentTests(filters)
  const validity = validityChoices(options, filters)
  const tests = testsChoices(options, filters)
  const row = variant === 'row'
  const hint = pending ? 'Options are loading' : undefined

  const content = (
    <>
      {row ? (
        <FilterSelect
          label="Type"
          value={filters.type ?? ''}
          anyLabel="All types"
          choices={TYPE_CHOICES}
          onChange={(v) => onChange({ type: (v || undefined) as PackageFilters['type'] })}
        />
      ) : (
        <RadioGroup
          legend="Type"
          name={`${uid}-type`}
          value={filters.type ?? ''}
          options={[{ value: '', label: 'All types' }, ...TYPE_CHOICES]}
          onChange={(v) => onChange({ type: (v || undefined) as PackageFilters['type'] })}
        />
      )}

      {!hideDerived && (
        <FilterSelect
          label="Validity"
          value={validityValue}
          anyLabel="Any validity"
          choices={validity}
          disabled={pending}
          hint={hint}
          onChange={(v) => onChange(patchForValidity(v))}
        />
      )}

      {!hideDerived &&
        (row ? (
          <FilterSelect
            label="Number of tests"
            value={testsValue}
            choices={tests}
            disabled={pending}
            hint={hint}
            onChange={(v) => onChange(patchForTests(v, filters))}
          />
        ) : (
          <>
            <RadioGroup
              legend="Number of tests"
              name={`${uid}-tests`}
              value={testsValue}
              options={tests.map((t) => ({ ...t, disabled: pending }))}
              onChange={(v) => onChange(patchForTests(v, filters))}
            />
            {hint && <p className="field__hint">{hint}</p>}
          </>
        ))}

      <Switch
        label="Recommended only"
        checked={filters.featured}
        onChange={(featured) => onChange({ featured })}
      />

      {showClear && (
        <Button variant="secondary" onClick={onClear}>
          Clear filters
        </Button>
      )}
    </>
  )

  if (variant === 'aside') {
    return (
      <aside aria-label="Filters" className="filters filters--aside">
        {content}
      </aside>
    )
  }
  return <div className={`filters filters--${variant}`}>{content}</div>
}

/* ---------- Active filter chips ---------- */

export function FilterChips({
  filters,
  options,
  onRemove,
  onClear,
}: {
  filters: PackageFilters
  options: FilterOptions
  onRemove: (key: ChipKey, label: string) => void
  onClear: () => void
}) {
  const chips: Array<{ key: ChipKey; label: string }> = []
  if (filters.type) chips.push({ key: 'type', label: TYPE_FILTER_LABELS[filters.type] })
  if (filters.validityUnit && filters.validityValue !== undefined) {
    chips.push({ key: 'validity', label: formatDuration(filters.validityValue, filters.validityUnit) })
  }
  const testsValue = currentTests(filters)
  if (testsValue) {
    const label = testsChoices(options, filters).find((c) => c.value === testsValue)?.label ?? 'Tests'
    chips.push({ key: 'tests', label })
  }
  if (filters.featured) chips.push({ key: 'featured', label: 'Recommended only' })
  const canClear = chips.length > 0 || filters.q !== ''
  if (!canClear) return null
  return (
    <div className="chips">
      {chips.length > 0 && (
        <ul className="chips__list" aria-label="Active filters">
          {chips.map((c) => (
            <li key={c.key}>
              <button
                type="button"
                className="chip"
                aria-label={`Remove filter: ${c.label}`}
                onClick={() => onRemove(c.key, c.label)}
              >
                {c.label}
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="ghost" size="sm" onClick={onClear}>
        Clear filters
      </Button>
    </div>
  )
}
