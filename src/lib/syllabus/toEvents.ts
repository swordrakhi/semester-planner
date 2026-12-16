// Pure conversion from a reviewed syllabus to Google Calendar event bodies.
import type { calendar_v3 } from "@googleapis/calendar";
import { stableHash } from "@/lib/hash";
import { addDays, addMinutesLocal, type DateKey, parseTime, rruleUntil, weekdayIndex } from "@/lib/time";
import { type EventKind, KIND_LABELS, type Weekday } from "@/lib/types";
import { examReplacedDates } from "./classTime";
import type { DeadlineInput, MeetingInput, SyllabusImport } from "./schema";

export const APP_MARKER = "Added by Semester Planner";
export const DEFAULT_EXAM_MINUTES = 75;
export const DEADLINE_BLOCK_MINUTES = 30;

export interface EventDraft {
  key: string;
  kind: EventKind;
  body: calendar_v3.Schema$Event;
}

export interface BuildContext {
  timeZone: string;
  colorId: string;
}

const WEEKDAY_INDEX: Record<Weekday, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function compact(date: DateKey, time: string): string {
  return `${date.replace(/-/g, "")}T${time.replace(":", "")}00`;
}

function localDateTime(date: DateKey, time: string, timeZone: string): calendar_v3.Schema$EventDateTime {
  return { dateTime: `${date}T${time}:00`, timeZone };
}

/** First date on or after `from` that falls on one of `days`. */
export function firstMeetingDate(from: DateKey, days: readonly Weekday[]): DateKey {
  const wanted = new Set(days.map((d) => WEEKDAY_INDEX[d]));
  for (let i = 0; i < 7; i++) {
    const candidate = addDays(from, i);
    if (wanted.has(weekdayIndex(candidate))) return candidate;
  }
  return from;
}

export function privateProps(course: string, kind: EventKind, key: string, extra: Record<string, string> = {}) {
  return { private: { acad: "1", course, kind, key, ...extra } };
}

export function meetingKey(course: string, m: MeetingInput, termStart: DateKey): string {
  return stableHash(["meeting", course, m.kind, [...m.days].sort().join(","), m.startTime, termStart].join("|"));
}

export function deadlineKey(course: string, d: Pick<DeadlineInput, "kind" | "title" | "date">): string {
  return stableHash(["deadline", course, d.kind, d.title.trim().toLowerCase(), d.date].join("|"));
}

export function meetingToEvent(
  course: string,
  meeting: MeetingInput,
  termStart: DateKey,
  termEnd: DateKey,
  noClassDates: readonly DateKey[],
  ctx: BuildContext,
): EventDraft | null {
  const first = firstMeetingDate(termStart, meeting.days);
  if (first > termEnd) return null;

  const meetingDays = new Set(meeting.days.map((d) => WEEKDAY_INDEX[d]));
  const excluded = [...new Set(noClassDates)]
    .filter((d) => d >= first && d <= termEnd && meetingDays.has(weekdayIndex(d)))
    .sort()
    .map((d) => compact(d, meeting.startTime));

  const byDay = [...meeting.days].sort((a, b) => ((WEEKDAY_INDEX[a] + 6) % 7) - ((WEEKDAY_INDEX[b] + 6) % 7));
  const recurrence = [`RRULE:FREQ=WEEKLY;BYDAY=${byDay.join(",")};UNTIL=${rruleUntil(termEnd, ctx.timeZone)}`];
  if (excluded.length > 0) recurrence.push(`EXDATE;TZID=${ctx.timeZone}:${excluded.join(",")}`);

  const key = meetingKey(course, meeting, termStart);
  return {
    key,
    kind: meeting.kind,
    body: {
      summary: `[${course}] ${KIND_LABELS[meeting.kind]}`,
      location: meeting.location ?? undefined,
      description: `${course} · ${KIND_LABELS[meeting.kind]}\n${APP_MARKER}`,
      start: localDateTime(first, meeting.startTime, ctx.timeZone),
      end: localDateTime(first, meeting.endTime, ctx.timeZone),
      recurrence,
      colorId: ctx.colorId,
      transparency: "opaque",
      extendedProperties: privateProps(course, meeting.kind, key),
    },
  };
}

export function deadlineToEvent(course: string, deadline: DeadlineInput, ctx: BuildContext, note?: string): EventDraft {
  const key = deadlineKey(course, deadline);
  const description = [`${course} · ${KIND_LABELS[deadline.kind]}`, note, APP_MARKER].filter(Boolean).join("\n");
  const base: calendar_v3.Schema$Event = {
    summary: `[${course}] ${deadline.title}`,
    description,
    colorId: ctx.colorId,
    extendedProperties: privateProps(course, deadline.kind, key),
  };

  if (!deadline.time) {
    // All-day due date. Transparent so it never blocks study-block placement.
    return {
      key,
      kind: deadline.kind,
      body: {
        ...base,
        start: { date: deadline.date },
        end: { date: addDays(deadline.date, 1) },
        transparency: "transparent",
        // 900 minutes before midnight = 9:00 the day before.
        reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 900 }] },
      },
    };
  }

  if (deadline.kind === "exam") {
    const end =
      deadline.endTime && parseTime(deadline.endTime) > parseTime(deadline.time)
        ? { date: deadline.date, time: deadline.endTime }
        : addMinutesLocal(deadline.date, deadline.time, DEFAULT_EXAM_MINUTES);
    return {
      key,
      kind: deadline.kind,
      body: {
        ...base,
        start: localDateTime(deadline.date, deadline.time, ctx.timeZone),
        end: localDateTime(end.date, end.time, ctx.timeZone),
        transparency: "opaque",
        reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 1440 }, { method: "popup", minutes: 60 }] },
      },
    };
  }

  // Timed deadline: a short block that ends at the due time.
  const start = addMinutesLocal(deadline.date, deadline.time, -DEADLINE_BLOCK_MINUTES);
  return {
    key,
    kind: deadline.kind,
    body: {
      ...base,
      start: localDateTime(start.date, start.time, ctx.timeZone),
      end: localDateTime(deadline.date, deadline.time, ctx.timeZone),
      transparency: "transparent",
      reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 1440 }, { method: "popup", minutes: 120 }] },
    },
  };
}

/**
 * Every event for a reviewed syllabus: weekly meetings first, then deadlines.
 * A class whose slot is taken by an exam that day (a midterm held in class)
 * skips that date, so the calendar shows the exam instead of both.
 */
export function syllabusToEvents(syllabus: SyllabusImport, ctx: BuildContext): EventDraft[] {
  const course = syllabus.course.code;
  const drafts: EventDraft[] = [];
  const { termStart, termEnd } = syllabus.course;
  if (termStart && termEnd) {
    for (const meeting of syllabus.meetings) {
      const skip = [...syllabus.noClassDates, ...examReplacedDates(meeting, syllabus.deadlines, DEFAULT_EXAM_MINUTES)];
      const draft = meetingToEvent(course, meeting, termStart, termEnd, skip, ctx);
      if (draft) drafts.push(draft);
    }
  }
  for (const deadline of syllabus.deadlines) drafts.push(deadlineToEvent(course, deadline, ctx));

  // Drop exact duplicates within the same syllabus (e.g. an exam listed twice).
  const seen = new Set<string>();
  return drafts.filter((d) => (seen.has(d.key) ? false : (seen.add(d.key), true)));
}
