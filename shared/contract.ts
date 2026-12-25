/** The API contract between the app and the thermostat. See docs/API.md. */

export const MODES = ['off', 'heat', 'cool'] as const;
export const FAN_SPEEDS = ['low', 'med', 'high', 'auto'] as const;
export const PERIOD_IDS = ['morning', 'day', 'evening', 'sleep'] as const;

export type Mode = (typeof MODES)[number];
export type FanSpeed = (typeof FAN_SPEEDS)[number];
export type PeriodId = (typeof PERIOD_IDS)[number];

export const MIN_TARGET_C = 16;
export const MAX_TARGET_C = 30;
export const TARGET_STEP_C = 0.5;

export interface Status {
  /** null when the device has no valid reading yet. */
  currentTempC: number | null;
  humidityPct: number | null;
  targetTempC: number;
  mode: Mode;
  fanSpeed: FanSpeed;
  /** false when the ESP32 is up but the fan coil board is not answering it. */
  online: boolean;
  lastUpdated: string;
  /** true when the readings come from a mock rather than real hardware. */
  simulated?: boolean;
}

export type ControlPatch = Partial<Pick<Status, 'targetTempC' | 'mode' | 'fanSpeed'>>;

export interface SchedulePeriod {
  id: PeriodId;
  enabled: boolean;
  /** Local start time, 24-hour "HH:MM". */
  start: string;
  targetTempC: number;
}

export interface Schedule {
  periods: SchedulePeriod[];
}

export const DEFAULT_SCHEDULE: Schedule = {
  periods: [
    { id: 'morning', enabled: false, start: '07:00', targetTempC: 21.5 },
    { id: 'day', enabled: false, start: '09:00', targetTempC: 20 },
    { id: 'evening', enabled: false, start: '17:00', targetTempC: 22 },
    { id: 'sleep', enabled: false, start: '22:30', targetTempC: 19 },
  ],
};

export class ContractError extends Error {}

/** Snap to the 0.5° grid and clamp to 16–30 °C. */
export function clampTarget(tempC: number): number {
  const snapped = Math.round(tempC / TARGET_STEP_C) * TARGET_STEP_C;
  return Math.min(MAX_TARGET_C, Math.max(MIN_TARGET_C, snapped));
}

/** One tap of + or −. An off-grid value moves to the next grid line. */
export function stepTarget(tempC: number, direction: 1 | -1): number {
  const steps = tempC / TARGET_STEP_C;
  const next = direction === 1 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1;
  return clampTarget(next * TARGET_STEP_C);
}

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ContractError(`${what} must be an object`);
  }
  return value as Record<string, unknown>;
}

function asNumber(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ContractError(`${what} must be a number`);
  }
  return value;
}

function asBoolean(value: unknown, what: string): boolean {
  if (typeof value !== 'boolean') throw new ContractError(`${what} must be true or false`);
  return value;
}

function asOneOf<T extends string>(value: unknown, allowed: readonly T[], what: string): T {
  if (!allowed.includes(value as T)) {
    throw new ContractError(`${what} must be one of ${allowed.join(', ')}`);
  }
  return value as T;
}

export function parseStatus(input: unknown): Status {
  const raw = asRecord(input, 'status');
  const reading = (value: unknown, what: string) => (value === null ? null : asNumber(value, what));
  return {
    currentTempC: reading(raw.currentTempC, 'currentTempC'),
    humidityPct: reading(raw.humidityPct, 'humidityPct'),
    targetTempC: asNumber(raw.targetTempC, 'targetTempC'),
    mode: asOneOf(raw.mode, MODES, 'mode'),
    fanSpeed: asOneOf(raw.fanSpeed, FAN_SPEEDS, 'fanSpeed'),
    online: asBoolean(raw.online, 'online'),
    lastUpdated: typeof raw.lastUpdated === 'string' ? raw.lastUpdated : '',
    simulated: raw.simulated === true,
  };
}

export function parseControl(input: unknown): ControlPatch {
  const raw = asRecord(input, 'control');
  const patch: ControlPatch = {};
  if (raw.targetTempC !== undefined) {
    patch.targetTempC = clampTarget(asNumber(raw.targetTempC, 'targetTempC'));
  }
  if (raw.mode !== undefined) patch.mode = asOneOf(raw.mode, MODES, 'mode');
  if (raw.fanSpeed !== undefined) patch.fanSpeed = asOneOf(raw.fanSpeed, FAN_SPEEDS, 'fanSpeed');
  if (Object.keys(patch).length === 0) throw new ContractError('nothing to change');
  return patch;
}

export function parseSchedule(input: unknown): Schedule {
  const { periods } = asRecord(input, 'schedule');
  if (!Array.isArray(periods)) throw new ContractError('periods must be a list');
  return {
    periods: PERIOD_IDS.map((id) => {
      const matches = periods.filter((p) => asRecord(p, 'period').id === id);
      if (matches.length !== 1) throw new ContractError(`expected exactly one "${id}" period`);
      const raw = matches[0] as Record<string, unknown>;
      if (typeof raw.start !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.start)) {
        throw new ContractError('start must be HH:MM');
      }
      return {
        id,
        enabled: asBoolean(raw.enabled, 'enabled'),
        start: raw.start,
        targetTempC: clampTarget(asNumber(raw.targetTempC, 'targetTempC')),
      };
    }),
  };
}
