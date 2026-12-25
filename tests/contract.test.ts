import { describe, expect, it } from 'vitest';
import {
  clampTarget,
  DEFAULT_SCHEDULE,
  parseControl,
  parseSchedule,
  parseStatus,
  stepTarget,
} from '../shared/contract';
import { MockThermostat } from '../shared/mockThermostat';
import { activePeriod } from '../shared/schedule';
import { normalizeEndpoint } from '../src/lib/settings';

describe('target temperature', () => {
  it('clamps to 16–30 and snaps to half degrees', () => {
    expect(clampTarget(5)).toBe(16);
    expect(clampTarget(99)).toBe(30);
    expect(clampTarget(21.3)).toBe(21.5);
  });
  it('steps by 0.5 and stops at the limits', () => {
    expect(stepTarget(21, 1)).toBe(21.5);
    expect(stepTarget(21, -1)).toBe(20.5);
    expect(stepTarget(30, 1)).toBe(30);
    expect(stepTarget(16, -1)).toBe(16);
    expect(stepTarget(21.3, 1)).toBe(21.5);
    expect(stepTarget(21.3, -1)).toBe(21);
  });
});

describe('parsing', () => {
  it('accepts the documented status JSON', () => {
    const status = {
      currentTempC: 22.5,
      humidityPct: 45,
      targetTempC: 21,
      mode: 'heat',
      fanSpeed: 'med',
      online: true,
      lastUpdated: '2026-12-24T21:00:00Z',
    };
    expect(parseStatus(status)).toEqual({ ...status, simulated: false });
    expect(() => parseStatus({ ...status, mode: 'turbo' })).toThrow();
    expect(() => parseStatus('<html>')).toThrow();
  });
  it('clamps control requests and rejects nonsense', () => {
    expect(parseControl({ targetTempC: 45 })).toEqual({ targetTempC: 30 });
    expect(() => parseControl({})).toThrow();
    expect(() => parseControl({ targetTempC: '21' })).toThrow();
    expect(() => parseControl({ fanSpeed: 'max' })).toThrow();
  });
  it('rejects incomplete schedules and bad times', () => {
    expect(parseSchedule(DEFAULT_SCHEDULE)).toEqual(DEFAULT_SCHEDULE);
    expect(() => parseSchedule({ periods: DEFAULT_SCHEDULE.periods.slice(1) })).toThrow();
    const bad = structuredClone(DEFAULT_SCHEDULE);
    bad.periods[0]!.start = '25:00';
    expect(() => parseSchedule(bad)).toThrow();
  });
  it('normalizes thermostat addresses', () => {
    expect(normalizeEndpoint(' 192.168.1.50/ ')).toBe('http://192.168.1.50');
    expect(normalizeEndpoint('unilux-thermostat.local:81')).toBe('http://unilux-thermostat.local:81');
    expect(normalizeEndpoint('')).toBe('');
    expect(normalizeEndpoint('javascript://x')).toBeNull();
    expect(normalizeEndpoint('not an address')).toBeNull();
  });
});

describe('schedule', () => {
  const on = (...ids: string[]) => ({
    periods: DEFAULT_SCHEDULE.periods.map((p) => ({ ...p, enabled: ids.includes(p.id) })),
  });
  const at = (hours: number, minutes = 0, day = 10) => new Date(2026, 0, day, hours, minutes);

  it('picks the period in force, wrapping past midnight', () => {
    expect(activePeriod(on(), at(12))).toBeNull();
    const all = on('morning', 'day', 'evening', 'sleep');
    expect(activePeriod(all, at(6, 59))?.period.id).toBe('sleep');
    expect(activePeriod(all, at(7))?.period.id).toBe('morning');
    expect(activePeriod(all, at(23))?.key).toBe(activePeriod(all, at(3, 0, 11))?.key);
  });

  it('applies once per period, so a manual change holds until the next one', () => {
    let now = at(6);
    const mock = new MockThermostat(undefined, undefined, () => now);
    mock.setSchedule(on('morning', 'evening'));
    expect(mock.getStatus().targetTempC).toBe(22); // yesterday evening's
    now = at(7);
    expect(mock.getStatus().targetTempC).toBe(21.5);
    mock.control({ targetTempC: 25 });
    now = at(12);
    expect(mock.getStatus().targetTempC).toBe(25);
    now = at(17);
    expect(mock.getStatus().targetTempC).toBe(22);
  });

  it('applies a lone period again every day', () => {
    let now = at(8);
    const mock = new MockThermostat(undefined, undefined, () => now);
    mock.setSchedule(on('morning'));
    mock.control({ targetTempC: 25 });
    now = at(8, 0, 11);
    expect(mock.getStatus().targetTempC).toBe(21.5);
  });

  it('survives a restart without undoing a manual change', () => {
    let saved = '';
    const first = new MockThermostat(undefined, (s) => (saved = JSON.stringify(s)), () => at(8));
    first.setSchedule(on('morning'));
    first.control({ targetTempC: 25 });
    const second = new MockThermostat(JSON.parse(saved), undefined, () => at(9));
    expect(second.getStatus().targetTempC).toBe(25);
    expect(second.getSchedule()).toEqual(on('morning'));
  });
});
