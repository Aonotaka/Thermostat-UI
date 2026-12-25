import type { TempUnit } from './settings';

export function toUnit(tempC: number, unit: TempUnit): number {
  return unit === 'C' ? tempC : (tempC * 9) / 5 + 32;
}

/** One decimal in both units: a 0.5 °C step is 0.9 °F, so whole °F would hide taps. */
export function formatTemp(tempC: number | null, unit: TempUnit): string {
  return tempC === null ? '--' : toUnit(tempC, unit).toFixed(1);
}

export function formatTimestamp(value: number | string | null): string {
  if (value === null || value === '') return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
}
