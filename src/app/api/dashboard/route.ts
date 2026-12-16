import type { CourseSummary, DashboardResponse } from "@/lib/api-types";
import { calendarContext } from "@/lib/context";
import { classesCalendarId, listAppEvents, normalizeEvent, tutoringCalendarId } from "@/lib/google/calendar";
import { route } from "@/lib/http";
import { DAY } from "@/lib/time";
import { type AppEvent, isDeadlineKind, isMeetingKind } from "@/lib/types";

const PAST_DAYS = 70;
const FUTURE_DAYS = 200;
const TUTORING_DAYS = 14;

function summarize(events: AppEvent[]): CourseSummary[] {
  const byCourse = new Map<string, CourseSummary & { series: Set<string> }>();
  for (const e of events) {
    if (!e.course || e.kind === "tutoring") continue;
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
  const [calendarId, tutoringId] = await Promise.all([
    classesCalendarId(cal, session, { create: false }),
    tutoringCalendarId(cal, session, { create: false }),
  ]);

  const [classEvents, tutoringEvents] = await Promise.all([
    calendarId ? listAppEvents(cal, calendarId, { timeMin: now - PAST_DAYS * DAY, timeMax: now + FUTURE_DAYS * DAY }) : [],
    // Tutoring: the last two weeks (for unlogged sessions) and the next two.
    tutoringId ? listAppEvents(cal, tutoringId, { timeMin: now - TUTORING_DAYS * DAY, timeMax: now + TUTORING_DAYS * DAY }) : [],
  ]);
  const events = [...classEvents, ...tutoringEvents].map(normalizeEvent).filter((e): e is AppEvent => e !== null);

  return Response.json({
    now,
    timeZone,
    prefs,
    hasCalendar: Boolean(calendarId),
    events,
    courses: summarize(events),
  } satisfies DashboardResponse);
});
