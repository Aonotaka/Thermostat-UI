import {
  MAX_TARGET_C,
  MIN_TARGET_C,
  type ControlPatch,
  type FanSpeed,
  type Mode,
  type Status,
} from '../../shared/contract';
import { formatTemp } from '../lib/format';
import type { TempUnit } from '../lib/settings';
import { MinusIcon, PlusIcon } from './icons';
import { Segmented } from './Segmented';

const MODE_OPTIONS: { value: Mode; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'heat', label: 'Heat' },
  { value: 'cool', label: 'Cool' },
];
const FAN_OPTIONS: { value: FanSpeed; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'med', label: 'Med' },
  { value: 'high', label: 'High' },
  { value: 'auto', label: 'Auto' },
];

interface Props {
  status: Status | null;
  unit: TempUnit;
  disabled: boolean;
  onStep: (direction: 1 | -1) => void;
  onChange: (patch: ControlPatch) => void;
}

export function ControlPanel({ status, unit, disabled, onStep, onChange }: Props) {
  const target = status?.targetTempC ?? null;
  const stepButton =
    'grid size-20 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition active:scale-95 disabled:bg-surface disabled:text-muted';
  return (
    <fieldset
      disabled={disabled}
      aria-label="Controls"
      className={`flex flex-col gap-3 transition-opacity ${disabled ? 'opacity-50' : ''}`}
    >
      <div className="flex items-center justify-between">
        <button
          type="button"
          className={stepButton}
          aria-label="Lower target temperature"
          disabled={target === null || target <= MIN_TARGET_C}
          onClick={() => onStep(-1)}
        >
          <MinusIcon size={34} />
        </button>
        <p className="text-center" aria-live="polite">
          <span className="block text-sm font-medium text-muted">Target</span>
          <span className="block text-4xl font-semibold tabular-nums">
            {formatTemp(target, unit)}°{unit}
          </span>
        </p>
        <button
          type="button"
          className={stepButton}
          aria-label="Raise target temperature"
          disabled={target === null || target >= MAX_TARGET_C}
          onClick={() => onStep(1)}
        >
          <PlusIcon size={34} />
        </button>
      </div>
      <Segmented
        label="Mode"
        options={MODE_OPTIONS}
        value={status?.mode ?? null}
        onChange={(mode) => onChange({ mode })}
        accent
      />
      <Segmented
        label="Fan"
        options={FAN_OPTIONS}
        value={status?.fanSpeed ?? null}
        onChange={(fanSpeed) => onChange({ fanSpeed })}
      />
    </fieldset>
  );
}
