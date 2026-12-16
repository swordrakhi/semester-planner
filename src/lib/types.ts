// Shared types used by both server (route handlers) and client (dashboard).
// Keep this file free of server-only imports.

export const MEETING_KINDS = ["lecture", "recitation", "lab"] as const;
export const DEADLINE_KINDS = ["exam", "project", "homework", "quiz", "other"] as const;

export type MeetingKind = (typeof MEETING_KINDS)[number];
export type DeadlineKind = (typeof DEADLINE_KINDS)[number];
export type EventKind = MeetingKind | DeadlineKind | "study";

export const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export function isMeetingKind(kind: string): kind is MeetingKind {
  return (MEETING_KINDS as readonly string[]).includes(kind);
}

export function isDeadlineKind(kind: string): kind is DeadlineKind {
  return (DEADLINE_KINDS as readonly string[]).includes(kind);
}

export const KIND_LABELS: Record<EventKind, string> = {
  lecture: "Lecture",
  recitation: "Recitation",
  lab: "Lab",
  exam: "Exam",
  project: "Project",
  homework: "Homework",
  quiz: "Quiz",
  other: "Deadline",
  study: "Study block",
};

/** The three things a student filters by: classes, things due, and study time. */
export type EventGroup = "classes" | "deadlines" | "study";

export const GROUP_LABELS: Record<EventGroup, string> = { classes: "Classes", deadlines: "Deadlines", study: "Study blocks" };

export function eventGroup(kind: EventKind): EventGroup {
  if (isMeetingKind(kind)) return "classes";
  if (kind === "study") return "study";
  return "deadlines";
}

/** An event the app created, normalized from Google Calendar. */
export interface AppEvent {
  id: string;
  recurringEventId: string | null;
  title: string;
  course: string;
  kind: EventKind;
  colorId: string | null;
  /** ISO instant for timed events; YYYY-MM-DD for all-day events. */
  start: string;
  end: string;
  allDay: boolean;
  studyFor: string | null;
  location: string | null;
  htmlLink: string | null;
}

export interface StudyPrefs {
  /** Earliest local time a study block may start, HH:MM. */
  dayStart: string;
  /** Latest local time a study block may end, HH:MM. */
  dayEnd: string;
  /** Preferred local start time; slots closest to it win. */
  preferredStart: string;
  blocksPerDay: number;
  /** Minutes of breathing room kept around existing events. */
  bufferMinutes: number;
  /** Deadline kinds that automatically get study blocks. */
  triggerKinds: DeadlineKind[];
  /** A week with this many exams/projects is flagged as heavy. */
  heavyThreshold: number;
}

export const DEFAULT_PREFS: StudyPrefs = {
  dayStart: "09:00",
  dayEnd: "22:00",
  preferredStart: "16:00",
  blocksPerDay: 1,
  bufferMinutes: 15,
  triggerKinds: ["exam", "project"],
  heavyThreshold: 3,
};

export const STUDY_DAYS_BEFORE = 3;
export const STUDY_BLOCK_MINUTES = 60;
