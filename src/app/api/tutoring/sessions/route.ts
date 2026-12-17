// GET: what else is on the calendar at a proposed time. POST: add a one-off session.
// PATCH: skip, reschedule, or mark complete one session.
import type { NextRequest } from "next/server";
import { z } from "zod";
import { busyCalendarIds, classesCalendarId, deleteEvent, eventsBetween, getEvent, insertEvent, patchEvent } from "@/lib/google/calendar";
import { HttpError, readJson, route } from "@/lib/http";
import { addMinutesLocal, zonedInstant } from "@/lib/time";
import { findConflicts } from "@/lib/tutoring/conflicts";
import { findStudent, readyTutoring, tutoringContext } from "@/lib/tutoring/context";
import { oneOffEvent } from "@/lib/tutoring/schedule";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const minutes = z.coerce.number().int().min(15).max(300);

const CheckQuery = z.object({ date, start: time, minutes, eventId: z.string().max(300).optional() });

/** ?date=&start=&minutes=&eventId= lists events that overlap that time, leaving out the session being moved. */
export const GET = route(async (request: NextRequest) => {
  const input = CheckQuery.parse(Object.fromEntries(request.nextUrl.searchParams));
  const ctx = await tutoringContext();
  if (!ctx.calendarId) throw new HttpError(409, "needs_setup", "Set up tutoring first.");
  const start = zonedInstant(input.date, input.start, ctx.timeZone);
  const end = start + input.minutes * 60_000;
  const classesId = await classesCalendarId(ctx.cal, ctx.session, { create: false });
  const ids = new Set(await busyCalendarIds(ctx.cal, ctx.calendarId));
  if (classesId) ids.add(classesId);
  const events = await eventsBetween(ctx.cal, [...ids], start, end);
  return Response.json({ conflicts: findConflicts(events, start, end, input.eventId ?? null) });
});

const AddBody = z.object({ studentId: z.string().min(1), date, start: time, minutes });

export const POST = route(async (request: Request) => {
  const input = AddBody.parse(await readJson(request));
  const ctx = await readyTutoring();
  const student = findStudent(ctx.roster, input.studentId);
  const event = await insertEvent(ctx.cal, ctx.calendarId, oneOffEvent(student, input.date, input.start, input.minutes, ctx.timeZone));
  return Response.json({ id: event.id });
});

const PatchBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("skip"), eventId: z.string().min(1) }),
  z.object({ action: z.literal("move"), eventId: z.string().min(1), date, start: time, minutes }),
  // Done without a tracker entry (e.g. logged by hand); `done: false` undoes it.
  z.object({ action: z.literal("complete"), eventId: z.string().min(1), done: z.boolean() }),
]);

export const PATCH = route(async (request: Request) => {
  const input = PatchBody.parse(await readJson(request));
  const ctx = await readyTutoring();
  const event = await getEvent(ctx.cal, ctx.calendarId, input.eventId);
  if (event.extendedProperties?.private?.kind !== "tutoring") throw new HttpError(404, "not_found", "That session wasn't found.");
  if (input.action === "skip") {
    // Deleting one occurrence of a series cancels just that week.
    await deleteEvent(ctx.cal, ctx.calendarId, input.eventId);
    return Response.json({ ok: true });
  }
  if (input.action === "complete") {
    // Send every private property back so the session keeps its student and kind; "0" rather than a removed key undoes it.
    const props = { ...event.extendedProperties!.private, done: input.done ? "1" : "0" };
    await patchEvent(ctx.cal, ctx.calendarId, input.eventId, { extendedProperties: { ...event.extendedProperties, private: props } });
    return Response.json({ ok: true });
  }
  // Rescheduling one occurrence of a series changes just that week; the weekly time stays.
  const end = addMinutesLocal(input.date, input.start, input.minutes);
  await patchEvent(ctx.cal, ctx.calendarId, input.eventId, {
    start: { dateTime: `${input.date}T${input.start}:00`, timeZone: ctx.timeZone },
    end: { dateTime: `${end.date}T${end.time}:00`, timeZone: ctx.timeZone },
  });
  return Response.json({ ok: true });
});
