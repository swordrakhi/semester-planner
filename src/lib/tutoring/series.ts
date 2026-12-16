import "server-only";
import { type Cal, deleteEvent, type GEvent, getEvent, listAppEvents, mapLimit, patchEvent } from "@/lib/google/calendar";
import { addDays, type DateKey, dateKeyOf } from "@/lib/time";
import { endRecurrence } from "./schedule";

function startDateOf(event: GEvent, timeZone: string): DateKey | null {
  const start = event.start?.dateTime ?? event.start?.date;
  return start ? (start.length === 10 ? start : dateKeyOf(Date.parse(start), timeZone)) : null;
}

/**
 * Stop a weekly series after `lastDate`: past sessions stay on the calendar,
 * later ones go. A series that hasn't started yet is deleted.
 */
export async function endSeries(cal: Cal, calendarId: string, seriesId: string, lastDate: DateKey, timeZone: string): Promise<void> {
  if (!seriesId) return;
  let master: GEvent;
  try {
    master = await getEvent(cal, calendarId, seriesId);
  } catch {
    return; // already gone
  }
  const first = startDateOf(master, timeZone);
  if (!first || first > lastDate || !master.recurrence?.length) {
    await deleteEvent(cal, calendarId, seriesId);
    return;
  }
  await patchEvent(cal, calendarId, seriesId, { recurrence: endRecurrence(master.recurrence, lastDate, timeZone) });
}

/** Delete a student's one-off sessions from `from` on. */
export async function deleteFutureOneOffs(cal: Cal, calendarId: string, studentId: string, from: number): Promise<void> {
  const events = await listAppEvents(cal, calendarId, { filters: [`student=${studentId}`], expand: false, timeMin: from });
  const oneOffs = events.filter((e) => !e.recurrence?.length && e.id);
  await mapLimit(oneOffs, 4, (e) => deleteEvent(cal, calendarId, e.id!));
}

export function yesterday(today: DateKey): DateKey {
  return addDays(today, -1);
}
