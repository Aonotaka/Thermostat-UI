import {
  DEFAULT_SCHEDULE,
  parseControl,
  parseSchedule,
  parseStatus,
  type Schedule,
  type Status,
} from './contract.ts';
import { activePeriod } from './schedule.ts';

export interface MockState {
  status: Status;
  schedule: Schedule;
  appliedKey: string | null;
}

/** °C per second. Much faster than a real room, so changes are visible. */
const DRIFT = { low: 0.02, med: 0.035, high: 0.05, auto: 0.035 } as const;
const AMBIENT_C = 22.5;
const AMBIENT_DRIFT = 0.005;

/** A pretend thermostat, used by both in-app demo mode and the mock server. */
export class MockThermostat {
  private state: MockState;
  private lastTick: number;
  private exactTemp: number;
  private readonly onChange: (state: MockState) => void;
  private readonly now: () => Date;

  constructor(
    saved?: unknown,
    onChange: (state: MockState) => void = () => {},
    now: () => Date = () => new Date(),
  ) {
    this.onChange = onChange;
    this.now = now;
    this.state = restore(saved) ?? {
      status: {
        currentTempC: 22.5,
        humidityPct: 45,
        targetTempC: 21,
        mode: 'heat',
        fanSpeed: 'med',
        online: true,
        lastUpdated: this.now().toISOString(),
        simulated: true,
      },
      schedule: structuredClone(DEFAULT_SCHEDULE),
      appliedKey: null,
    };
    this.exactTemp = this.state.status.currentTempC ?? AMBIENT_C;
    this.lastTick = this.now().getTime();
  }

  getStatus(): Status {
    this.tick();
    return { ...this.state.status };
  }

  control(input: unknown): Status {
    const patch = parseControl(input);
    this.tick();
    Object.assign(this.state.status, patch);
    this.onChange(this.state);
    return { ...this.state.status };
  }

  getSchedule(): Schedule {
    return structuredClone(this.state.schedule);
  }

  setSchedule(input: unknown): Schedule {
    this.state.schedule = parseSchedule(input);
    this.runSchedule();
    this.onChange(this.state);
    return this.getSchedule();
  }

  private runSchedule() {
    const active = activePeriod(this.state.schedule, this.now());
    if (!active || active.key === this.state.appliedKey) return;
    this.state.appliedKey = active.key;
    this.state.status.targetTempC = active.period.targetTempC;
    this.onChange(this.state);
  }

  private tick() {
    this.runSchedule();
    const now = this.now();
    // Cap the step so a long gap (app closed) does not jump the room.
    const seconds = Math.min(30, Math.max(0, (now.getTime() - this.lastTick) / 1000));
    this.lastTick = now.getTime();

    const { mode, targetTempC, fanSpeed } = this.state.status;
    const calling =
      (mode === 'heat' && this.exactTemp < targetTempC) ||
      (mode === 'cool' && this.exactTemp > targetTempC);
    this.exactTemp = calling
      ? approach(this.exactTemp, targetTempC, DRIFT[fanSpeed] * seconds)
      : approach(this.exactTemp, AMBIENT_C, AMBIENT_DRIFT * seconds);

    this.state.status.currentTempC = Math.round(this.exactTemp * 10) / 10;
    this.state.status.lastUpdated = now.toISOString();
  }
}

function approach(from: number, to: number, step: number): number {
  return from < to ? Math.min(to, from + step) : Math.max(to, from - step);
}

function restore(saved: unknown): MockState | null {
  try {
    const raw = saved as MockState;
    return {
      status: { ...parseStatus(raw.status), online: true, simulated: true },
      schedule: parseSchedule(raw.schedule),
      appliedKey: typeof raw.appliedKey === 'string' ? raw.appliedKey : null,
    };
  } catch {
    return null;
  }
}
