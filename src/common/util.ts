import { randomInt } from 'crypto';
import { DAY_MS } from './enums';
import { invalid } from './errors';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
export const makeJoinCode = (): string => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
export const joinCodeExpiry = (from = new Date()): Date => new Date(from.getTime() + 7 * DAY_MS);

export function parseDate(value: unknown, field: string): Date {
  const d = typeof value === 'string' ? new Date(value) : new Date(NaN);
  if (Number.isNaN(d.getTime())) invalid(field, `Please enter a valid date for "${field}".`);
  return d;
}

/** A date-only due date ("2026-12-01") is late only after that whole day has passed. */
export function isAfterDue(completedAt: Date, due: Date): boolean {
  const dateOnly = due.getUTCHours() + due.getUTCMinutes() + due.getUTCSeconds() + due.getUTCMilliseconds() === 0;
  return completedAt.getTime() >= (dateOnly ? due.getTime() + DAY_MS : due.getTime() + 1);
}

export const startOfWeekUtc = (d = new Date()): Date => {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  return new Date(x.getTime() - x.getUTCDay() * DAY_MS); // Sunday, matching Meeting.day (0 = Sunday)
};
