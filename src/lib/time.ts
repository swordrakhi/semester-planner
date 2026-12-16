// Time-zone aware helpers. Dates are handled as "date keys" (YYYY-MM-DD in the
// user's calendar time zone) and instants (epoch milliseconds). Wall-clock
// arithmetic on date keys is done in UTC so it never shifts across DST.
import { TZDate } from "@date-fns/tz";

export type DateKey = string;

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export function isDateKey(value: string): boolean {
  if (!DATE_KEY_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function isTime(value: string): boolean {
  return TIME_RE.test(value);
}

/** "HH:MM" -> minutes after midnight. */
export function parseTime(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** minutes after midnight -> "HH:MM" (wraps within a day). */
export function formatTime(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

function keyToUTC(key: DateKey): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function utcToKey(date: Date): DateKey {
  return date.toISOString().slice(0, 10);
}

export function addDays(key: DateKey, days: number): DateKey {
  const date = keyToUTC(key);
  date.setUTCDate(date.getUTCDate() + days);
  return utcToKey(date);
}

/** Whole days from a to b (b - a). */
export function diffDays(a: DateKey, b: DateKey): number {
  return Math.round((keyToUTC(b).getTime() - keyToUTC(a).getTime()) / DAY);
}

/** 0 = Sunday ... 6 = Saturday */
export function weekdayIndex(key: DateKey): number {
  return keyToUTC(key).getUTCDay();
}

/** The Monday on or before the given date. */
export function mondayOf(key: DateKey): DateKey {
  const offset = (weekdayIndex(key) + 6) % 7;
  return addDays(key, -offset);
}

/** Wall-clock addition: returns the local date/time `minutes` after date+time. */
export function addMinutesLocal(
  date: DateKey,
  time: string,
  minutes: number,
): { date: DateKey; time: string } {
  const total = parseTime(time) + minutes;
  const dayShift = Math.floor(total / 1440);
  return { date: addDays(date, dayShift), time: formatTime(total) };
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

/** Local calendar date and wall-clock minutes of an instant in a time zone. */
export function localParts(instant: number | Date, timeZone: string): { date: DateKey; minutes: number } {
  const parts = partsFormatter(timeZone).formatToParts(new Date(instant));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "00";
  const hour = Number(get("hour")) % 24;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: hour * 60 + Number(get("minute")),
  };
}

export function dateKeyOf(instant: number | Date, timeZone: string): DateKey {
  return localParts(instant, timeZone).date;
}

/** The instant at which the wall clock in `timeZone` reads date + time. */
export function zonedInstant(date: DateKey, time: string, timeZone: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new TZDate(y, m - 1, d, hh, mm, 0, 0, timeZone).getTime();
}

/** Google Calendar "UNTIL" value for a recurrence that ends on `date` (inclusive, local). */
export function rruleUntil(date: DateKey, timeZone: string): string {
  const instant = zonedInstant(date, "23:59", timeZone) + 59_000;
  return new Date(instant).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}
