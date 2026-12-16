import type { NextRequest } from "next/server";
import { z } from "zod";
import { isColorId } from "@/lib/colors";
import { calendarContext } from "@/lib/context";
import { classesCalendarId, deleteEvent, listAppEvents, mapLimit, withRetry } from "@/lib/google/calendar";
import { HttpError, readJson, route } from "@/lib/http";

export const maxDuration = 120;

const course = z.string().trim().min(1).max(40);

async function courseEvents(name: string) {
  const ctx = await calendarContext();
  const calendarId = await classesCalendarId(ctx.cal, ctx.session, { create: false });
  if (!calendarId) throw new HttpError(404, "no_calendar", "No Classes calendar yet.");
  // Series masters and one-off events: changing a master changes every occurrence.
  const events = await listAppEvents(ctx.cal, calendarId, { expand: false, filters: [`course=${name}`] });
  return { ...ctx, calendarId, events };
}

function throwIfAllFailed(results: PromiseSettledResult<unknown>[]) {
  const failed = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
  if (failed.length > 0 && failed.length === results.length) throw failed[0].reason;
  return failed.length;
}

/** Recolor every event of a course. */
export const PATCH = route(async (request: Request) => {
  const body = z
    .object({ course, colorId: z.string().refine(isColorId, "Unknown color") })
    .parse(await readJson(request));
  const { cal, calendarId, events } = await courseEvents(body.course);
  const results = await mapLimit(events, 4, (e) =>
    withRetry(() => cal.events.patch({ calendarId, eventId: e.id!, requestBody: { colorId: body.colorId } })),
  );
  const failed = throwIfAllFailed(results);
  return Response.json({ updated: events.length - failed, failed });
});

/** Remove a course: its classes, deadlines and study blocks. */
export const DELETE = route(async (request: NextRequest) => {
  const name = course.parse(request.nextUrl.searchParams.get("course") ?? "");
  const { cal, calendarId, events } = await courseEvents(name);
  const results = await mapLimit(events, 4, (e) => deleteEvent(cal, calendarId, e.id!));
  const failed = throwIfAllFailed(results);
  return Response.json({ removed: events.length - failed, failed });
});
