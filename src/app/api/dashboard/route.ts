import type { CourseSummary, DashboardResponse } from "@/lib/api-types";
import { calendarContext } from "@/lib/context";
import { classesCalendarId, listAppEvents, normalizeEvent } from "@/lib/google/calendar";
import { route } from "@/lib/http";
import { DAY } from "@/lib/time";
import { type AppEvent, isDeadlineKind, isMeetingKind } from "@/lib/types";

const PAST_DAYS = 70;
const FUTURE_DAYS = 200;

function summarize(events: AppEvent[]): CourseSummary[] {
  const byCourse = new Map<string, CourseSummary & { series: Set<string> }>();
  for (const e of events) {
    if (!e.course) continue;
    const entry = byCourse.get(e.course) ?? { course: e.course, colorId: e.colorId, classes: 0, deadlines: 0, studyBlocks: 0, series: new Set() };
    if (!entry.colorId && e.colorId) entry.colorId = e.colorId;
    if (isMeetingKind(e.kind)) entry.series.add(e.recurringEventId ?? e.id);
    else if (isDeadlineKind(e.kind)) entry.deadlines++;
    else entry.studyBlocks++;
    byCourse.set(e.course, entry);
  }
  return [...byCourse.values()]
    .map(({ series, ...rest }) => ({ ...rest, classes: series.size }))
    .sort((a, b) => a.course.localeCompare(b.course));
}

export const GET = route(async () => {
  const { cal, session, timeZone, prefs } = await calendarContext();
  const now = Date.now();
  const calendarId = await classesCalendarId(cal, session, { create: false });

  const events = calendarId
    ? (await listAppEvents(cal, calendarId, { timeMin: now - PAST_DAYS * DAY, timeMax: now + FUTURE_DAYS * DAY }))
        .map(normalizeEvent)
        .filter((e): e is AppEvent => e !== null)
    : [];

  return Response.json({
    now,
    timeZone,
    prefs,
    hasCalendar: Boolean(calendarId),
    events,
    courses: summarize(events),
  } satisfies DashboardResponse);
});
