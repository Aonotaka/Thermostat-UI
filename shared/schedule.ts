import type { Schedule, SchedulePeriod } from './contract.ts';

/**
 * The enabled period in force at `now`, in local time. Before the first start
 * of the day, that is the last period of the day before.
 *
 * `key` changes whenever the schedule wants a new target: a period starts, a
 * new day begins, or the period in force is edited. The device applies the
 * target once per key, so a manual change holds until the next period.
 *
 * firmware/src/schedule.h implements the same rule.
 */
export function activePeriod(
  schedule: Schedule,
  now: Date,
): { period: SchedulePeriod; key: string } | null {
  const enabled = schedule.periods
    .filter((p) => p.enabled)
    .sort((a, b) => a.start.localeCompare(b.start));
  if (enabled.length === 0) return null;

  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const startedToday = enabled.filter((p) => p.start <= hhmm).at(-1);
  const period = startedToday ?? enabled.at(-1)!;
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (startedToday ? 0 : 1));
  const date = `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`;
  return { period, key: `${date}/${period.id}/${period.targetTempC}` };
}
