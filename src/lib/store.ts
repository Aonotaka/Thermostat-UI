import {
  stepTarget,
  type ControlPatch,
  type PeriodId,
  type Schedule,
  type SchedulePeriod,
  type Status,
} from '../../shared/contract';
import type { ThermostatApi } from './api';

export const POLL_MS = 2500;
export const CONTROL_DEBOUNCE_MS = 300;
export const SCHEDULE_DEBOUNCE_MS = 600;
export const OFFLINE_AFTER_MS = 10_000;

export type Connection = 'connecting' | 'connected' | 'offline';

export interface Snapshot {
  connection: Connection;
  /** Last known state, with the user's unconfirmed changes on top. */
  status: Status | null;
  /** When the thermostat last answered (ms since epoch). */
  lastContact: number | null;
  /** A change that did not go through, in words for the user. */
  notice: string | null;
  schedule: Schedule | null;
  scheduleFailed: boolean;
}

/**
 * Everything between the screen and the thermostat: polling, optimistic
 * updates, debouncing, and deciding when the thermostat is offline.
 */
export class ThermostatStore {
  private snapshot: Snapshot = {
    connection: 'connecting',
    status: null,
    lastContact: null,
    notice: null,
    schedule: null,
    scheduleFailed: false,
  };
  private readonly listeners = new Set<() => void>();
  private running = false;

  private confirmed: Status | null = null;
  /** Silence is counted from here: start-up, last answer, or app re-opened. */
  private waitingSince = 0;
  private answeredSinceWake = false;
  private lastContact: number | null = null;

  private poll: AbortController | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | undefined;
  private clock: ReturnType<typeof setInterval> | undefined;

  private pending: ControlPatch = {};
  private sending: ControlPatch | null = null;
  private sendTimer: ReturnType<typeof setTimeout> | undefined;
  /** Counts finished sends, so a poll that started before one is ignored. */
  private sends = 0;

  private scheduleTimer: ReturnType<typeof setTimeout> | undefined;
  private scheduleDirty = false;
  private scheduleSaving = false;

  constructor(private readonly api: ThermostatApi) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

  start() {
    if (this.running) return;
    this.running = true;
    this.waitingSince = Date.now();
    this.startClock();
    void this.pollNow();
  }

  private startClock() {
    clearInterval(this.clock);
    this.clock = setInterval(() => this.refresh(), 500);
  }

  stop() {
    this.flush();
    this.running = false;
    clearInterval(this.clock);
    clearTimeout(this.pollTimer);
    this.poll?.abort();
    this.poll = null;
  }

  /** The app went to the background: phones freeze timers, so send now. */
  sleep() {
    this.flush();
    clearInterval(this.clock);
    clearTimeout(this.pollTimer);
    this.poll?.abort();
    this.poll = null;
  }

  /** The app is visible again. What is on screen may be hours old. */
  wake() {
    if (!this.running) return;
    if (this.snapshot.connection !== 'offline' && Date.now() - this.waitingSince > OFFLINE_AFTER_MS) {
      this.waitingSince = Date.now();
      this.answeredSinceWake = false;
    }
    this.startClock();
    this.refresh();
    void this.pollNow();
  }

  adjustTarget(direction: 1 | -1) {
    const target = this.snapshot.status?.targetTempC;
    if (target === undefined) return;
    const next = stepTarget(target, direction);
    if (next !== target) this.control({ targetTempC: next });
  }

  control(patch: ControlPatch) {
    if (this.snapshot.connection !== 'connected') return;
    this.pending = { ...this.pending, ...patch };
    clearTimeout(this.sendTimer);
    this.sendTimer = setTimeout(() => {
      this.sendTimer = undefined;
      void this.send();
    }, CONTROL_DEBOUNCE_MS);
    this.refresh({ notice: null });
  }

  dismissNotice() {
    this.refresh({ notice: null });
  }

