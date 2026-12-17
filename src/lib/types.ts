// Shared types used by both server (route handlers) and client (dashboard).
// Keep this file free of server-only imports.

export const MEETING_KINDS = ["lecture", "recitation", "lab"] as const;
export const DEADLINE_KINDS = ["exam", "project", "homework", "quiz", "other"] as const;

export type MeetingKind = (typeof MEETING_KINDS)[number];
export type DeadlineKind = (typeof DEADLINE_KINDS)[number];
export type EventKind = MeetingKind | DeadlineKind | "study" | "tutoring";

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
  tutoring: "Tutoring",
};

/** What the calendar and agenda filter by: classes, things due, study time and tutoring sessions. */
export type EventGroup = "classes" | "deadlines" | "study" | "tutoring";

export const GROUP_LABELS: Record<EventGroup, string> = {
  classes: "Classes",
  deadlines: "Deadlines",
  study: "Study blocks",
  tutoring: "Tutoring",
};

export function eventGroup(kind: EventKind): EventGroup {
  if (isMeetingKind(kind)) return "classes";
  if (kind === "study") return "study";
  if (kind === "tutoring") return "tutoring";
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
  /** Tutoring sessions: the student id from the roster. */
  student?: string | null;
  /** Tutoring sessions: the tracker session number once logged. */
  logged?: number | null;
  /** Tutoring sessions: logged, or marked complete without a tracker entry. */
  completed?: boolean;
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
  /** The next 7 days read as "Busy" from this much workload (any exam or project also makes it busy). */
  busyAt: number;
  /** ...and as "Panic mode" from this much. */
  panicAt: number;
  /** Show tutoring sessions on the workload radar. */
  tutoringOnRadar: boolean;
  /** Workload one tutoring session adds, counted in deadlines (0 = shown but not counted). */
  tutoringWeight: number;
}

export const DEFAULT_PREFS: StudyPrefs = {
  dayStart: "09:00",
  dayEnd: "22:00",
  preferredStart: "16:00",
  blocksPerDay: 1,
  bufferMinutes: 15,
  triggerKinds: ["exam", "project"],
  heavyThreshold: 3,
  busyAt: 3,
  panicAt: 6,
  tutoringOnRadar: true,
  tutoringWeight: 0.5,
};

/** How much a tutoring session can count toward the workload level, in deadlines. */
export const TUTORING_WEIGHTS = [0, 0.5, 1, 2] as const;

export const STUDY_DAYS_BEFORE = 3;
export const STUDY_BLOCK_MINUTES = 60;
