import { ChevronDown } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Menu, MenuItem } from '../../components/ui/Menu'

/** Drop-down with one choice: the button shows the current one, `label` names the control. */
export function SortMenu<K extends string>({ label, options, value, onChange }: { label: string; options: { key: K; label: string }[]; value: K; onChange: (key: K) => void }) {
  return (
    <Menu
      className="vr-filter-menu"
      placement="bottom-end"
      trigger={
        <Button variant="secondary" size="sm" className="vr-filter" aria-label={label} rightIcon={<ChevronDown size={16} aria-hidden="true" />}>
          {options.find((o) => o.key === value)?.label}
        </Button>
      }
    >
      {options.map((o) => (
        <MenuItem key={o.key} checked={o.key === value} onSelect={() => onChange(o.key)}>
          {o.label}
        </MenuItem>
      ))}
    </Menu>
  )
}
