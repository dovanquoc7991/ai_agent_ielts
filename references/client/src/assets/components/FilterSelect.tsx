import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/assets/ui/select";
import "../css/FilterSelect.css";

export type FilterSelectOption = { value: string | number; label: string };

type FilterSelectProps = {
  value: string | number;
  onChange: (value: string) => void;
  options: readonly FilterSelectOption[];
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
};

// Radix Select cannot use "" as an item value, so empty values (e.g. "Default" sort) are mapped to a sentinel.
const EMPTY = "__empty__";
const encode = (value: string | number) => (value === "" ? EMPTY : String(value));

/**
 * Styled replacement for the native <select> in list filters. The native option
 * popup cannot be themed; this renders a custom popover that follows the site theme.
 */
export function FilterSelect({ value, onChange, options, placeholder, ariaLabel, className = "" }: FilterSelectProps) {
  return (
    <Select value={encode(value)} onValueChange={(next) => onChange(next === EMPTY ? "" : next)}>
      <SelectTrigger className={`fsel-trigger ${className}`} aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent position="popper" sideOffset={6}>
        {options.map((option) => (
          <SelectItem key={encode(option.value)} value={encode(option.value)}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
