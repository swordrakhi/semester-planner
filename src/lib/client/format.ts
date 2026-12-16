// Display formatting in the user's calendar time zone.
import { addDays, type DateKey, dateKeyOf } from "@/lib/time";
import { type AppEvent, isDeadlineKind } from "@/lib/types";

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(timeZone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = timeZone + JSON.stringify(options);
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(undefined, { timeZone, ...options });
    cache.set(key, f);
  }
  return f;
}

/** A date key rendered without any time-zone shift. */
function keyDate(key: DateKey): Date {
  return new Date(`${key}T12:00:00Z`);
}

export function formatDay(key: DateKey, options: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }): string {
  return fmt("UTC", options).format(keyDate(key));
}

export function relativeDay(key: DateKey, today: DateKey): string {
  if (key === today) return "Today";
  if (key === addDays(today, 1)) return "Tomorrow";
  return formatDay(key);
}

export function formatClock(instant: number | string, timeZone: string): string {
  return fmt(timeZone, { hour: "numeric", minute: "2-digit" }).format(new Date(instant));
}

export function formatDateTime(instant: number | string, timeZone: string): string {
  return fmt(timeZone, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(instant));
}

export function eventDay(event: Pick<AppEvent, "start" | "allDay">, timeZone: string): DateKey {
  return event.allDay ? event.start.slice(0, 10) : dateKeyOf(Date.parse(event.start), timeZone);
}

/** "Due 11:59 PM" for deadlines, "10:00 – 10:50 AM" for classes, exams and study blocks. */
export function eventTimeLabel(event: AppEvent, timeZone: string): string {
  if (event.allDay) return "All day";
  if (isDeadlineKind(event.kind) && event.kind !== "exam") return `Due ${formatClock(event.end, timeZone)}`;
  return fmt(timeZone, { hour: "numeric", minute: "2-digit" }).formatRange(new Date(event.start), new Date(event.end));
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Only https links from Google are rendered as links. */
export function safeLink(url: string | null): string | null {
  return url && url.startsWith("https://") ? url : null;
}
