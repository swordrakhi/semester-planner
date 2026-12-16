// Response shapes shared by route handlers and client components.
import type { ExtractedSyllabus } from "@/lib/syllabus/schema";
import type { AppEvent, StudyPrefs } from "@/lib/types";

export interface ParseResponse {
  syllabus: ExtractedSyllabus;
}

export interface StudyOutcomeDTO {
  eventId: string;
  title: string;
  blocks: { start: string; end: string }[];
  skippedDays: string[];
}

export interface ImportResponse {
  course: string;
  colorId: string;
  created: { meetings: number; deadlines: number };
  skippedDuplicates: number;
  failed: number;
  failureMessage: string | null;
  study: StudyOutcomeDTO[];
  calendarUrl: string;
}

export interface QuickAddResponse {
  event: AppEvent;
  usedClassTime: boolean;
  replacedClasses: number;
  study: StudyOutcomeDTO | null;
}

export interface CourseSummary {
  course: string;
  colorId: string | null;
  classes: number;
  deadlines: number;
  studyBlocks: number;
}

export interface DashboardResponse {
  now: number;
  timeZone: string;
  prefs: StudyPrefs;
  hasCalendar: boolean;
  events: AppEvent[];
  courses: CourseSummary[];
}

/** App events for one visible calendar range (inclusive local dates). */
export interface CalendarResponse {
  now: number;
  /** Today in the calendar's time zone. */
  today: string;
  timeZone: string;
  prefs: StudyPrefs;
  hasCalendar: boolean;
  from: string;
  to: string;
  events: AppEvent[];
  /** Every course on the Classes calendar, not just those in range, for the filter. */
  courses: { course: string; colorId: string }[];
}

export interface SettingsResponse {
  prefs: StudyPrefs;
  timeZone: string;
}

export interface ApiErrorBody {
  error: string;
  code: string;
}
