// Google Calendar event bodies for tutoring sessions. Pure apart from types.
import type { calendar_v3 } from "@googleapis/calendar";
import { addDays, addMinutesLocal, type DateKey, rruleUntil, weekdayIndex } from "@/lib/time";
import { type Weekday, WEEKDAYS } from "@/lib/types";
import type { Student, WeeklySlot } from "./schema";

type GEvent = calendar_v3.Schema$Event;

/** A session is done once it's logged to a tracker or marked complete (`done=1`; `done=0` undoes that). */
export function sessionCompleted(props: Record<string, string | null | undefined>): boolean {
  return Boolean(props.logged) || props.done === "1";
}

export function sessionTitle(studentName: string): string {
  return `Tutoring: ${studentName}`;
}

/** Local date+time as Google wants it for a zoned event. */
function at(date: DateKey, time: string, timeZone: string): calendar_v3.Schema$EventDateTime {
  return { dateTime: `${date}T${time}:00`, timeZone };
}

function baseEvent(student: Student, date: DateKey, start: string, timeZone: string): GEvent {
  const end = addMinutesLocal(date, start, student.sessionMinutes);
  return {
    summary: sessionTitle(student.name),
    location: student.location || undefined,
    colorId: student.colorId || undefined,
    start: at(date, start, timeZone),
    end: at(end.date, end.time, timeZone),
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 30 }] },
    extendedProperties: { private: { acad: "1", kind: "tutoring", student: student.id, course: student.name } },
  };
}

/** The first date on or after `from` that falls on one of `days`. */
export function firstOccurrence(from: DateKey, days: readonly Weekday[]): DateKey {
  for (let i = 0; i < 7; i++) {
    const date = addDays(from, i);
    // weekdayIndex counts from Sunday; WEEKDAYS starts on Monday.
    if (days.includes(WEEKDAYS[(weekdayIndex(date) + 6) % 7])) return date;
  }
  return from;
}

export function weeklyRecurrence(slot: WeeklySlot, timeZone: string): string[] {
  const byDay = WEEKDAYS.filter((d) => slot.days.includes(d)).join(",");
  return [`RRULE:FREQ=WEEKLY;BYDAY=${byDay}${slot.until ? `;UNTIL=${rruleUntil(slot.until, timeZone)}` : ""}`];
}

export function weeklySeriesEvent(student: Student, slot: WeeklySlot, timeZone: string): GEvent {
  return { ...baseEvent(student, firstOccurrence(slot.from, slot.days), slot.start, timeZone), recurrence: weeklyRecurrence(slot, timeZone) };
}

export function oneOffEvent(student: Student, date: DateKey, start: string, minutes: number, timeZone: string): GEvent {
  return baseEvent({ ...student, sessionMinutes: minutes }, date, start, timeZone);
}

/** Read a series' weekly slot back from its RRULE and local start. */
export function slotFromSeries(recurrence: string[] | null | undefined, startDate: DateKey, startTime: string): Pick<WeeklySlot, "days" | "start"> | null {
  const rule = recurrence?.find((r) => r.startsWith("RRULE:"));
  const byDay = rule?.match(/BYDAY=([A-Z,]+)/)?.[1];
  if (!byDay) return null;
  const days = byDay.split(",").filter((d): d is Weekday => (WEEKDAYS as readonly string[]).includes(d));
  return days.length ? { days, start: startTime } : null;
}

/** The series' end date from UNTIL (UTC), if any, as YYYYMMDD -> YYYY-MM-DD. */
export function untilFromSeries(recurrence: string[] | null | undefined): string | null {
  const until = recurrence?.find((r) => r.startsWith("RRULE:"))?.match(/UNTIL=(\d{4})(\d{2})(\d{2})/);
  return until ? `${until[1]}-${until[2]}-${until[3]}` : null;
}

/** End a series after `lastDate` (keeps past sessions, drops future ones). */
export function endRecurrence(recurrence: string[], lastDate: DateKey, timeZone: string): string[] {
  return recurrence.map((r) =>
    r.startsWith("RRULE:") ? `${r.replace(/;UNTIL=[^;]+/, "").replace(/;COUNT=\d+/, "")};UNTIL=${rruleUntil(lastDate, timeZone)}` : r,
  );
}

const DAY_NAMES: Record<Weekday, string> = { MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat", SU: "Sun" };

export function slotLabel(slot: Pick<WeeklySlot, "days" | "start">): string {
  const [h, m] = slot.start.split(":").map(Number);
  const clock = `${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
  const days = WEEKDAYS.filter((d) => slot.days.includes(d)).map((d) => DAY_NAMES[d]);
  return `${days.join(" & ")} at ${clock}`;
}
