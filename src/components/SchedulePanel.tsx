import { useEffect, useRef, useState } from 'react';
import {
  MAX_TARGET_C,
  MIN_TARGET_C,
  stepTarget,
  type PeriodId,
  type Schedule,
  type SchedulePeriod,
} from '../../shared/contract';
import { formatTemp } from '../lib/format';
import type { TempUnit } from '../lib/settings';
import type { Connection } from '../lib/store';
import { MinusIcon, PlusIcon } from './icons';
import { Switch } from './Switch';

const NAMES: Record<PeriodId, string> = {
  morning: 'Morning',
  day: 'Day',
  evening: 'Evening',
  sleep: 'Sleep',
};

type Change = Partial<Omit<SchedulePeriod, 'id'>>;

interface Props {
  schedule: Schedule | null;
  failed: boolean;
  notice: string | null;
  connection: Connection;
  unit: TempUnit;
  onChange: (id: PeriodId, change: Change) => void;
}

export function SchedulePanel({ schedule, failed, notice, connection, unit, onChange }: Props) {
  const ready = connection === 'connected';
  let message = notice;
  if (!ready) message = 'You can change the schedule once the thermostat is connected.';
  else if (failed && !schedule) message = 'The schedule couldn’t be loaded.';

  return (
    <section aria-label="Schedule" className="flex flex-col gap-4">
      <p className="text-muted">
        Turn on the parts of the day you want. The thermostat moves to that temperature when each one starts,
        and any change you make by hand lasts until the next.
      </p>
      {message && (
        <p role="alert" className="font-semibold">
          {message}
        </p>
      )}
      {schedule && (
        <fieldset disabled={!ready} className={`divide-y divide-line ${ready ? '' : 'opacity-50'}`}>
          {schedule.periods.map((period) => (
            <Period key={period.id} period={period} unit={unit} onChange={(c) => onChange(period.id, c)} />
          ))}
        </fieldset>
      )}
      <p className="text-sm text-muted">
        The schedule never turns the system on or off, or switches between Heat and Cool.
      </p>
    </section>
  );
}

interface PeriodProps {
  period: SchedulePeriod;
  unit: TempUnit;
  onChange: (change: Change) => void;
}

function Period({ period, unit, onChange }: PeriodProps) {
  const name = NAMES[period.id];
  const stepButton = 'grid size-12 place-items-center rounded-full bg-surface disabled:text-muted/50';
  return (
    <div className="py-3">
      <Switch label={name} checked={period.enabled} onChange={(enabled) => onChange({ enabled })} />
      <div className={`mt-2 flex items-center justify-between ${period.enabled ? '' : 'opacity-60'}`}>
        <StartTime label={`${name} start time`} value={period.start} onCommit={(start) => onChange({ start })} />
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={stepButton}
            aria-label={`Lower ${name} temperature`}
            disabled={period.targetTempC <= MIN_TARGET_C}
            onClick={() => onChange({ targetTempC: stepTarget(period.targetTempC, -1) })}
          >
            <MinusIcon />
          </button>
          <span className="w-20 text-center text-lg font-semibold tabular-nums">
            {formatTemp(period.targetTempC, unit)}°{unit}
          </span>
          <button
            type="button"
            className={stepButton}
            aria-label={`Raise ${name} temperature`}
            disabled={period.targetTempC >= MAX_TARGET_C}
            onClick={() => onChange({ targetTempC: stepTarget(period.targetTempC, 1) })}
          >
            <PlusIcon />
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Phones report every position the time wheel passes. Wait until it settles,
 * so scrolling past the current time does not change the temperature.
 */
function StartTime(props: { label: string; value: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft && draft !== props.value) props.onCommit(draft);
    setDraft(null);
  };
  const latest = useRef(commit);
  latest.current = commit;

  useEffect(() => {
    if (!draft) return;
    const timer = setTimeout(() => latest.current(), 1500);
    return () => clearTimeout(timer);
  }, [draft]);
  // Closing the drawer mid-edit keeps the edit.
  useEffect(() => () => latest.current(), []);

  return (
    <input
      type="time"
      aria-label={props.label}
      className="min-h-12 rounded-xl bg-surface px-2.5 text-base font-semibold tabular-nums"
      value={draft ?? props.value}
      onChange={(event) => setDraft(event.target.value || null)}
      onBlur={commit}
    />
  );
}