  async loadSchedule() {
    if (this.scheduleDirty || this.scheduleSaving) return;
    try {
      const schedule = await this.api.getSchedule();
      if (!this.scheduleDirty && !this.scheduleSaving) this.refresh({ schedule, scheduleFailed: false });
    } catch {
      this.refresh({ scheduleFailed: true });
    }
  }

  updatePeriod(id: PeriodId, change: Partial<Omit<SchedulePeriod, 'id'>>) {
    const { schedule, connection } = this.snapshot;
    if (!schedule || connection !== 'connected') return;
    this.scheduleDirty = true;
    this.refresh({
      schedule: { periods: schedule.periods.map((p) => (p.id === id ? { ...p, ...change } : p)) },
      notice: null,
    });
    clearTimeout(this.scheduleTimer);
    this.scheduleTimer = setTimeout(() => {
      this.scheduleTimer = undefined;
      void this.saveSchedule();
    }, SCHEDULE_DEBOUNCE_MS);
  }

  private flush() {
    clearTimeout(this.sendTimer);
    this.sendTimer = undefined;
    void this.send();
    clearTimeout(this.scheduleTimer);
    this.scheduleTimer = undefined;
    void this.saveSchedule();
  }

  private async pollNow() {
    clearTimeout(this.pollTimer);
    this.poll?.abort();
    const poll = new AbortController();
    this.poll = poll;
    const sendsAtStart = this.sends;
    try {
      const status = await this.api.getStatus(poll.signal);
      if (this.poll !== poll) return;
      if (sendsAtStart === this.sends) this.confirmed = status;
      this.markContact();
    } catch {
      if (this.poll !== poll) return;
    }
    this.poll = null;
    this.refresh();
    this.pollTimer = setTimeout(() => void this.pollNow(), POLL_MS);
  }

  /** One request at a time; changes made meanwhile go out together after it. */
  private async send() {
    if (this.sending || Object.keys(this.pending).length === 0) return;
    this.sending = this.pending;
    this.pending = {};
    let notice = this.snapshot.notice;
    try {
      this.confirmed = await this.api.control(this.sending);
      this.markContact();
    } catch {
      notice = 'That change didn’t go through. Please try again.';
    }
    this.sending = null;
    this.sends++;
    this.refresh({ notice });
    if (!this.sendTimer) void this.send();
  }

  private async saveSchedule() {
    const { schedule } = this.snapshot;
    if (!this.scheduleDirty || this.scheduleSaving || !schedule) return;
    this.scheduleSaving = true;
    this.scheduleDirty = false;
    let failed = false;
    try {
      const saved = await this.api.putSchedule(schedule);
      if (!this.scheduleDirty) this.refresh({ schedule: saved });
    } catch {
      failed = true;
    }
    this.scheduleSaving = false;
    if (failed) this.refresh({ notice: 'The schedule wasn’t saved. Please try again.' });
    if (this.scheduleDirty) {
      if (!this.scheduleTimer) void this.saveSchedule();
    } else if (failed) {
      // Show what the thermostat really has, not the edit it missed.
      void this.loadSchedule();
    }
  }

  private markContact() {
    this.waitingSince = Date.now();
    this.lastContact = this.waitingSince;
    this.answeredSinceWake = true;
  }

  private refresh(change: Partial<Snapshot> = {}) {
    const connection = this.connection();
    if (connection === 'offline') {
      // Never let an old tap fire when the thermostat comes back.
      clearTimeout(this.sendTimer);
      this.sendTimer = undefined;
      this.pending = {};
    }
    const next: Snapshot = {
      ...this.snapshot,
      ...change,
      connection,
      lastContact: this.lastContact,
      status: this.confirmed && { ...this.confirmed, ...this.sending, ...this.pending },
    };
    if (JSON.stringify(next) === JSON.stringify(this.snapshot)) return;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }

  private connection(): Connection {
    if (this.running && Date.now() - this.waitingSince > OFFLINE_AFTER_MS) return 'offline';
    if (!this.answeredSinceWake) return 'connecting';
    return this.confirmed?.online ? 'connected' : 'offline';
  }
}
