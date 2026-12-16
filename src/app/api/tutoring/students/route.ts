// Students on the roster. POST adds one, PATCH edits one (and its weekly slot), DELETE removes one.
import type { NextRequest } from "next/server";
import { z } from "zod";
import { COLOR_ORDER, isColorId } from "@/lib/colors";
import { classesCalendarId, courseColorMap, insertEvent, listAppEvents, patchEvent } from "@/lib/google/calendar";
import { HttpError, readJson, route } from "@/lib/http";
import { dateKeyOf } from "@/lib/time";
import { findStudent, type ReadyTutoring, readyTutoring } from "@/lib/tutoring/context";
import { addStudent, removeStudent, updateStudent } from "@/lib/tutoring/roster";
import { sessionTitle, weeklySeriesEvent } from "@/lib/tutoring/schedule";
import { type Student, StudentInputSchema, WeeklySlotSchema } from "@/lib/tutoring/schema";
import { deleteFutureOneOffs, endSeries, yesterday } from "@/lib/tutoring/series";

export const maxDuration = 60;

/** A color no course or other student uses yet, when possible. */
async function pickColor(ctx: ReadyTutoring, requested: string, exceptId?: string): Promise<string> {
  if (requested && isColorId(requested)) return requested;
  const used = new Set(ctx.roster.students.filter((s) => s.id !== exceptId).map((s) => s.colorId));
  const classesId = await classesCalendarId(ctx.cal, ctx.session, { create: false });
  if (classesId) for (const c of courseColorMap(await listAppEvents(ctx.cal, classesId, { expand: false })).values()) used.add(c);
  return COLOR_ORDER.find((id) => !used.has(id)) ?? COLOR_ORDER[ctx.roster.students.length % COLOR_ORDER.length];
}

/** Start a new weekly series, ending any current one the day before it begins. */
async function replaceSeries(ctx: ReadyTutoring, student: Student, slot: z.infer<typeof WeeklySlotSchema>): Promise<string> {
  const today = dateKeyOf(Date.now(), ctx.timeZone);
  const from = slot.from < today ? today : slot.from;
  if (student.seriesId) await endSeries(ctx.cal, ctx.calendarId, student.seriesId, yesterday(from), ctx.timeZone);
  const created = await insertEvent(ctx.cal, ctx.calendarId, weeklySeriesEvent(student, { ...slot, from }, ctx.timeZone));
  return created.id ?? "";
}

const CreateBody = StudentInputSchema.extend({ weekly: WeeklySlotSchema.nullable().default(null) });

export const POST = route(async (request: Request) => {
  const input = CreateBody.parse(await readJson(request));
  const ctx = await readyTutoring();
  if (ctx.roster.students.some((s) => s.name.toLowerCase() === input.name.toLowerCase())) {
    throw new HttpError(409, "duplicate", `${input.name} is already on your roster.`);
  }
  const { weekly, ...fields } = input;
  const student: Student = { ...fields, id: crypto.randomUUID().slice(0, 8), colorId: await pickColor(ctx, fields.colorId), seriesId: "", active: true };
  if (weekly) student.seriesId = await replaceSeries(ctx, student, weekly);
  await addStudent(ctx.sheets, ctx.rosterId, student);
  return Response.json({ id: student.id });
});

const PatchBody = StudentInputSchema.extend({
  id: z.string().min(1),
  /** A new slot replaces the old one from its start date; null stops weekly sessions; omitted leaves them. */
  weekly: WeeklySlotSchema.nullable().optional(),
});

export const PATCH = route(async (request: Request) => {
  const { id, weekly, ...fields } = PatchBody.parse(await readJson(request));
  const ctx = await readyTutoring();
  const current = findStudent(ctx.roster, id);
  const next = { ...current, ...fields, colorId: await pickColor(ctx, fields.colorId, id) };

  if (weekly) {
    next.seriesId = await replaceSeries(ctx, next, weekly);
  } else if (weekly === null && current.seriesId) {
    await endSeries(ctx.cal, ctx.calendarId, current.seriesId, yesterday(dateKeyOf(Date.now(), ctx.timeZone)), ctx.timeZone);
    next.seriesId = "";
  } else if (current.seriesId && (next.name !== current.name || next.colorId !== current.colorId || next.location !== current.location)) {
    await patchEvent(ctx.cal, ctx.calendarId, current.seriesId, {
      summary: sessionTitle(next.name),
      colorId: next.colorId,
      location: next.location,
    }).catch(() => undefined); // a series deleted by hand shouldn't block the edit
  }
  await updateStudent(ctx.sheets, ctx.rosterId, ctx.roster, next);
  return Response.json({ id });
});

/** ?id= removes a student from the roster and their future sessions. Their tracker is left alone. */
export const DELETE = route(async (request: NextRequest) => {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const ctx = await readyTutoring();
  const student = findStudent(ctx.roster, id);
  const now = Date.now();
  await endSeries(ctx.cal, ctx.calendarId, student.seriesId, yesterday(dateKeyOf(now, ctx.timeZone)), ctx.timeZone);
  await deleteFutureOneOffs(ctx.cal, ctx.calendarId, student.id, now);
  await removeStudent(ctx.sheets, ctx.rosterId, student);
  return Response.json({ ok: true });
});
