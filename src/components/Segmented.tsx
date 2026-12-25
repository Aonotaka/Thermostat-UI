import { useId } from 'react';

interface Props<T extends string> {
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
  /** Fill the chosen segment with the mode colour. */
  accent?: boolean;
}

/** A pill toggle built on native radio buttons. */
export function Segmented<T extends string>({ label, options, value, onChange, accent }: Props<T>) {
  const name = useId();
  const chosen = accent
    ? 'has-checked:bg-accent has-checked:text-on-accent'
    : 'has-checked:bg-raised has-checked:text-ink has-checked:shadow-sm';
  return (
    <div role="radiogroup" aria-label={label}>
      <p className="mb-1.5 text-sm font-medium text-muted" aria-hidden="true">
        {label}
      </p>
      <div className="flex rounded-full bg-surface p-1">
        {options.map((option) => (
          <label
            key={option.value}
            className={`grid min-h-12 flex-1 place-items-center rounded-full font-semibold text-muted transition-colors has-focus-visible:outline-3 has-focus-visible:outline-accent ${chosen}`}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </div>
  );
}
