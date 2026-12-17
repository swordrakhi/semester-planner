// GET: everything the Tutoring page shows (status, settings, students, sessions).
import { listAppEvents } from "@/lib/google/calendar";
import { route } from "@/lib/http";
import { DAY, dateKeyOf, localParts } from "@/lib/time";
import type { SessionView, StudentView, TutoringOverview } from "@/lib/tutoring/api-types";
import { tutoringContext } from "@/lib/tutoring/context";
import { readRoster, sheetUrl } from "@/lib/tutoring/roster";
import { sessionCompleted, slotFromSeries, slotLabel, untilFromSeries } from "@/lib/tutoring/schedule";

export const maxDuration = 60;

const PAST_DAYS = 21;
const FUTURE_DAYS = 35;

export const GET = route(async () => {
  const ctx = await tutoringContext();
  const now = Date.now();
  const base = { now, today: dateKeyOf(now, ctx.timeZone), timeZone: ctx.timeZone };
  const empty = { settings: null, students: [], sessions: [], rosterUrl: null };
  if (!ctx.hasSheets) return Response.json({ status: "needs_sheets", ...base, ...empty } satisfies TutoringOverview);
  if (!ctx.calendarId || !ctx.rosterId) return Response.json({ status: "needs_setup", ...base, ...empty } satisfies TutoringOverview);

  const [roster, occurrences, masters] = await Promise.all([
    readRoster(ctx.sheets, ctx.rosterId),
    listAppEvents(ctx.cal, ctx.calendarId, { timeMin: now - PAST_DAYS * DAY, timeMax: now + FUTURE_DAYS * DAY }),
    listAppEvents(ctx.cal, ctx.calendarId, { expand: false }),
  ]);
  const rosterUrl = sheetUrl(ctx.rosterId);
  if (!roster.settings) return Response.json({ status: "needs_setup", ...base, ...empty, rosterUrl } satisfies TutoringOverview);

  const names = new Map(roster.students.map((s) => [s.id, s.name]));
  const sessions: SessionView[] = occurrences
    .filter((e) => e.id && e.start?.dateTime && e.end?.dateTime && e.extendedProperties?.private?.student)
    .map((e) => {
      const props = e.extendedProperties!.private!;
      return {
        id: e.id!,
        studentId: props.student!,
        studentName: names.get(props.student!) ?? props.course ?? "Student",
        colorId: e.colorId ?? null,
        start: e.start!.dateTime!,
        end: e.end!.dateTime!,
        logged: props.logged ? Number(props.logged) : null,
        completed: sessionCompleted(props),
        recurring: Boolean(e.recurringEventId),
        location: e.location ?? null,
        htmlLink: e.htmlLink ?? null,
      };
    });

  const students: StudentView[] = roster.students.map(({ row: _row, ...s }) => {
    void _row;
    const master = s.seriesId ? masters.find((m) => m.id === s.seriesId) : undefined;
    const startIso = master?.start?.dateTime;
    const local = startIso ? localParts(Date.parse(startIso), ctx.timeZone) : null;
    const time = local ? `${String(Math.floor(local.minutes / 60)).padStart(2, "0")}:${String(local.minutes % 60).padStart(2, "0")}` : "";
    const slot = master && local ? slotFromSeries(master.recurrence, local.date, time) : null;
    const mine = sessions.filter((x) => x.studentId === s.id);
    const next = mine.find((x) => Date.parse(x.end) > now);
    return {
      ...s,
      slot,
      slotLabel: slot ? slotLabel(slot) : null,
      until: master ? untilFromSeries(master.recurrence) : null,
      nextSession: next?.start ?? null,
      completedCount: mine.filter((x) => x.completed).length,
    };
  });

  return Response.json({ status: "ready", ...base, settings: roster.settings, students, sessions, rosterUrl } satisfies TutoringOverview);
});
