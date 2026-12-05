/** Lightweight cron helpers — 5-field: minute hour dom month dow */

export type CronPreset = 'hourly' | 'daily' | 'weekdays' | 'weekly' | 'custom';

export function presetToCron(preset: CronPreset, opts?: { hour?: number; minute?: number; dow?: number }): string {
  const m = opts?.minute ?? 0;
  const h = opts?.hour ?? 9;
  const dow = opts?.dow ?? 1;
  switch (preset) {
    case 'hourly':
      return `${m} * * * *`;
    case 'daily':
      return `${m} ${h} * * *`;
    case 'weekdays':
      return `${m} ${h} * * 1-5`;
    case 'weekly':
      return `${m} ${h} * * ${dow}`;
    default:
      return `${m} ${h} * * *`;
  }
}

export function describeCron(cron: string): string {
  const parts = cron.trim().split(/\s+/);
  if (parts.length < 5) return cron;
  const [min, hour, , , dow] = parts;
  if (min === '0' && hour === '*' && parts[2] === '*' && parts[3] === '*' && dow === '*') return 'Every hour';
  if (dow === '1-5' && parts[2] === '*') return `Weekdays at ${hour}:${min.padStart(2, '0')}`;
  if (dow !== '*' && parts[2] === '*') {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const d = Number(dow);
    return `Weekly ${days[d] ?? dow} at ${hour}:${min.padStart(2, '0')}`;
  }
  if (parts[2] === '*' && dow === '*') return `Daily at ${hour}:${min.padStart(2, '0')}`;
  return cron;
}

function matchField(field: string, value: number, min: number, max: number): boolean {
  if (field === '*') return true;
  if (field.includes('/')) {
    const [base, step] = field.split('/');
    const n = Number(step);
    if (!Number.isFinite(n) || n <= 0) return false;
    if (base === '*') return value % n === 0;
    return value >= Number(base) && (value - Number(base)) % n === 0;
  }
  if (field.includes('-')) {
    const [a, b] = field.split('-').map(Number);
    return value >= a && value <= b;
  }
  if (field.includes(',')) {
    return field.split(',').some((x) => Number(x) === value);
  }
  return Number(field) === value;
}

export function cronMatches(date: Date, cron: string): boolean {
  const parts = cron.trim().split(/\s+/);
  if (parts.length < 5) return false;
  const [minF, hourF, domF, monF, dowF] = parts;
  const min = date.getMinutes();
  const hour = date.getHours();
  const dom = date.getDate();
  const mon = date.getMonth() + 1;
  const dow = date.getDay();
  return (
    matchField(minF, min, 0, 59) &&
    matchField(hourF, hour, 0, 23) &&
    matchField(domF, dom, 1, 31) &&
    matchField(monF, mon, 1, 12) &&
    matchField(dowF, dow, 0, 6)
  );
}

export function nextCronRun(from: Date, cron: string, maxDays = 366): Date | null {
  const cursor = new Date(from);
  cursor.setSeconds(0, 0);
  cursor.setMinutes(cursor.getMinutes() + 1);
  for (let i = 0; i < maxDays * 24 * 60; i++) {
    if (cronMatches(cursor, cron)) return new Date(cursor);
    cursor.setMinutes(cursor.getMinutes() + 1);
  }
  return null;
}
