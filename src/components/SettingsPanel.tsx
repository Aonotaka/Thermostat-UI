import { useState, type FormEvent } from 'react';
import { formatTimestamp } from '../lib/format';
import { normalizeEndpoint, type Settings, type TempUnit, type Theme } from '../lib/settings';
import { Segmented } from './Segmented';
import { Switch } from './Switch';

const UNITS: { value: TempUnit; label: string }[] = [
  { value: 'C', label: '°C' },
  { value: 'F', label: '°F' },
];
const THEMES: { value: Theme; label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

interface Props {
  settings: Settings;
  onChange: (change: Partial<Settings>) => void;
  unplugged: boolean;
  onUnplugged: (unplugged: boolean) => void;
  lastContact: number | null;
  lastReading: string | null;
}

export function SettingsPanel({ settings, onChange, unplugged, onUnplugged, lastContact, lastReading }: Props) {
  const field = 'min-h-12 w-full rounded-xl bg-surface px-3 text-base placeholder:text-muted';
  return (
    <section aria-label="Settings" className="flex flex-col gap-5">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-muted">Name</span>
        <input
          className={field}
          value={settings.condoName}
          maxLength={40}
          onChange={(event) => onChange({ condoName: event.target.value })}
        />
      </label>

      <Segmented label="Temperature unit" options={UNITS} value={settings.unit} onChange={(unit) => onChange({ unit })} />
      <Segmented label="Appearance" options={THEMES} value={settings.theme} onChange={(theme) => onChange({ theme })} />

      <AddressForm field={field} endpoint={settings.endpoint} onSave={(endpoint) => onChange({ endpoint })} />

      <div className="divide-y divide-line border-y border-line">
        <div className="py-2">
          <Switch
            label="Demo mode"
            hint="Try every screen with a pretend thermostat"
            checked={settings.demoMode}
            onChange={(demoMode) => onChange({ demoMode })}
          />
        </div>
        {settings.demoMode && (
          <div className="py-2">
            <Switch
              label="Pretend it’s unplugged"
              hint="The offline message appears after 10 seconds"
              checked={unplugged}
              onChange={onUnplugged}
            />
          </div>
        )}
      </div>

      <details className="text-sm text-muted">
        <summary className="flex min-h-11 items-center">System info</summary>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 tabular-nums">
          <dt>Last heartbeat</dt>
          <dd className="text-right">{formatTimestamp(lastContact)}</dd>
          <dt>Last reading</dt>
          <dd className="text-right">{formatTimestamp(lastReading)}</dd>
          <dt>App version</dt>
          <dd className="text-right">{__APP_VERSION__}</dd>
        </dl>
      </details>
    </section>
  );
}

function AddressForm(props: { field: string; endpoint: string; onSave: (endpoint: string) => void }) {
  const [text, setText] = useState(props.endpoint);
  const normalized = normalizeEndpoint(text);
  const blocked = window.location.protocol === 'https:' && normalized?.startsWith('http:');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (normalized === null) return;
    setText(normalized);
    props.onSave(normalized);
  };

  return (
    <form onSubmit={submit}>
      <label htmlFor="endpoint" className="mb-1.5 block text-sm font-medium text-muted">
        Thermostat address
      </label>
      <div className="flex gap-2">
        <input
          id="endpoint"
          className={props.field}
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="http://unilux-thermostat.local"
          aria-describedby="endpoint-hint"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button
          className="min-h-12 rounded-xl bg-ink px-5 font-semibold text-ground disabled:opacity-40"
          disabled={normalized === null || normalized === props.endpoint}
        >
          Save
        </button>
      </div>
      <p id="endpoint-hint" className="mt-1.5 text-sm text-muted">
        {normalized === null
          ? 'That address doesn’t look right.'
          : blocked
            ? 'iPhones can’t reach an http:// address from this secure page. Leave this empty, or open the app from the thermostat’s own address.'
            : 'Leave empty if this app was opened from the thermostat’s own address.'}
      </p>
    </form>
  );
}
