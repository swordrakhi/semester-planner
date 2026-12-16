// Pure date-grid and layout helpers for the Calendar page (no React, no I/O).
// Weeks run Monday to Sunday, like the workload radar.
import { addDays, type DateKey, diffDays, localParts, mondayOf, parseTime } from "@/lib/time";
import { type AppEvent, isDeadlineKind } from "@/lib/types";

export type CalendarView = "month" | "week";

/** Longest range the events API serves in one request (a 6-week month grid is 42 days). */
export const MAX_RANGE_DAYS = 62;

export function monthStart(key: DateKey): DateKey {
  return `${key.slice(0, 7)}-01`;
}

/** First day of the month `months` away from the month containing `key`. */
export function addMonths(key: DateKey, months: number): DateKey {
  const [y, m] = key.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12 + 1;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
}

/** Inclusive first and last day shown: whole Monday-to-Sunday weeks. */
export function visibleRange(view: CalendarView, anchor: DateKey): { from: DateKey; to: DateKey } {
  if (view === "week") {
    const from = mondayOf(anchor);
    return { from, to: addDays(from, 6) };
  }
  const lastOfMonth = addDays(addMonths(anchor, 1), -1);
  return { from: mondayOf(monthStart(anchor)), to: addDays(mondayOf(lastOfMonth), 6) };
}

/** The anchor one page earlier or later. */
export function stepAnchor(view: CalendarView, anchor: DateKey, direction: -1 | 1, today: DateKey): DateKey {
  if (view === "week") return addDays(anchor, 7 * direction);
  const next = addMonths(anchor, direction);
  // Landing on the current month selects today rather than the 1st.
  return monthStart(today) === next ? today : next;
}

export function daysBetween(from: DateKey, to: DateKey): DateKey[] {
  const count = diffDays(from, to) + 1;
  return Array.from({ length: Math.max(0, count) }, (_, i) => addDays(from, i));
}

/** "Midterm 1" from "[CS 220] Midterm 1"; "Study: Midterm 2" from "Study: [MATH 221] Midterm 2". */
export function shortTitle(event: Pick<AppEvent, "title" | "course">): string {
  const prefix = `[${event.course}]`;
  if (event.title.startsWith(prefix)) return event.title.slice(prefix.length).trim() || event.title;
  return event.title.replace(/^Study:\s*\[[^\]]+\]\s*/, "Study: ");
}

/** "2p", "10:30a", "11:59p": a time label narrow enough for a month cell. */
export function compactClock(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "a" : "p"}`;
}

/** An event placed on one local day. Times are minutes after local midnight. */
export interface Placed {
  event: AppEvent;
  day: DateKey;
  /**
   * Shown in the top row of the week view instead of on the time grid:
   * all-day items, and assignments (stored as a short block ending at the due time).
   */
  banner: boolean;
  /** Start minute; for a banner assignment, its due time. */
  start: number;
  end: number;
}

function isTimedDue(event: AppEvent): boolean {
  return !event.allDay && isDeadlineKind(event.kind) && event.kind !== "exam";
}

/** Group events by the local day they belong to, in the calendar's time zone. */
export function placeEvents(events: AppEvent[], timeZone: string): Map<DateKey, Placed[]> {
  const byDay = new Map<DateKey, Placed[]>();
  const add = (p: Placed) => {
    const list = byDay.get(p.day);
    if (list) list.push(p);
    else byDay.set(p.day, [p]);
  };

  for (const event of events) {
    if (event.allDay) {
      const first = event.start.slice(0, 10);
      const last = addDays(event.end.slice(0, 10), -1); // Google's all-day end date is exclusive
      for (const day of last >= first ? daysBetween(first, last) : [first]) add({ event, day, banner: true, start: -1, end: -1 });
      continue;
    }
    const start = localParts(Date.parse(event.start), timeZone);
    const end = localParts(Date.parse(event.end), timeZone);
    if (isTimedDue(event)) {
      add({ event, day: end.date, banner: true, start: end.minutes, end: end.minutes });
      continue;
    }
    // Anything running past midnight is cut at the end of its first day.
    const endMinutes = end.date === start.date ? Math.max(end.minutes, start.minutes + 15) : 24 * 60;
    add({ event, day: start.date, banner: false, start: start.minutes, end: endMinutes });
  }

  for (const list of byDay.values()) list.sort(chronological);
  return byDay;
}

/** All-day items first (start -1), then by time. */
export function chronological(a: Placed, b: Placed): number {
  return a.start - b.start || a.end - b.end || a.event.title.localeCompare(b.event.title);
}

/**
 * Month cells foreground what's due: deadlines (exams and projects first) come
 * before the weekly classes and study blocks that repeat every week.
 */
export function monthCellOrder(a: Placed, b: Placed): number {
  const rank = (p: Placed) => (p.event.kind === "exam" || p.event.kind === "project" ? 0 : isDeadlineKind(p.event.kind) ? 1 : 2);
  return rank(a) - rank(b) || chronological(a, b);
}

/** Hours shown on the week grid: the study window, widened to fit every timed event. */
export function hourBounds(placed: Iterable<Placed>, dayStart: string, dayEnd: string): { startHour: number; endHour: number } {
  let lo = Math.floor(parseTime(dayStart) / 60);
  let hi = Math.ceil(parseTime(dayEnd) / 60);
  for (const p of placed) {
    if (p.banner) continue;
    lo = Math.min(lo, Math.floor(p.start / 60));
    hi = Math.max(hi, Math.ceil(p.end / 60));
  }
  lo = Math.max(0, lo);
  return { startHour: lo, endHour: Math.min(24, Math.max(hi, lo + 1)) };
}

export interface Positioned<T> {
  item: T;
  /** 0-based column within its group of overlapping events. */
  column: number;
  /** Columns in that group; each event takes 1/columns of the day's width. */
  columns: number;
}

/** Side-by-side layout for overlapping events in one day column. */
export function packColumns<T extends { start: number; end: number }>(items: T[]): Positioned<T>[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Positioned<T>[] = [];
  let group: Positioned<T>[] = [];
  let columnEnds: number[] = [];
  let groupEnd = -Infinity;

  const flush = () => {
    for (const p of group) p.columns = columnEnds.length;
    out.push(...group);
    group = [];
    columnEnds = [];
    groupEnd = -Infinity;
  };

  for (const item of sorted) {
    if (group.length > 0 && item.start >= groupEnd) flush();
    let column = columnEnds.findIndex((end) => end <= item.start);
    if (column === -1) {
      column = columnEnds.length;
      columnEnds.push(item.end);
    } else {
      columnEnds[column] = item.end;
    }
    group.push({ item, column, columns: 0 });
    groupEnd = Math.max(groupEnd, item.end);
  }
  flush();
  return out;
}
