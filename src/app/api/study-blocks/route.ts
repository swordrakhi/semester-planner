import type { NextRequest } from "next/server";
import { z } from "zod";
import { calendarContext } from "@/lib/context";
import { busyCalendarIds, classesCalendarId, normalizeEvent, withRetry } from "@/lib/google/calendar";
import { HttpError, readJson, route } from "@/lib/http";
import { planStudyBlocks, removeStudyBlocks } from "@/lib/study/generate";
import { isDeadlineKind } from "@/lib/types";

export const maxDuration = 120;

const Body = z.object({ eventId: z.string().min(1).max(1024) });

async function requireCalendar() {
  const ctx = await calendarContext();
  const calendarId = await classesCalendarId(ctx.cal, ctx.session, { create: false });
  if (!calendarId) throw new HttpError(404, "no_calendar", "Import a syllabus first.");
  return { ...ctx, calendarId };
}

/** Generate (or regenerate) study blocks for one exam/deadline. */
export const POST = route(async (request: Request) => {
  const { eventId } = Body.parse(await readJson(request));
  const { cal, calendarId, timeZone, prefs } = await requireCalendar();

  const res = await withRetry(() => cal.events.get({ calendarId, eventId }));
  const event = normalizeEvent(res.data);
  if (!event || !isDeadlineKind(event.kind) || res.data.status === "cancelled") {
    throw new HttpError(400, "invalid", "Study blocks can only be planned for an exam or deadline.");
  }

  const { outcome } = await planStudyBlocks(
    { cal, calendarId, timeZone, prefs, busyIds: await busyCalendarIds(cal, calendarId) },
    event,
  );
  return Response.json(outcome);
});

/** Remove the study blocks generated for one exam/deadline. */
export const DELETE = route(async (request: NextRequest) => {
  const { eventId } = Body.parse({ eventId: request.nextUrl.searchParams.get("eventId") ?? "" });
  const { cal, calendarId } = await requireCalendar();
  const removed = await removeStudyBlocks(cal, calendarId, eventId);
  return Response.json({ removed });
});
