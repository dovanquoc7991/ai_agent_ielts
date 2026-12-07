import { cx } from '../../components/ui/cx'

export interface PillOption<V> {
  value: V
  label: string
}

/** A group of toggle pills (aria-pressed) named by a visible question (`labelledBy`); at most one is selected. */
export function ChoicePills<V extends string | number>({
  labelledBy,
  options,
  value,
  onChange,
}: {
  labelledBy: string
  options: PillOption<V>[]
  value: V | undefined
  onChange: (value: V) => void
}) {
  return (
    <div className="goals-pills" role="group" aria-labelledby={labelledBy}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          className={cx('goals-pill', o.value === value && 'is-selected')}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
