import { Select } from '../ui/input';

export interface FilterOption {
  label: string;
  value: string;
}

/** Labelled native select used for status / role / range filters. */
export function FilterDropdown({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: FilterOption[];
}) {
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={`filter-${label}`} className="sr-only">
        {label}
      </label>
      <Select
        id={`filter-${label}`}
        className="w-auto min-w-36"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </div>
  );
}
