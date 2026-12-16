// What else is on the calendar at a proposed session time. Pure, so it can be tested.
import type { calendar_v3 } from "@googleapis/calendar";

export interface Conflict {
  title: string;
  start: string;
  end: string;
}

/**
 * Events from any calendar that overlap [start, end), skipping the session being
 * moved, cancelled and declined events, all-day events and ones marked "free"
 * (deadlines are). The same event seen on two calendars counts once.
 */
export function findConflicts(events: calendar_v3.Schema$Event[], start: number, end: number, excludeId: string | null): Conflict[] {
  const seen = new Set<string>();
  const out: (Conflict & { at: number })[] = [];
  for (const e of events) {
    if (e.status === "cancelled" || (excludeId && e.id === excludeId)) continue;
    if (e.transparency === "transparent") continue;
    if (!e.start?.dateTime || !e.end?.dateTime) continue;
    if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) continue;
    const s = Date.parse(e.start.dateTime);
    const f = Date.parse(e.end.dateTime);
    if (!(s < end && f > start)) continue;
    const key = `${e.iCalUID ?? e.id}@${s}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title: e.summary?.trim() || "Busy", start: e.start.dateTime, end: e.end.dateTime, at: s });
  }
  return out
    .sort((a, b) => a.at - b.at)
    .slice(0, 5)
    .map(({ at: _at, ...c }) => {
      void _at;
      return c;
    });
}
