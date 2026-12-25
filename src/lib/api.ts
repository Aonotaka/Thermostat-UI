import {
  parseSchedule,
  parseStatus,
  type ControlPatch,
  type Schedule,
  type Status,
} from '../../shared/contract';
import { MockThermostat } from '../../shared/mockThermostat';
import { readJson, writeJson } from './storage';

export interface ThermostatApi {
  getStatus(signal?: AbortSignal): Promise<Status>;
  control(patch: ControlPatch): Promise<Status>;
  getSchedule(): Promise<Schedule>;
  putSchedule(schedule: Schedule): Promise<Schedule>;
}

const TIMEOUT_MS = 4000;

export class HttpThermostatApi implements ThermostatApi {
  /** @param baseUrl Thermostat address, or '' for the address serving the app. */
  constructor(private readonly baseUrl: string) {}

  async getStatus(signal?: AbortSignal) {
    return parseStatus(await this.request('GET', '/api/status', undefined, signal));
  }
  async control(patch: ControlPatch) {
    return parseStatus(await this.request('POST', '/api/control', patch));
  }
  async getSchedule() {
    return parseSchedule(await this.request('GET', '/api/schedule'));
  }
  async putSchedule(schedule: Schedule) {
    return parseSchedule(await this.request('PUT', '/api/schedule', schedule));
  }

  private async request(method: string, path: string, body?: unknown, signal?: AbortSignal) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, TIMEOUT_MS);
    signal?.addEventListener('abort', abort);
    try {
      const response = await fetch(this.baseUrl + path, {
        method,
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
        // Lets a last-moment change finish if the app is closed right after it.
        keepalive: method !== 'GET',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as unknown;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }
}

const DEMO_KEY = 'thermostat.demo';

/** Runs entirely in the browser. No network, no hardware. */
export class DemoThermostatApi implements ThermostatApi {
  private readonly mock = new MockThermostat(readJson(DEMO_KEY), (state) => writeJson(DEMO_KEY, state));

  constructor(private readonly isUnplugged: () => boolean) {}

  getStatus() {
    return this.reply(() => this.mock.getStatus());
  }
  control(patch: ControlPatch) {
    return this.reply(() => this.mock.control(patch));
  }
  getSchedule() {
    return this.reply(() => this.mock.getSchedule());
  }
  putSchedule(schedule: Schedule) {
    return this.reply(() => this.mock.setSchedule(schedule));
  }

  private async reply<T>(answer: () => T): Promise<T> {
    await new Promise((resolve) => setTimeout(resolve, 120));
    if (this.isUnplugged()) throw new Error('demo: unplugged');
    return answer();
  }
}
