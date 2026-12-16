import { z } from "zod";
import { WEEKDAYS } from "@/lib/types";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour time like 18:00");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-01-12");
const optionalEmail = z.union([z.literal(""), z.email("Enter a valid email address")]).default("");

/** A repeating weekly time for a student's sessions. */
export const WeeklySlotSchema = z.object({
  days: z.array(z.enum(WEEKDAYS)).min(1, "Pick at least one day"),
  start: time,
  /** First day sessions may happen (the first matching weekday on or after it). */
  from: date,
  /** Last day, inclusive; empty for no end. */
  until: z.union([z.literal(""), date]).default(""),
});
export type WeeklySlot = z.infer<typeof WeeklySlotSchema>;

export const StudentInputSchema = z.object({
  name: z.string().trim().min(1, "Enter the student's name").max(80),
  parentName: z.string().trim().max(80).default(""),
  parentEmail: optionalEmail,
  studentEmail: optionalEmail,
  trackerUrl: z.string().trim().max(500).default(""),
  trackerTab: z.string().trim().max(100).default(""),
  colorId: z.string().default(""),
  sessionMinutes: z.number().int().min(15).max(300).default(60),
  location: z.string().trim().max(300).default(""),
  notes: z.string().trim().max(1000).default(""),
});
export type StudentInput = z.infer<typeof StudentInputSchema>;

/** A row of the roster sheet's Students tab. */
export interface Student extends StudentInput {
  id: string;
  /** Google Calendar id of the weekly series, if the student has one. */
  seriesId: string;
  active: boolean;
}

export const TutoringSettingsSchema = z.object({
  signOffName: z.string().trim().min(1, "Enter the name to sign emails with").max(80),
  businessName: z.string().trim().max(80).default(""),
  teamEmail: optionalEmail,
  satChecks: z.boolean().default(true),
});
export type TutoringSettings = z.infer<typeof TutoringSettingsSchema>;

/** The tracker fields Claude (or the tutor) fills in; date, session # and email status come from the app. */
export const NOTE_FIELDS = [
  "punctuality",
  "hwAssigned",
  "hwCompleted",
  "materials",
  "concepts",
  "testData",
  "engagement",
  "motivation",
  "weakPoints",
  "nextFocus",
] as const;
export type NoteField = (typeof NOTE_FIELDS)[number];

export const SessionNotesSchema = z.object(Object.fromEntries(NOTE_FIELDS.map((f) => [f, z.string().max(2000)])) as Record<NoteField, z.ZodString>);
export type SessionNotes = z.infer<typeof SessionNotesSchema>;

export const SessionLogSchema = SessionNotesSchema.extend({
  date: date,
  sessionNo: z.number().int().min(1).max(999),
});
export type SessionLog = z.infer<typeof SessionLogSchema>;

/** The parts of the parent summary email; the app assembles the text. */
export const EmailDraftSchema = z.object({
  workedOn: z.string().max(2000),
  progress: z.string().max(1000),
  areasToImprove: z.array(z.string().max(500)).max(5),
  homework: z.string().max(1000),
  nextSteps: z.string().max(1000),
  closing: z.string().max(500),
});
export type EmailDraft = z.infer<typeof EmailDraftSchema>;

export function emptyNotes(): SessionNotes {
  return Object.fromEntries(NOTE_FIELDS.map((f) => [f, ""])) as SessionNotes;
}

export function emptyEmail(): EmailDraft {
  return { workedOn: "", progress: "", areasToImprove: [], homework: "", nextSteps: "", closing: "" };
}
