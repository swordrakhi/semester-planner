// Response shapes for the tutoring API routes (shared with client components).
import type { Weekday } from "@/lib/types";
import type { EmailDraft, SessionNotes, Student, TutoringSettings } from "./schema";

export interface StudentView extends Student {
  slot: { days: Weekday[]; start: string } | null;
  slotLabel: string | null;
  /** Last day of the weekly series, if it ends. */
  until: string | null;
  /** ISO start of the next session (weekly or one-off). */
  nextSession: string | null;
  /** Sessions in the last three weeks that were logged or marked complete. */
  completedCount: number;
}

export interface SessionView {
  id: string;
  studentId: string;
  studentName: string;
  colorId: string | null;
  start: string;
  end: string;
  /** Tracker session number, once logged here. */
  logged: number | null;
  /** Logged, or marked complete without a tracker entry. */
  completed: boolean;
  recurring: boolean;
  location: string | null;
  htmlLink: string | null;
}

export interface TutoringOverview {
  status: "needs_sheets" | "needs_setup" | "ready";
  now: number;
  today: string;
  timeZone: string;
  settings: TutoringSettings | null;
  students: StudentView[];
  /** Sessions from three weeks ago to five weeks ahead. */
  sessions: SessionView[];
  rosterUrl: string | null;
}

export interface TrackerPreview {
  title: string;
  tabs: string[];
  tab: string;
  mapped: { field: string; label: string; header: string }[];
  /** Tracker fields with no matching column (left out when saving). */
  missing: string[];
  /** Columns the app doesn't fill. */
  unknown: string[];
  nextSession: number;
  /** 1-based row number the next session goes in. */
  nextRow: number;
  /** Dropdown options the sheet has for a column, keyed by field. */
  choices: Partial<Record<string, string[]>>;
  url: string;
}

export interface NotesResponse {
  log: SessionNotes;
  email: EmailDraft;
  missing: string[];
}

export interface LogResponse {
  row: number;
  tab: string;
  sessionNo: number;
  trackerUrl: string;
  emailColumn: boolean;
}
