import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SCHEDULE, type ControlPatch, type Schedule, type Status } from '../shared/contract';
import type { ThermostatApi } from '../src/lib/api';
import { ThermostatStore } from '../src/lib/store';

class FakeApi implements ThermostatApi {
  status: Status = {
    currentTempC: 22.5,
    humidityPct: 45,
    targetTempC: 21,
    mode: 'heat',
    fanSpeed: 'med',
    online: true,
    lastUpdated: '',
  };
  schedule: Schedule = structuredClone(DEFAULT_SCHEDULE);
  down = false;
  controlDelay = 0;
  statusDelay = 0;
  sent: ControlPatch[] = [];
  saved = 0;

  async getStatus() {
    const answer = { ...this.status };
    await wait(this.statusDelay);
    this.check();
    return answer;
  }
  async control(patch: ControlPatch) {
    this.sent.push(patch);
    await wait(this.controlDelay);
    this.check();
    return { ...Object.assign(this.status, patch) };
  }
  async getSchedule() {
    this.check();
    return structuredClone(this.schedule);
  }
  async putSchedule(schedule: Schedule) {
    this.saved++;
    this.check();
    return (this.schedule = structuredClone(schedule));
  }
  private check() {
    if (this.down) throw new Error('down');
  }
}
const wait = (ms: number) => (ms ? new Promise((resolve) => setTimeout(resolve, ms)) : undefined);

let api: FakeApi;
let store: ThermostatStore;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const target = () => store.getSnapshot().status?.targetTempC;
const connection = () => store.getSnapshot().connection;

beforeEach(async () => {
  vi.useFakeTimers();
  api = new FakeApi();
  store = new ThermostatStore(api);
  store.start();
  await pass(0);
});
afterEach(() => {
  store.stop();
  vi.useRealTimers();
});

describe('controls', () => {
  it('shows taps at once and sends one request 300 ms after the last', async () => {
    for (let i = 0; i < 4; i++) {
      store.adjustTarget(1);
      await pass(100);
    }
    expect(target()).toBe(23);
    await pass(199);
    expect(api.sent).toEqual([]);
    await pass(1);
    expect(api.sent).toEqual([{ targetTempC: 23 }]);
  });

  it('never goes past the limits', async () => {
    for (let i = 0; i < 50; i++) store.adjustTarget(1);
    expect(target()).toBe(30);
    for (let i = 0; i < 50; i++) store.adjustTarget(-1);
    expect(target()).toBe(16);
    await pass(300);
    expect(api.sent).toEqual([{ targetTempC: 16 }]);
  });

  it('sends one request at a time, joining changes made meanwhile', async () => {
    api.controlDelay = 2000;
    store.control({ mode: 'cool' });
    await pass(300);
    store.adjustTarget(1);
    store.control({ fanSpeed: 'high' });
    await pass(1000);
    expect(api.sent).toHaveLength(1);
    expect(store.getSnapshot().status).toMatchObject({ mode: 'cool', targetTempC: 21.5, fanSpeed: 'high' });
    await pass(1000);
    expect(api.sent[1]).toEqual({ targetTempC: 21.5, fanSpeed: 'high' });
  });

  it('ignores a poll that was answered before the change', async () => {
    api.statusDelay = 1500;
    await pass(2400);
    store.adjustTarget(1); // the poll leaves at 2500 ms, carrying 21.0
    const seen = new Set<number | undefined>();
    store.subscribe(() => seen.add(target()));
    await pass(4000);
    expect([...seen]).toEqual([21.5]);
  });

  it('puts the old value back and says so when a change fails', async () => {
    api.down = true;
    store.adjustTarget(1);
    await pass(300);
    expect(target()).toBe(21);
    expect(store.getSnapshot().notice).toMatch(/didn’t go through/);
  });

  it('sends a waiting change when the app is closed', async () => {
    store.adjustTarget(1);
    store.sleep();
    expect(api.sent).toEqual([{ targetTempC: 21.5 }]);
  });
});

describe('connection', () => {
  it('goes offline after 10 s of silence, ignores taps, and recovers', async () => {
    api.down = true;
    await pass(9000);
    expect(connection()).toBe('connected');
    await pass(2000);
    expect(connection()).toBe('offline');
    store.adjustTarget(1);
    store.control({ mode: 'off' });
    expect(target()).toBe(21);
    api.down = false;
    await pass(3000);
    expect(connection()).toBe('connected');
    expect(api.sent).toEqual([]);
  });

  it('is offline at once when the fan coil stops answering the ESP32', async () => {
    api.status.online = false;
    await pass(2500);
    expect(connection()).toBe('offline');
  });

  it('reconnects without a false alarm after hours in the background', async () => {
    store.sleep();
    vi.setSystemTime(Date.now() + 3 * 3600_000);
    const seen: string[] = [];
    store.subscribe(() => seen.push(connection()));
    store.wake();
    expect(connection()).toBe('connecting');
    await pass(100);
    expect(connection()).toBe('connected');
    expect(seen).not.toContain('offline');
  });
});

describe('schedule', () => {
  it('saves edits together', async () => {
    await store.loadSchedule();
    store.updatePeriod('morning', { enabled: true });
    store.updatePeriod('morning', { targetTempC: 23 });
    await pass(600);
    expect(api.saved).toBe(1);
    expect(api.schedule.periods[0]).toMatchObject({ enabled: true, targetTempC: 23 });
  });

  it('says so when a save fails', async () => {
    await store.loadSchedule();
    api.down = true;
    store.updatePeriod('sleep', { enabled: true });
    await pass(600);
    expect(store.getSnapshot().notice).toMatch(/wasn’t saved/);
  });
});
