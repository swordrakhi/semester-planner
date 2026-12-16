// The editable draft behind the review screen, and conversions to/from the
// API shapes.
import type { ExtractedSyllabus } from "@/lib/syllabus/schema";
import { normalizeDate, normalizeTime } from "@/lib/syllabus/normalize";
import type { DeadlineKind, MeetingKind, Weekday } from "@/lib/types";

let counter = 0;
export const uid = () => `r${++counter}`;

export interface MeetingRow {
  uid: string;
  include: boolean;
  kind: MeetingKind;
  days: Weekday[];
  startTime: string;
  endTime: string;
  location: string;
  needsReview: boolean;
  note: string | null;
}

export interface DeadlineRow {
  uid: string;
  include: boolean;
  kind: DeadlineKind;
  title: string;
  date: string;
  time: string;
  endTime: string;
  needsReview: boolean;
  note: string | null;
}

export interface NoClassRow {
  uid: string;
  date: string;
  reason: string;
}

export interface Draft {
  course: { code: string; title: string; termStart: string; termEnd: string };
  meetings: MeetingRow[];
  deadlines: DeadlineRow[];
  noClassDates: NoClassRow[];
  warnings: string[];
}

export function emptyDraft(hints: { code?: string; termStart?: string; termEnd?: string } = {}): Draft {
  return {
    course: { code: hints.code ?? "", title: "", termStart: hints.termStart ?? "", termEnd: hints.termEnd ?? "" },
    meetings: [],
    deadlines: [],
    noClassDates: [],
    warnings: [],
  };
}

export function newMeeting(): MeetingRow {
  return { uid: uid(), include: true, kind: "lecture", days: [], startTime: "", endTime: "", location: "", needsReview: false, note: null };
}

export function newDeadline(): DeadlineRow {
  return { uid: uid(), include: true, kind: "homework", title: "", date: "", time: "", endTime: "", needsReview: false, note: null };
}

/** Turn Claude's output into editable rows; anything unreadable is flagged for review. */
export function draftFromExtracted(s: ExtractedSyllabus, hints: { termStart?: string; termEnd?: string }): Draft {
  const flag = (note: string | null, extra: string) => (note ? `${note} ${extra}` : extra);
  return {
    course: {
      code: s.course.code.trim(),
      title: s.course.title.trim(),
      termStart: normalizeDate(s.course.termStart) ?? hints.termStart ?? "",
      termEnd: normalizeDate(s.course.termEnd) ?? hints.termEnd ?? "",
    },
    meetings: s.meetings.map((m) => {
      const startTime = normalizeTime(m.startTime);
      const endTime = normalizeTime(m.endTime);
      const bad = !startTime || !endTime || m.days.length === 0;
      return {
        uid: uid(),
        include: true,
        kind: m.kind,
        days: [...new Set(m.days)],
        startTime: startTime ?? "",
        endTime: endTime ?? "",
        location: m.location ?? "",
        needsReview: m.needsReview || bad,
        note: bad ? flag(m.note, "Check the days and times.") : m.note,
      };
    }),
    deadlines: s.deadlines
      .map((d) => {
        const date = normalizeDate(d.date);
        const time = normalizeTime(d.time);
        const timeLost = Boolean(d.time) && !time;
        return {
          uid: uid(),
          include: true,
          kind: d.kind,
          title: d.title.trim(),
          date: date ?? "",
          time: time ?? "",
          endTime: normalizeTime(d.endTime) ?? "",
          needsReview: d.needsReview || !date || timeLost,
          note: !date ? flag(d.note, `Date “${d.date}” needs fixing.`) : timeLost ? flag(d.note, `Time “${d.time}” needs fixing.`) : d.note,
        };
      })
      .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999")),
    noClassDates: s.noClassDates
      .map((n) => ({ uid: uid(), date: normalizeDate(n.date) ?? "", reason: n.reason ?? "" }))
      .filter((n) => n.date)
      .sort((a, b) => a.date.localeCompare(b.date)),
    warnings: s.warnings,
  };
}

/** The import payload: only included rows, empty strings as nulls. */
export function toImportPayload(draft: Draft) {
  return {
    course: {
      code: draft.course.code,
      title: draft.course.title,
      termStart: draft.course.termStart || null,
      termEnd: draft.course.termEnd || null,
    },
    meetings: draft.meetings
      .filter((m) => m.include)
      .map((m) => ({ kind: m.kind, days: m.days, startTime: m.startTime, endTime: m.endTime, location: m.location.trim() || null })),
    deadlines: draft.deadlines
      .filter((d) => d.include)
      .map((d) => ({
        kind: d.kind,
        title: d.title,
        date: d.date,
        time: d.time || null,
        endTime: d.kind === "exam" && d.time && d.endTime ? d.endTime : null,
      })),
    noClassDates: [...new Set(draft.noClassDates.map((n) => n.date).filter(Boolean))],
  };
}

/** Human-readable location for a validation issue path. */
export function describePath(path: PropertyKey[], draft: Draft): string {
  const [section, index, field] = path;
  if (section === "course") return field === undefined && typeof index === "string" ? `Course ${index}` : "Course";
  if (section === "meetings" && typeof index === "number") return `Weekly class ${index + 1}`;
  if (section === "deadlines" && typeof index === "number") {
    const included = draft.deadlines.filter((d) => d.include);
    return `“${included[index]?.title || `Deadline ${index + 1}`}”`;
  }
  if (section === "noClassDates") return "No-class dates";
  return "Form";
}
