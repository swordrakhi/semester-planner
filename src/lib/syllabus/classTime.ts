// Midterms and other in-term exams usually happen during a regular class
// meeting. These helpers fill in class time for exams whose syllabus entry has
// a date but no time, and find class occurrences an exam replaces.
import { isDateKey, isTime, parseTime, weekdayIndex, type DateKey } from "@/lib/time";
import type { MeetingKind, Weekday } from "@/lib/types";
import type { ExtractedSyllabus } from "./schema";

const WEEKDAY_INDEX: Record<Weekday, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const MEETING_PREFERENCE: MeetingKind[] = ["lecture", "recitation", "lab"];

/** Finals usually follow the registrar's exam schedule, not the class slot. */
export const FINAL_EXAM_RE = /\bfinals?\b/i;

interface MeetingLike {
  kind: MeetingKind;
  days: readonly Weekday[];
  startTime: string;
  endTime: string;
}

/** The class meeting held on `date`, preferring lectures over recitations and labs. */
export function classMeetingOn<M extends MeetingLike>(meetings: readonly M[], date: DateKey): M | null {
  if (!isDateKey(date)) return null;
  const weekday = weekdayIndex(date);
  const onDay = meetings.filter(
    (m) =>
      isTime(m.startTime) &&
      isTime(m.endTime) &&
      parseTime(m.endTime) > parseTime(m.startTime) &&
      m.days.some((d) => WEEKDAY_INDEX[d] === weekday),
  );
  for (const kind of MEETING_PREFERENCE) {
    const match = onDay.find((m) => m.kind === kind);
    if (match) return match;
  }
  return null;
}

/**
 * For each exam with a date but no time (finals excepted), use the time of the
 * class meeting on that day. Changed rows are flagged for review so the
 * student confirms the assumption.
 */
export function applyClassTimeToExams(syllabus: ExtractedSyllabus): ExtractedSyllabus {
  const { termStart, termEnd } = syllabus.course;
  const noClass = new Set(syllabus.noClassDates.map((d) => d.date));
  const deadlines = syllabus.deadlines.map((d) => {
    if (d.kind !== "exam" || d.time || FINAL_EXAM_RE.test(d.title)) return d;
    if (noClass.has(d.date)) return d;
    if (termStart && d.date < termStart) return d;
    if (termEnd && d.date > termEnd) return d;
    const meeting = classMeetingOn(syllabus.meetings, d.date);
    if (!meeting) return d;
    const assumption = `Assumed during class (${meeting.startTime}–${meeting.endTime}); the syllabus gives no time.`;
    return {
      ...d,
      time: meeting.startTime,
      endTime: meeting.endTime,
      needsReview: true,
      note: d.note ? `${d.note} ${assumption}` : assumption,
    };
  });
  return { ...syllabus, deadlines };
}

interface TimedExam {
  kind: string;
  date: DateKey;
  time: string | null;
  endTime: string | null;
}

/**
 * Dates on which a timed exam overlaps this meeting's time slot: the exam
 * takes the place of that class, so the recurring meeting skips the date.
 */
export function examReplacedDates(meeting: MeetingLike, exams: readonly TimedExam[], defaultExamMinutes: number): DateKey[] {
  const days = new Set(meeting.days.map((d) => WEEKDAY_INDEX[d]));
  const classStart = parseTime(meeting.startTime);
  const classEnd = parseTime(meeting.endTime);
  const dates: DateKey[] = [];
  for (const exam of exams) {
    if (exam.kind !== "exam" || !exam.time || !isDateKey(exam.date)) continue;
    if (!days.has(weekdayIndex(exam.date))) continue;
    const start = parseTime(exam.time);
    const end = exam.endTime && parseTime(exam.endTime) > start ? parseTime(exam.endTime) : start + defaultExamMinutes;
    if (start < classEnd && end > classStart) dates.push(exam.date);
  }
  return dates;
}
