import { MAX_TARGET_C, MIN_TARGET_C, type Status } from '../../shared/contract';
import { formatTemp } from '../lib/format';
import type { TempUnit } from '../lib/settings';

/** The dial is a 270° arc from 16 °C (lower left) to 30 °C (lower right). */
const SWEEP = 270;
const RADIUS = 90;
const LENGTH = (2 * Math.PI * RADIUS * SWEEP) / 360;

const fraction = (tempC: number) =>
  Math.min(1, Math.max(0, (tempC - MIN_TARGET_C) / (MAX_TARGET_C - MIN_TARGET_C)));

function summary(status: Status | null, unit: TempUnit): string {
  if (!status) return 'Waiting for thermostat';
  if (status.mode === 'off') return 'System off';
  const target = `${formatTemp(status.targetTempC, unit)}°`;
  const now = status.currentTempC;
  if (now === null) return `Set to ${target}`;
  if (status.mode === 'heat') return now < status.targetTempC ? `Heating to ${target}` : 'Warm enough';
  return now > status.targetTempC ? `Cooling to ${target}` : 'Cool enough';
}

interface Props {
  status: Status | null;
  unit: TempUnit;
  /** The reading is old: the thermostat is not answering right now. */
  stale: boolean;
}

export function Hero({ status, unit, stale }: Props) {
  const target = status ? fraction(status.targetTempC) : 0;
  const current = status?.currentTempC ?? null;
  return (
    <section
      aria-label="Indoor climate"
      className={`relative mx-auto my-auto aspect-square w-full max-w-[min(21rem,40dvh)] transition-opacity ${stale ? 'opacity-50' : ''}`}
    >
      <svg viewBox="0 0 200 200" className="size-full" aria-hidden="true">
        <g transform="rotate(135 100 100)" fill="none" strokeLinecap="round" strokeWidth="11">
          <circle cx="100" cy="100" r={RADIUS} className="stroke-surface" strokeDasharray={`${LENGTH} 999`} />
          <circle
            cx="100"
            cy="100"
            r={RADIUS}
            className="stroke-accent transition-all duration-300"
            strokeDasharray={`${LENGTH * target} 999`}
          />
        </g>
        {current !== null && (
          // Where the room is now, on the same scale as the target arc.
          <g
            style={{ transform: `rotate(${135 + SWEEP * fraction(current)}deg)`, transformOrigin: '100px 100px' }}
            className="transition-transform duration-700"
          >
            <path d="M172 100h8" className="stroke-ink" strokeWidth="4" strokeLinecap="round" />
          </g>
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <p className="text-sm font-medium text-muted">{stale && status ? 'Last known' : 'Indoor'}</p>
        <p className="flex items-start leading-none font-semibold tabular-nums">
          <span className="text-[clamp(3.25rem,min(19vw,10dvh),5.25rem)] tracking-tight">{formatTemp(current, unit)}</span>
          <span className="pt-2 text-2xl">°{unit}</span>
        </p>
        <p className="mt-1 text-lg text-muted tabular-nums">
          {status?.humidityPct == null ? '--' : Math.round(status.humidityPct)}% humidity
        </p>
        <p className="mt-1 font-semibold text-accent">{summary(status, unit)}</p>
      </div>
    </section>
  );
}
