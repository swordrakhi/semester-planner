// Pure "Panic Mode" / Workload Radar computation. Runs in the browser so the
// dashboard's course filters apply instantly.
import { addDays, type DateKey, dateKeyOf, diffDays, mondayOf, zonedInstant } from "@/lib/time";
import { type AppEvent, type DeadlineKind, isDeadlineKind, type StudyPrefs } from "@/lib/types";

export type PanicLevel = "calm" | "busy" | "panic";

export interface RadarItem {
  id: string;
  title: string;
  course: string;
  kind: DeadlineKind;
  colorId: string | null;
  /** Instant the item is due (exam start, deadline time, or end of an all-day due date). */
  due: number;
  day: DateKey;
  allDay: boolean;
}

export interface RadarSession {
  id: string;
  /** Student name. */
  title: string;
  colorId: string | null;
  start: number;
  day: DateKey;
}

export interface RadarDay {
  day: DateKey;
  /** Deadlines due that day. */
  count: number;
  majors: number;
  /** Tutoring sessions that day (0 when tutoring is off the radar). */
  tutoring: number;
}

export interface RadarWeek {
  weekStart: DateKey;
  deadlines: number;
  majors: number;
  heavy: boolean;
  isCurrent: boolean;
  isPast: boolean;
  items: RadarItem[];
}

export interface Radar {
  level: PanicLevel;
  dueNext7: RadarItem[];
  majorsNext7: number;
  /** Tutoring sessions still to come in the next 7 days (empty when tutoring is off the radar). */
  tutoringNext7: RadarSession[];
  /** Deadlines plus weighted tutoring: what the level is judged on. */
  load: number;
  days: RadarDay[];
  byCourse: { course: string; colorId: string | null; count: number }[];
  weeks: RadarWeek[];
  heavyWeeksAhead: number;
}

export const MAJOR_KINDS: readonly DeadlineKind[] = ["exam", "project"];
const MAX_WEEKS = 26;

/** The settings the radar reads. */
export type RadarOptions = Pick<StudyPrefs, "heavyThreshold" | "busyAt" | "panicAt" | "tutoringOnRadar" | "tutoringWeight">;

export function isMajor(kind: DeadlineKind): boolean {
  return MAJOR_KINDS.includes(kind);
}

/** When an app event is "due": exams at their start, timed deadlines at their end, all-day items at local end of day. */
export function dueInstant(event: Pick<AppEvent, "kind" | "start" | "end" | "allDay">, timeZone: string): number {
  if (event.allDay) return zonedInstant(event.start.slice(0, 10), "23:59", timeZone);
  return Date.parse(event.kind === "exam" ? event.start : event.end);
}

export function toRadarItems(events: AppEvent[], timeZone: string): RadarItem[] {
  const items: RadarItem[] = [];
  for (const e of events) {
    if (!isDeadlineKind(e.kind)) continue;
    const due = dueInstant(e, timeZone);
    items.push({
      id: e.id,
      title: e.title,
      course: e.course,
      kind: e.kind,
      colorId: e.colorId,
      due,
      day: e.allDay ? e.start.slice(0, 10) : dateKeyOf(due, timeZone),
      allDay: e.allDay,
    });
  }
  return items.sort((a, b) => a.due - b.due);
}

/** Panic at `panicAt` workload or `heavyThreshold` exams/projects; busy from `busyAt` or any exam/project; calm below. */
export function panicLevel(load: number, majors: number, opts: Pick<RadarOptions, "busyAt" | "panicAt" | "heavyThreshold">): PanicLevel {
  if (load >= opts.panicAt || majors >= opts.heavyThreshold) return "panic";
  if (load < opts.busyAt && majors === 0) return "calm";
  return "busy";
}

/** Tutoring sessions in the next 7 local days that haven't ended yet. */
export function toRadarSessions(events: AppEvent[], now: number, timeZone: string): RadarSession[] {
  const today = dateKeyOf(now, timeZone);
  const lastDay = addDays(today, 6);
  return events
    .filter((e) => e.kind === "tutoring" && !e.allDay && Date.parse(e.end) > now)
    .map((e) => ({ id: e.id, title: e.course || e.title, colorId: e.colorId, start: Date.parse(e.start), day: dateKeyOf(Date.parse(e.start), timeZone) }))
    .filter((s) => s.day >= today && s.day <= lastDay)
    .sort((a, b) => a.start - b.start);
}

export function computeRadar(events: AppEvent[], now: number, timeZone: string, opts: RadarOptions): Radar {
  const items = toRadarItems(events, timeZone);
  const today = dateKeyOf(now, timeZone);
  const lastDay = addDays(today, 6);
  const { heavyThreshold } = opts;

  // Next 7 local days, today included; items already past are not "due".
  const dueNext7 = items.filter((i) => i.due >= now && i.day >= today && i.day <= lastDay);
  const majorsNext7 = dueNext7.filter((i) => isMajor(i.kind)).length;
  const tutoringNext7 = opts.tutoringOnRadar ? toRadarSessions(events, now, timeZone) : [];
  const load = dueNext7.length + opts.tutoringWeight * tutoringNext7.length;

  const days: RadarDay[] = Array.from({ length: 7 }, (_, n) => {
    const day = addDays(today, n);
    const onDay = dueNext7.filter((i) => i.day === day);
    return {
      day,
      count: onDay.length,
      majors: onDay.filter((i) => isMajor(i.kind)).length,
      tutoring: tutoringNext7.filter((s) => s.day === day).length,
    };
  });

  const courseCounts = new Map<string, { course: string; colorId: string | null; count: number }>();
  for (const item of dueNext7) {
    const entry = courseCounts.get(item.course) ?? { course: item.course, colorId: item.colorId, count: 0 };
    entry.count++;
    courseCounts.set(item.course, entry);
  }
  const byCourse = [...courseCounts.values()].sort((a, b) => b.count - a.count || a.course.localeCompare(b.course));

  // Monday-Sunday buckets spanning every deadline (and the current week).
  const currentWeek = mondayOf(today);
  const weeks: RadarWeek[] = [];
  if (items.length > 0) {
    let first = mondayOf(items[0].day);
    const last = mondayOf(items[items.length - 1].day);
    if (first > currentWeek) first = currentWeek;
    const span = Math.min(Math.floor(diffDays(first, last < currentWeek ? currentWeek : last) / 7) + 1, MAX_WEEKS);
    // If capped, keep the window anchored so the current week stays visible.
    if (Math.floor(diffDays(first, currentWeek) / 7) >= span) first = addDays(currentWeek, -7 * (span - 1));
    for (let w = 0; w < span; w++) {
      const weekStart = addDays(first, 7 * w);
      const weekEnd = addDays(weekStart, 6);
      const inWeek = items.filter((i) => i.day >= weekStart && i.day <= weekEnd);
      const majors = inWeek.filter((i) => isMajor(i.kind)).length;
      weeks.push({
        weekStart,
        deadlines: inWeek.length,
        majors,
        heavy: majors >= heavyThreshold,
        isCurrent: weekStart === currentWeek,
        isPast: weekEnd < today,
        items: inWeek,
      });
    }
  }

  return {
    level: panicLevel(load, majorsNext7, opts),
    dueNext7,
    majorsNext7,
    tutoringNext7,
    load,
    days,
    byCourse,
    weeks,
    heavyWeeksAhead: weeks.filter((w) => w.heavy && !w.isPast).length,
  };
}
