// GET: app events for a calendar range. POST: quick add one exam, project or assignment.
import type { NextRequest } from "next/server";
import { z } from "zod";
import type { CalendarResponse, QuickAddResponse } from "@/lib/api-types";
import { MAX_RANGE_DAYS, visibleRange } from "@/lib/calendarGrid";
import { assignCourseColor } from "@/lib/colors";
import { calendarContext } from "@/lib/context";
import {
  busyCalendarIds,
  classesCalendarId,
  courseColorMap,
  deleteEvent,
  insertEvent,
  listAppEvents,
  mapLimit,
  normalizeEvent,
  tutoringCalendarId,
} from "@/lib/google/calendar";
import { HttpError, readJson, route } from "@/lib/http";
import { FINAL_EXAM_RE } from "@/lib/syllabus/classTime";
import { CourseSchema, DeadlineSchema } from "@/lib/syllabus/schema";
import { deadlineToEvent } from "@/lib/syllabus/toEvents";
import { needsStudyPlan, planStudyBlocks, type StudyOutcome } from "@/lib/study/generate";
import { addDays, dateKeyOf, diffDays, formatTime, isDateKey, localParts, zonedInstant } from "@/lib/time";
import { type AppEvent, isMeetingKind, MEETING_KINDS } from "@/lib/types";

export const maxDuration = 120;

/** ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive, local); without them, this month's grid. */
export const GET = route(async (request: NextRequest) => {
  const { cal, session, timeZone, prefs } = await calendarContext();
  const now = Date.now();
  const today = dateKeyOf(now, timeZone);

  const params = request.nextUrl.searchParams;
  let { from, to } = visibleRange("month", today);
  if (params.has("from") || params.has("to")) {
    const f = params.get("from") ?? "";
    const t = params.get("to") ?? "";
    const span = isDateKey(f) && isDateKey(t) ? diffDays(f, t) : -1;
    if (span < 0 || span > MAX_RANGE_DAYS) {
      throw new HttpError(400, "invalid", `"from" and "to" must be dates (YYYY-MM-DD) at most ${MAX_RANGE_DAYS} days apart.`);
    }
    from = f;
    to = t;
  }

  const [calendarId, tutoringId] = await Promise.all([
    classesCalendarId(cal, session, { create: false }),
    tutoringCalendarId(cal, session, { create: false }),
  ]);
  const range = { timeMin: zonedInstant(from, "00:00", timeZone), timeMax: zonedInstant(addDays(to, 1), "00:00", timeZone) };

  const [occurrences, masters, tutoring] = await Promise.all([
    calendarId ? listAppEvents(cal, calendarId, range) : [],
    calendarId ? listAppEvents(cal, calendarId, { expand: false }) : [],
    tutoringId ? listAppEvents(cal, tutoringId, range) : [],
  ]);
  const courses = [...courseColorMap(masters)].map(([course, colorId]) => ({ course, colorId })).sort((a, b) => a.course.localeCompare(b.course));
  const events = [...occurrences, ...tutoring].map(normalizeEvent).filter((e): e is AppEvent => e !== null);

  return Response.json({ now, today, timeZone, prefs, hasCalendar: Boolean(calendarId), from, to, events, courses } satisfies CalendarResponse);
});

const QuickAddBody = DeadlineSchema.extend({
  course: CourseSchema.shape.code,
  planStudy: z.boolean().default(true),
});

export const POST = route(async (request: Request) => {
  const input = QuickAddBody.parse(await readJson(request));
  const { cal, session, timeZone, prefs } = await calendarContext();
  const calendarId = (await classesCalendarId(cal, session, { create: true, timeZone }))!;

  const masters = await listAppEvents(cal, calendarId, { expand: false });
  const colorId = assignCourseColor(courseColorMap(masters), input.course);

  // This course's classes on that day (recurring occurrences included).
  const dayStart = zonedInstant(input.date, "00:00", timeZone);
  const dayEnd = zonedInstant(addDays(input.date, 1), "00:00", timeZone);
  const classesThatDay = (
    await listAppEvents(cal, calendarId, { timeMin: dayStart, timeMax: dayEnd, filters: [`course=${input.course}`] })
  )
    .map(normalizeEvent)
    .filter((e): e is AppEvent => e !== null && isMeetingKind(e.kind) && !e.allDay)
    .sort((a, b) => MEETING_KINDS.indexOf(a.kind as never) - MEETING_KINDS.indexOf(b.kind as never));

  // Midterms are usually held in class: with no time given, use the class slot.
  let { time, endTime } = input;
  let usedClassTime = false;
  if (input.kind === "exam" && !time && !FINAL_EXAM_RE.test(input.title) && classesThatDay.length > 0) {
    const cls = classesThatDay[0];
    time = formatTime(localParts(Date.parse(cls.start), timeZone).minutes);
    endTime = formatTime(localParts(Date.parse(cls.end), timeZone).minutes);
    usedClassTime = true;
  }

  const draft = deadlineToEvent(
    input.course,
    { kind: input.kind, title: input.title, date: input.date, time, endTime },
    { timeZone, colorId },
    usedClassTime ? "Scheduled during class time." : undefined,
  );
  if (masters.some((e) => e.extendedProperties?.private?.key === draft.key)) {
    throw new HttpError(409, "duplicate", "That item is already on your Classes calendar.");
  }

  const event = normalizeEvent(await insertEvent(cal, calendarId, draft.body))!;

  // An exam in the class slot replaces that day's class occurrence.
  let replacedClasses = 0;
  if (event.kind === "exam" && !event.allDay) {
    const examStart = Date.parse(event.start);
    const examEnd = Date.parse(event.end);
    const overlapping = classesThatDay.filter((c) => Date.parse(c.start) < examEnd && Date.parse(c.end) > examStart);
    const results = await mapLimit(overlapping, 4, (c) => deleteEvent(cal, calendarId, c.id));
    replacedClasses = results.filter((r) => r.status === "fulfilled").length;
  }

  let study: StudyOutcome | null = null;
  if (input.planStudy && needsStudyPlan(event, prefs, timeZone)) {
    ({ outcome: study } = await planStudyBlocks(
      { cal, calendarId, timeZone, prefs, busyIds: await busyCalendarIds(cal, calendarId) },
      event,
    ));
  }

  return Response.json({ event, usedClassTime, replacedClasses, study } satisfies QuickAddResponse);
});
