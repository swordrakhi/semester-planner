import { z } from "zod";
import type { ImportResponse } from "@/lib/api-types";
import { assignCourseColor } from "@/lib/colors";
import { calendarContext } from "@/lib/context";
import {
  busyCalendarIds,
  classesCalendarId,
  courseColorMap,
  insertEvent,
  listAppEvents,
  mapLimit,
  normalizeEvent,
} from "@/lib/google/calendar";
import { readJson, route } from "@/lib/http";
import { SyllabusImportSchema } from "@/lib/syllabus/schema";
import { syllabusToEvents } from "@/lib/syllabus/toEvents";
import { needsStudyPlan, planStudyForMany } from "@/lib/study/generate";
import { type AppEvent, isMeetingKind } from "@/lib/types";

export const maxDuration = 300;

const ImportBody = z.object({
  syllabus: SyllabusImportSchema,
  planStudy: z.boolean().default(true),
});

export const POST = route(async (request: Request) => {
  const { syllabus, planStudy } = ImportBody.parse(await readJson(request));
  const { cal, session, timeZone, prefs } = await calendarContext();

  const calendarId = (await classesCalendarId(cal, session, { create: true, timeZone }))!;
  const existing = await listAppEvents(cal, calendarId, { expand: false });
  const colorId = assignCourseColor(courseColorMap(existing), syllabus.course.code);
  const knownKeys = new Set(existing.map((e) => e.extendedProperties?.private?.key).filter(Boolean));

  const drafts = syllabusToEvents(syllabus, { timeZone, colorId });
  const fresh = drafts.filter((d) => !knownKeys.has(d.key));
  const results = await mapLimit(fresh, 4, (d) => insertEvent(cal, calendarId, d.body));

  const created: AppEvent[] = [];
  let failureMessage: string | null = null;
  for (const result of results) {
    if (result.status === "fulfilled") {
      const event = normalizeEvent(result.value);
      if (event) created.push(event);
    } else {
      failureMessage ??= (result.reason as Error)?.message ?? "Unknown error";
      console.error("Event insert failed", result.reason);
    }
  }

  const study = planStudy
    ? await planStudyForMany(
        { cal, calendarId, timeZone, prefs, busyIds: await busyCalendarIds(cal, calendarId) },
        created.filter((e) => needsStudyPlan(e, prefs, timeZone)),
      )
    : [];

  return Response.json({
    course: syllabus.course.code,
    colorId,
    created: {
      meetings: created.filter((e) => isMeetingKind(e.kind)).length,
      deadlines: created.filter((e) => !isMeetingKind(e.kind)).length,
    },
    skippedDuplicates: drafts.length - fresh.length,
    failed: results.filter((r) => r.status === "rejected").length,
    failureMessage,
    study,
    calendarUrl: "https://calendar.google.com/calendar/r",
  } satisfies ImportResponse);
});
