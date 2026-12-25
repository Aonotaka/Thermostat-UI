interface Props {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function Switch({ label, hint, checked, onChange }: Props) {
  return (
    <label className="flex min-h-12 items-center justify-between gap-4">
      <span>
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <span className="relative h-8 w-14 shrink-0">
        <input
          type="checkbox"
          role="switch"
          aria-label={label}
          className="peer absolute inset-0 size-full appearance-none rounded-full bg-muted/50 transition-colors checked:bg-green-600"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="pointer-events-none absolute top-1 left-1 size-6 rounded-full bg-white shadow transition-transform peer-checked:translate-x-6" />
      </span>
    </label>
  );
}
